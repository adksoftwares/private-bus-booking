import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { invalidateAuthUserCache, logAudit, requireAdmin } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { adminActionSchema, formatZodError } from '@/lib/validation/schemas';
import { computeBookingRevenueSplit, OWNER_SHARE_RATE, PLATFORM_COMMISSION_RATE } from '@/lib/revenue';
import { maskBankAccountNumber } from '@/lib/merchant-vault';
import { BookingFares } from '@/types/booking';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'admin_overview_read', 30, 60);
    await requireAdmin(req);
    const admin = getSupabaseAdminClient();

    const [
      { data: owners, error: ownersErr },
      { data: buses },
      { data: trips },
      { data: bookings },
      { data: refunds, error: refundsErr }
    ] = await Promise.all([
      admin
        .from('owners')
        .select('id, name, email, phone, nic, address, status, registered_at, settlement_mode, direct_settlement_status, payhere_merchant_id, payhere_sandbox, bank_name, bank_branch, bank_account_name, bank_account_number, settlement_verified_at')
        .order('registered_at', { ascending: false }),
      admin.from('buses').select('id, owner_id, status'),
      admin.from('trips').select('id, owner_id, status'),
      admin
        .from('bookings')
        .select('id, booking_reference, trip_id, owner_id, passenger_name, seats, total_amount, fares, status, trip_snapshot, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
      admin
        .from('refunds')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200)
    ]);

    if (ownersErr) throw ownersErr;
    if (refundsErr) throw refundsErr;

    const busCountByOwner = new Map<string, number>();
    for (const b of buses || []) {
      busCountByOwner.set(b.owner_id, (busCountByOwner.get(b.owner_id) || 0) + 1);
    }

    const tripCountByOwner = new Map<string, number>();
    for (const t of trips || []) {
      tripCountByOwner.set(t.owner_id, (tripCountByOwner.get(t.owner_id) || 0) + 1);
    }

    const ownerNameMap = new Map<string, string>();
    for (const o of owners || []) {
      ownerNameMap.set(o.id, o.name);
    }

    let totalGmv = 0;
    let totalCommission = 0;
    let totalServiceFees = 0;
    let ownerNetTotal = 0;
    let directSettledGmv = 0;
    let directCommissionReceivable = 0;
    let agencySettledGmv = 0;
    let agencyCommissionRetained = 0;
    let confirmedBookingsCount = 0;
    let lastMinuteBookingsCount = 0;
    let lastMinuteGmv = 0;
    const grossByOwner = new Map<string, number>();
    const revenueByOwner = new Map<string, number>();
    const commissionByOwner = new Map<string, number>();
    const confirmedCountByOwner = new Map<string, number>();
    const recentTransactions: Array<{
      id: string;
      bookingReference: string;
      operatorId: string;
      operatorName: string;
      passengerName: string;
      routeLabel: string;
      seatsCount: number;
      grossAmount: number;
      ownerNetAmount: number;
      platformCommission: number;
      commissionRate: number;
      isLastMinuteDeal: boolean;
      settlementMode: string;
      status: string;
      createdAt: string;
    }> = [];

    for (const bk of bookings || []) {
      if (bk.status === 'confirmed' || bk.status === 'boarded') {
        confirmedBookingsCount += 1;
        const fares = (bk.fares || {}) as unknown as BookingFares;
        const serviceFee = Number(fares.serviceFee || 0);
        const split = computeBookingRevenueSplit(Number(bk.total_amount || 0), fares);
        if (split.isLastMinuteDeal) {
          lastMinuteBookingsCount += 1;
          lastMinuteGmv += split.grossAmount;
        }
        const settlementMode = fares.settlementMode === 'direct_merchant' ? 'direct_merchant' : 'platform_agency';

        totalGmv += split.grossAmount;
        totalServiceFees += serviceFee;
        totalCommission += Math.max(0, split.platformCommission - serviceFee);
        ownerNetTotal += split.ownerNetAmount;

        if (settlementMode === 'direct_merchant') {
          directSettledGmv += split.grossAmount;
          directCommissionReceivable += split.platformCommission;
        } else {
          agencySettledGmv += split.grossAmount;
          agencyCommissionRetained += split.platformCommission;
        }

        grossByOwner.set(bk.owner_id, (grossByOwner.get(bk.owner_id) || 0) + split.grossAmount);
        revenueByOwner.set(bk.owner_id, (revenueByOwner.get(bk.owner_id) || 0) + split.ownerNetAmount);
        commissionByOwner.set(bk.owner_id, (commissionByOwner.get(bk.owner_id) || 0) + split.platformCommission);
        confirmedCountByOwner.set(bk.owner_id, (confirmedCountByOwner.get(bk.owner_id) || 0) + 1);

        if (recentTransactions.length < 50) {
          const snap = (bk.trip_snapshot || {}) as { routeSnapshot?: { startCity?: string; endCity?: string } };
          const routeLabel =
            snap.routeSnapshot?.startCity && snap.routeSnapshot?.endCity
              ? `${snap.routeSnapshot.startCity} → ${snap.routeSnapshot.endCity}`
              : bk.trip_id;
          recentTransactions.push({
            id: bk.id,
            bookingReference: bk.booking_reference,
            operatorId: bk.owner_id,
            operatorName: ownerNameMap.get(bk.owner_id) || 'Bus Operator',
            passengerName: bk.passenger_name,
            routeLabel,
            seatsCount: Array.isArray(bk.seats) ? bk.seats.length : 1,
            grossAmount: split.grossAmount,
            ownerNetAmount: split.ownerNetAmount,
            platformCommission: split.platformCommission,
            commissionRate: split.commissionRate,
            isLastMinuteDeal: split.isLastMinuteDeal,
            settlementMode,
            status: bk.status,
            createdAt: bk.created_at
          });
        }
      }
    }

    const formattedOwners = (owners || []).map((o) => ({
      id: o.id,
      name: o.name,
      email: o.email || '',
      phone: o.phone || '',
      nic: o.nic || '',
      address: o.address || '',
      status: o.status,
      registeredAt: o.registered_at,
      settlementMode: o.settlement_mode,
      directSettlementStatus: o.direct_settlement_status,
      payhereMerchantId: o.payhere_merchant_id || '',
      payhereSandbox: Boolean(o.payhere_sandbox),
      bankName: o.bank_name || '',
      maskedAccountNumber: maskBankAccountNumber(o.bank_account_number),
      busCount: busCountByOwner.get(o.id) || 0,
      tripCount: tripCountByOwner.get(o.id) || 0,
      confirmedBookingsCount: confirmedCountByOwner.get(o.id) || 0,
      grossRevenue: grossByOwner.get(o.id) || 0,
      netRevenue: revenueByOwner.get(o.id) || 0,
      platformCommission: commissionByOwner.get(o.id) || 0
    }));

    const bookingRefMap = new Map<string, { ref: string; passengerName: string }>();
    for (const bk of bookings || []) {
      bookingRefMap.set(bk.id, { ref: bk.booking_reference, passengerName: bk.passenger_name });
    }

    let pendingRefundsCount = 0;
    let pendingRefundsAmount = 0;

    const formattedRefunds = (refunds || []).map((r) => {
      const isPending = r.status === 'pending_payout' || r.status === 'pending';
      if (isPending) {
        pendingRefundsCount += 1;
        pendingRefundsAmount += Number(r.refund_amount || 0);
      }
      const meta = bookingRefMap.get(r.booking_id);
      const raw = r as { reason?: string | null; notes?: string | null };
      return {
        id: r.id,
        bookingId: r.booking_id,
        bookingReference: meta?.ref || r.booking_id,
        passengerName: meta?.passengerName || 'Passenger',
        originalAmount: Number(r.original_amount || 0),
        refundAmount: Number(r.refund_amount || 0),
        refundPercentage: r.refund_percentage,
        status: r.status,
        reason: raw.reason || raw.notes || '',
        createdAt: r.created_at
      };
    });

    return NextResponse.json(
      {
        summary: {
          totalGmv,
          totalPlatformRevenue: totalServiceFees + totalCommission,
          totalServiceFees,
          totalCommission,
          ownerNetTotal,
          directSettledGmv,
          directCommissionReceivable,
          agencySettledGmv,
          agencyCommissionRetained,
          ownerShareRate: OWNER_SHARE_RATE,
          commissionRate: PLATFORM_COMMISSION_RATE,
          confirmedBookingsCount,
          lastMinuteBookingsCount,
          lastMinuteGmv,
          totalOwners: formattedOwners.length,
          pendingOwnersCount: formattedOwners.filter((o) => o.status === 'pending').length,
          activeBusesCount: (buses || []).filter((b) => b.status === 'active').length,
          scheduledTripsCount: (trips || []).filter((t) => t.status === 'scheduled').length,
          pendingRefundsCount,
          pendingRefundsAmount
        },
        owners: formattedOwners,
        refunds: formattedRefunds,
        recentTransactions
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load platform admin overview' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'admin_overview_action', 30, 60);
    const authUser = await requireAdmin(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = adminActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { action, targetId, status } = parsed.data;
    const admin = getSupabaseAdminClient();

    if (action === 'update_owner_status') {
      if (!status) {
        return NextResponse.json({ error: 'Status is required to update operator' }, { status: 400 });
      }
      const { error } = await admin.from('owners').update({ status }).eq('id', targetId);
      if (error) throw error;

      // Sync authoritative profile role with operator approval status (never demote Admin)
      const { data: targetProfile } = await admin
        .from('profiles')
        .select('role')
        .eq('id', targetId)
        .maybeSingle();

      if (targetProfile && targetProfile.role !== 'Admin') {
        const nextRole = status === 'active' ? 'Owner' : targetProfile.role === 'Owner' ? 'Passenger' : targetProfile.role;
        if (nextRole !== targetProfile.role) {
          await admin
            .from('profiles')
            .update({ role: nextRole, updated_at: new Date().toISOString() })
            .eq('id', targetId);
        }
      }

      invalidateAuthUserCache(targetId);
      await logAudit('ADMIN_OWNER_STATUS_UPDATED', 'owner', targetId, { status }, authUser.uid, authUser.role);
      return NextResponse.json({ success: true });
    }

    if (action === 'complete_refund') {
      const { error } = await admin
        .from('refunds')
        .update({ status: 'completed' })
        .eq('id', targetId);
      if (error) throw error;

      await logAudit('ADMIN_REFUND_COMPLETED', 'refund', targetId, {}, authUser.uid, authUser.role);
      return NextResponse.json({ success: true });
    }

    if (action === 'verify_direct_settlement') {
      const { data: ownerRow, error: fetchErr } = await admin
        .from('owners')
        .select('id, payhere_merchant_id, payhere_merchant_secret_enc')
        .eq('id', targetId)
        .maybeSingle();

      if (fetchErr || !ownerRow) {
        return NextResponse.json({ error: 'Operator not found' }, { status: 404 });
      }
      if (!ownerRow.payhere_merchant_id || !ownerRow.payhere_merchant_secret_enc) {
        return NextResponse.json(
          { error: 'Operator must configure PayHere Client Merchant ID and Secret before verification.' },
          { status: 400 }
        );
      }

      const { error } = await admin
        .from('owners')
        .update({
          settlement_mode: 'direct_merchant',
          direct_settlement_status: 'verified',
          settlement_verified_at: new Date().toISOString()
        })
        .eq('id', targetId);

      if (error) throw error;

      await logAudit(
        'ADMIN_DIRECT_SETTLEMENT_VERIFIED',
        'owner',
        targetId,
        { payhereMerchantId: ownerRow.payhere_merchant_id },
        authUser.uid,
        authUser.role
      );
      return NextResponse.json({ success: true });
    }

    if (action === 'reject_direct_settlement') {
      const { error } = await admin
        .from('owners')
        .update({
          settlement_mode: 'platform_agency',
          direct_settlement_status: 'rejected',
          settlement_verified_at: null
        })
        .eq('id', targetId);

      if (error) throw error;

      await logAudit('ADMIN_DIRECT_SETTLEMENT_REJECTED', 'owner', targetId, {}, authUser.uid, authUser.role);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unsupported admin action' }, { status: 400 });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Admin operation failed' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
