import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { DEFAULT_CURRENCY } from '@/lib/constants';
import { lookupBookingByReference } from '@/lib/services/booking-service';
import { getVerifiedTicketTokenFromRequest } from '@/lib/ticket-cookie';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { decryptMerchantSecret } from '@/lib/merchant-vault';

export async function POST(req: Request) {
  try {
    // 1. Distributed Rate limiting
    await enforceSharedRateLimit(req, 'payhere_hash', 30, 60);

    let body: { orderId?: string; accessToken?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const { orderId, accessToken } = body;

    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ error: 'Valid orderId is required' }, { status: 400 });
    }

    // 2. Fetch caller auth & authoritative booking first so we know whether Owner Direct Settlement applies
    const authUser = await getAuthenticatedUser(req);
    const resolvedToken = accessToken || getVerifiedTicketTokenFromRequest(req, orderId) || undefined;

    let booking;
    try {
      const result = await lookupBookingByReference(orderId, resolvedToken, authUser?.uid);
      booking = result.booking;
    } catch (lookupErr: unknown) {
      const err = lookupErr as { statusCode?: number; message?: string };
      const status = err.statusCode || 403;
      return NextResponse.json({ error: err.message || 'Booking not found for orderId' }, { status });
    }

    // 3. Strict State Machine: Payment hash can ONLY be generated for pending reservations
    if (booking.status !== 'pending') {
      return NextResponse.json(
        { error: `Cannot initiate payment for booking with status '${booking.status}'. Only pending reservations can be paid.` },
        { status: 400 }
      );
    }

    // 4. Resolve Direct Merchant Account (Client Bus Owner) vs Platform Agency PayHere credentials
    let merchantId = process.env.NEXT_PUBLIC_PAYHERE_MERCHANT_ID || process.env.PAYHERE_MERCHANT_ID || '';
    let secret = process.env.PAYHERE_SECRET || '';
    let sandbox = process.env.NEXT_PUBLIC_PAYHERE_SANDBOX === 'true';
    let settlementMode: 'direct_merchant' | 'platform_agency' = 'platform_agency';
    let operatorName = 'LankaBus Platform';

    if (booking.ownerId) {
      const admin = getSupabaseAdminClient();
      const { data: ownerRow } = await admin
        .from('owners')
        .select(
          'name, status, settlement_mode, direct_settlement_status, payhere_merchant_id, payhere_merchant_secret_enc, payhere_sandbox'
        )
        .eq('id', booking.ownerId)
        .maybeSingle();

      if (
        ownerRow &&
        ownerRow.status === 'active' &&
        ownerRow.settlement_mode === 'direct_merchant' &&
        ownerRow.direct_settlement_status === 'verified' &&
        ownerRow.payhere_merchant_id &&
        ownerRow.payhere_merchant_secret_enc
      ) {
        merchantId = ownerRow.payhere_merchant_id;
        secret = decryptMerchantSecret(ownerRow.payhere_merchant_secret_enc);
        sandbox = Boolean(ownerRow.payhere_sandbox);
        settlementMode = 'direct_merchant';
        operatorName = ownerRow.name;
      }
    }

    if (!merchantId || !secret) {
      console.error("Missing PayHere configuration: merchant ID or secret not available.");
      return NextResponse.json(
        { error: 'Payment gateway configuration is missing. Please contact administrator.' },
        { status: 500 }
      );
    }

    // 5. Authoritative amount derived directly from server record
    const amount = Number(booking.totalAmount);
    if (!amount || isNaN(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Invalid booking ticket amount' }, { status: 400 });
    }

    const currency = DEFAULT_CURRENCY; // LKR
    const formattedAmount = amount.toFixed(2);

    // 6. Official PayHere MD5 Hash generation:
    // md5sig = strtoupper(md5(merchant_id + order_id + amount_formatted + currency + strtoupper(md5(payhere_secret))))
    const hashedSecret = crypto.createHash('md5').update(secret).digest('hex').toUpperCase();
    const hashString = `${merchantId}${orderId}${formattedAmount}${currency}${hashedSecret}`;
    const finalHash = crypto.createHash('md5').update(hashString).digest('hex').toUpperCase();

    return NextResponse.json({
      hash: finalHash,
      merchantId,
      sandbox,
      settlementMode,
      operatorName,
      amount: formattedAmount,
      formattedAmount,
      currency,
      orderId
    });

  } catch (err: unknown) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    const errorObj = err as { statusCode?: number; message?: string };
    const statusCode = errorObj.statusCode || 500;
    console.error("PayHere hash generation error:", errorObj);
    return NextResponse.json(
      { error: errorObj.message || 'Internal error calculating payment hash.' },
      { status: statusCode }
    );
  }
}