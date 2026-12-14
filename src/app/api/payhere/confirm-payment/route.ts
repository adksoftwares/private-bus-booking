import { NextResponse } from 'next/server';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { lookupBookingByReference } from '@/lib/services/booking-service';
import { getVerifiedTicketTokenFromRequest } from '@/lib/ticket-cookie';

/**
 * Read-only payment status verification endpoint.
 * Authoritative payment confirmation is performed EXCLUSIVELY via PayHere server-to-server IPN (/api/payhere/notify).
 * Never mutates booking or seat_locks state from a client call.
 */
async function checkVerifiedStatus(req: Request, orderId: string, accessToken?: string) {
  await enforceSharedRateLimit(req, 'confirm_payment_status', 30, 60);

  if (!orderId || typeof orderId !== 'string') {
    return NextResponse.json({ error: 'Valid orderId is required' }, { status: 400 });
  }

  const authUser = await getAuthenticatedUser(req);
  const resolvedToken = accessToken || getVerifiedTicketTokenFromRequest(req, orderId) || undefined;
  const { booking } = await lookupBookingByReference(orderId, resolvedToken, authUser?.uid);

  const isVerified = booking.status === 'confirmed' || booking.status === 'boarded';

  return NextResponse.json(
    {
      success: isVerified,
      verified: isVerified,
      status: booking.status,
      orderId: booking.id,
      message: isVerified
        ? 'Payment verified via PayHere gateway.'
        : 'Awaiting authoritative confirmation from PayHere payment notification.'
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get('orderId')?.trim() || '';
    return await checkVerifiedStatus(req, orderId);
  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: err.message || 'Failed to verify payment status.' },
      { status: err.statusCode || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    let body: { orderId?: string; accessToken?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    return await checkVerifiedStatus(req, body.orderId || '', body.accessToken);
  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: err.message || 'Failed to verify payment status.' },
      { status: err.statusCode || 500 }
    );
  }
}
