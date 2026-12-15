import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireOwner } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { computeBookingRevenueSplit, OWNER_SHARE_RATE, PLATFORM_COMMISSION_RATE } from '@/lib/revenue';
import { maskBankAccountNumber } from '@/lib/merchant-vault';
import { BookingFares } from '@/types/booking';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_overview_read', 30, 60);
    const authUser = await requireOwner(req);
    const { searchParams } = new URL(req.url);
    const requestedOwnerId = searchParams.get('ownerId');
    const targetOwnerId = authUser.isAdmin && requestedOwnerId ? requestedOwnerId : authUser.uid;

    const admin = getSupabaseAdminClient();
    const [
      { data: ownerRow },
      { data: buses },
      { data: trips },
      { data: staff },
      { data: contacts },
      { data: bookings, error: bookingsErr }
    ] = await Promise.all([
      admin
        .from('owners')
        .select('id, name, email, phone, status, settlement_mode, direct_settlement_status, payhere_merchant_id, payhere_sandbox, bank_name, bank_branch, bank_account_name, bank_account_number, settlement_verified_at')
        .eq('id', targetOwnerId)
        .maybeSingle(),
      admin.from('buses').select('id, status').eq('owner_id', targetOwnerId),
      admin.from('trips').select('id, status, departure_date, departure_time, route_snapshot').eq('owner_id', targetOwnerId),
      admin.from('staff').select('id, status').eq('owner_id', targetOwnerId),
      admin.from('owner_contacts').select('id, active').eq('owner_id', targetOwnerId),
      admin
        .from('bookings')
        .select('id, booking_reference, trip_id, passenger_name, passenger_phone, seats, total_amount, fares, status, boarded, payment_id, trip_snapshot, created_at')
        .eq('owner_id', targetOwnerId)
        .order('created_at', { ascending: false })
        .limit(500)
    ]);

    if (bookingsErr) throw bookingsErr;

    let grossTicketRevenue = 0;
    let ownerNetRevenue = 0;
    let platformFees = 0;
    let directGrossRevenue = 0;
    let directCommissionOwed = 0;
    let agencyGrossRevenue = 0;
    let agencyOwnerPayoutDue = 0;
    let confirmedBookings = 0;
    let lastMinuteBookings = 0;
    let lastMinuteRevenue = 0;
    let boardedPassengers = 0;
    let pendingBookings = 0;
    let pendingGrossAmount = 0;
    let cancelledBookings = 0;
    let disputedBookings = 0;

    const tripMetaMap = new Map<string, { routeLabel: string; departureDate: string; departureTime: string; status: string }>();
    for (const t of trips || []) {
      const rs = (t.route_snapshot || {}) as { startCity?: string; endCity?: string };
      tripMetaMap.set(t.id, {
        routeLabel: rs.startCity && rs.endCity ? `${rs.startCity} → ${rs.endCity}` : t.id,
        departureDate: t.departure_date,
        departureTime: t.departure_time,
        status: t.status
      });
    }

    const tripStats: Record<
      string,
      {
        bookedSeatsCount: number;
        bookingsCount: number;
        boardedCount: number;
        grossRevenue: number;
        platformCommission: number;
        ownerNetRevenue: number;
      }
    > = {};

    for (const b of bookings || []) {
      if (b.status === 'pending') {
        pendingBookings += 1;
        pendingGrossAmount += Number(b.total_amount || 0);
      } else if (b.status === 'cancelled') {
        cancelledBookings += 1;
      } else if (b.status === 'disputed') {
        disputedBookings += 1;
      }

      if (b.status === 'confirmed' || b.status === 'boarded') {
        const fares = (b.fares || {}) as unknown as BookingFares;
        const split = computeBookingRevenueSplit(
          Number(b.total_amount || 0),
          fares
        );
        const settlementMode = fares.settlementMode === 'direct_merchant' ? 'direct_merchant' : 'platform_agency';
        const seatsLen = Array.isArray(b.seats) ? b.seats.length : 0;

        confirmedBookings += 1;
        if (split.isLastMinuteDeal) {
          lastMinuteBookings += 1;
          lastMinuteRevenue += split.grossAmount;
        }
        grossTicketRevenue += split.grossAmount;
        ownerNetRevenue += split.ownerNetAmount;
        platformFees += split.platformCommission;
        if (settlementMode === 'direct_merchant') {
          directGrossRevenue += split.grossAmount;
          directCommissionOwed += split.platformCommission;
        } else {
          agencyGrossRevenue += split.grossAmount;
          agencyOwnerPayoutDue += split.ownerNetAmount;
        }
        if (b.boarded || b.status === 'boarded') {
          boardedPassengers += seatsLen || 1;
        }

        if (!tripStats[b.trip_id]) {
          tripStats[b.trip_id] = {
            bookedSeatsCount: 0,
            bookingsCount: 0,
            boardedCount: 0,
            grossRevenue: 0,
            platformCommission: 0,
            ownerNetRevenue: 0
          };
        }
        tripStats[b.trip_id].bookingsCount += 1;
        tripStats[b.trip_id].bookedSeatsCount += seatsLen;
        tripStats[b.trip_id].grossRevenue += split.grossAmount;
        tripStats[b.trip_id].platformCommission += split.platformCommission;
        tripStats[b.trip_id].ownerNetRevenue += split.ownerNetAmount;
        if (b.boarded || b.status === 'boarded') {
          tripStats[b.trip_id].boardedCount += seatsLen || 1;
        }
      }
    }

    const tripBreakdown = Object.entries(tripStats)
      .map(([tripId, stats]) => {
        const meta = tripMetaMap.get(tripId);
        return {
          tripId,
          routeLabel: meta?.routeLabel || tripId,
          departureDate: meta?.departureDate || '',
          departureTime: meta?.departureTime || '',
          status: meta?.status || 'scheduled',
          ...stats
        };
      })
      .sort((a, b) => (b.departureDate || '').localeCompare(a.departureDate || ''));

    const recentBookings = (bookings || []).slice(0, 50).map((b) => {
      const fares = (b.fares || {}) as unknown as BookingFares;
      const split = computeBookingRevenueSplit(
        Number(b.total_amount || 0),
        fares
      );
      const settlementMode = fares.settlementMode === 'direct_merchant' ? 'direct_merchant' : 'platform_agency';
      const snap = (b.trip_snapshot || {}) as {
        departureDate?: string;
        routeSnapshot?: { startCity?: string; endCity?: string };
      };
      const fallbackMeta = tripMetaMap.get(b.trip_id);
      const routeLabel =
        snap.routeSnapshot?.startCity && snap.routeSnapshot?.endCity
          ? `${snap.routeSnapshot.startCity} → ${snap.routeSnapshot.endCity}`
          : fallbackMeta?.routeLabel || b.trip_id;

      return {
        id: b.id,
        bookingReference: b.booking_reference,
        tripId: b.trip_id,
        routeLabel,
        departureDate: snap.departureDate || fallbackMeta?.departureDate || '',
        passengerName: b.passenger_name,
        passengerPhone: b.passenger_phone,
        seats: b.seats || [],
        totalAmount: split.grossAmount,
        ownerNetAmount: split.ownerNetAmount,
        platformCommission: split.platformCommission,
        commissionRate: split.commissionRate,
        isLastMinuteDeal: split.isLastMinuteDeal,
        lastMinuteDiscountPct: Number(fares.lastMinuteDiscountPct ?? 0),
        settlementMode,
        paymentId: b.payment_id || null,
        status: b.status,
        boarded: Boolean(b.boarded),
        createdAt: b.created_at
      };
    });

    return NextResponse.json(
      {
        owner: ownerRow
          ? {
              id: ownerRow.id,
              name: ownerRow.name,
              email: ownerRow.email,
              phone: ownerRow.phone,
              status: ownerRow.status,
              settlementMode: ownerRow.settlement_mode,
              directSettlementStatus: ownerRow.direct_settlement_status,
              payhereMerchantId: ownerRow.payhere_merchant_id || '',
              payhereSandbox: Boolean(ownerRow.payhere_sandbox),
              bankName: ownerRow.bank_name || '',
              bankBranch: ownerRow.bank_branch || '',
              bankAccountName: ownerRow.bank_account_name || '',
              maskedAccountNumber: maskBankAccountNumber(ownerRow.bank_account_number),
              settlementVerifiedAt: ownerRow.settlement_verified_at
            }
          : null,
        summary: {
          totalBuses: (buses || []).length,
          activeBuses: (buses || []).filter((b) => b.status === 'active').length,
          totalTrips: (trips || []).length,
          scheduledTrips: (trips || []).filter((t) => t.status === 'scheduled').length,
          departedTrips: (trips || []).filter((t) => t.status === 'departed').length,
          totalStaff: (staff || []).filter((s) => s.status === 'active').length,
          totalContacts: (contacts || []).filter((c) => c.active).length,
          confirmedBookings,
          lastMinuteBookings,
          lastMinuteRevenue,
          boardedPassengers,
          pendingBookings,
          pendingGrossAmount,
          cancelledBookings,
          disputedBookings,
          grossTicketRevenue,
          ownerNetRevenue,
          platformFees,
          directGrossRevenue,
          directCommissionOwed,
          agencyGrossRevenue,
          agencyOwnerPayoutDue,
          ownerShareRate: OWNER_SHARE_RATE,
          commissionRate: PLATFORM_COMMISSION_RATE
        },
        tripStats,
        tripBreakdown,
        recentBookings
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load operator overview' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
