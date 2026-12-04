import { NextResponse } from 'next/server';
import { atomicLockSeats } from '@/lib/services/booking-service';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { invalidateTripSeatsCache } from '@/app/api/seats/status/route';

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'seat-lock', 60, 60);

    let body: { tripId?: string; seatId?: string; seatIds?: string[]; guestSessionId?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }
    const { tripId, seatId, seatIds, guestSessionId } = body;

    if (!tripId || (!seatId && (!seatIds || seatIds.length === 0))) {
      return NextResponse.json({ error: 'tripId and seatId(s) are required' }, { status: 400 });
    }

    const seatsToLock: string[] = seatIds || [seatId as string];
    let effectiveUserId = guestSessionId || 'anonymous_guest';
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const user = await getAuthenticatedUser(req);
      if (user?.uid) effectiveUserId = user.uid;
    }

    const lockResult = await atomicLockSeats(tripId, seatsToLock, effectiveUserId);

    if (!lockResult.success) {
      return NextResponse.json({
        success: false,
        conflictingSeat: lockResult.conflictingSeat,
        message: `Seat ${lockResult.conflictingSeat} is no longer available.`
      }, { status: 409 });
    }

    // Invalidate seat status cache for this trip so subsequent reads get updated state immediately
    invalidateTripSeatsCache(tripId);

    return NextResponse.json({
      success: true,
      lockedSeats: seatsToLock
    });

  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Seat lock error:", error);
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Failed to lock seat' }, { status: err.statusCode || 500 });
  }
}
