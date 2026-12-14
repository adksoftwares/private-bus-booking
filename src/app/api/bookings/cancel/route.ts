import { NextResponse } from 'next/server';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { cancelBookingSchema } from '@/lib/validation/schemas';
import { cancelBooking } from '@/lib/services/booking-service';
import { invalidateTripSeatsCache } from '@/app/api/seats/status/route';
import { getVerifiedTicketTokenFromRequest } from '@/lib/ticket-cookie';

export async function POST(req: Request) {
  try {
    // 1. Abuse & Brute-Force Rate Limiting
    await enforceSharedRateLimit(req, 'cancel-booking', 15, 60);

    const body = await req.json();
    const { bookingId, accessToken } = cancelBookingSchema.parse(body);

    // 2. Identify caller (if signed in) and fallback to signed HttpOnly ticket cookie
    const user = await getAuthenticatedUser(req);
    const resolvedToken = accessToken || getVerifiedTicketTokenFromRequest(req, bookingId) || undefined;

    // 3. Delegate to authoritative domain service
    // Enforces cryptographic accessToken OR verified authenticated user ownership
    // Rejects phone-only cancellation to prevent unauthorized ticket cancellations
    const result = await cancelBooking(bookingId, user, resolvedToken);

    invalidateTripSeatsCache();

    return NextResponse.json(result);

  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error && typeof error === 'object' && 'issues' in error) {
      const zodErr = error as { issues: Array<{ message: string }> };
      return NextResponse.json(
        { error: zodErr.issues[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }
    console.error("Booking cancellation error:", error);
    return NextResponse.json({ error: 'Failed to process cancellation. Please try again.' }, { status: 500 });
  }
}
