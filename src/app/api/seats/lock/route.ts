import { NextResponse } from 'next/server';
import { atomicLockSeats } from '@/lib/services/booking-service';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { invalidateTripSeatsCache } from '@/app/api/seats/status/route';
import { getOrCreateGuestSession } from '@/lib/guest-session';

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'seat-lock', 60, 60);

    let body: { tripId?: string; seatId?: string; seatIds?: string[] };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const { tripId, seatId, seatIds } = body;

    if (!tripId || (!seatId && (!seatIds || seatIds.length === 0))) {
      return NextResponse.json({ error: 'tripId and seatId(s) are required' }, { status: 400 });
    }

    const seatsToLock: string[] = seatIds || [seatId as string];
    const authUser = await getAuthenticatedUser(req);

    let effectiveUserId: string;
    let setCookieHeader: string | null = null;

    if (authUser?.uid) {
      effectiveUserId = authUser.uid;
    } else {
      const guestSession = getOrCreateGuestSession(req);
      effectiveUserId = guestSession.guestId;
      setCookieHeader = guestSession.setCookieHeader;
    }

    const lockResult = await atomicLockSeats(tripId, seatsToLock, effectiveUserId);

    if (!lockResult.success) {
      const res = NextResponse.json(
        {
          success: false,
          conflictingSeat: lockResult.conflictingSeat,
          message: `Seat ${lockResult.conflictingSeat} is no longer available.`
        },
        { status: 409 }
      );
      if (setCookieHeader) res.headers.set('Set-Cookie', setCookieHeader);
      return res;
    }

    invalidateTripSeatsCache(tripId);

    const res = NextResponse.json({
      success: true,
      lockedSeats: seatsToLock
    });
    if (setCookieHeader) res.headers.set('Set-Cookie', setCookieHeader);
    return res;
  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Seat lock error:', error);
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Failed to lock seat' }, { status: err.statusCode || 500 });
  }
}
