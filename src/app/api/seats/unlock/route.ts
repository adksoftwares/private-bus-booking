import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { invalidateTripSeatsCache } from '@/app/api/seats/status/route';
import { getVerifiedGuestSessionId } from '@/lib/guest-session';

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'seat-unlock', 60, 60);

    let body: { tripId?: string; seatId?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const { tripId, seatId } = body;

    if (!tripId || !seatId) {
      return NextResponse.json({ error: 'tripId and seatId are required' }, { status: 400 });
    }

    const authUser = await getAuthenticatedUser(req);
    let callerId = '';

    if (authUser?.uid) {
      callerId = authUser.isAdmin ? 'admin' : authUser.uid;
    } else {
      const verifiedGuestId = getVerifiedGuestSessionId(req);
      if (!verifiedGuestId) {
        return NextResponse.json(
          { error: 'A verified session is required to release a seat lock.' },
          { status: 401 }
        );
      }
      callerId = verifiedGuestId;
    }

    const supabase = getSupabaseAdminClient();
    const { error: rpcError } = await supabase.rpc('unlock_seat_atomic', {
      p_trip_id: tripId,
      p_seat_id: seatId,
      p_user_id: callerId
    });

    if (rpcError) {
      console.error('Seat unlock RPC error:', rpcError);
      return NextResponse.json({ error: rpcError.message }, { status: 500 });
    }

    invalidateTripSeatsCache(tripId);

    return NextResponse.json({ success: true, releasedSeat: seatId });
  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Seat unlock error:', error);
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Failed to unlock seat' }, { status: err.statusCode || 500 });
  }
}
