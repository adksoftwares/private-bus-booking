import { NextResponse } from 'next/server';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { lookupBookingSchema } from '@/lib/validation/schemas';
import { lookupBookingByReference } from '@/lib/services/booking-service';
import { buildTicketTokenCookieHeader, getVerifiedTicketTokenFromRequest } from '@/lib/ticket-cookie';

export async function POST(req: Request) {
  try {
    // 1. Rate limiting against enumeration and brute force (30 requests / minute)
    await enforceSharedRateLimit(req, 'lookup-booking', 30, 60);

    const body = await req.json();
    const { reference, bookingId, phone, accessToken } = lookupBookingSchema.parse(body);
    const targetRef = (reference || bookingId)!.trim();

    const authenticatedUser = await getAuthenticatedUser(req);
    const cookieToken = getVerifiedTicketTokenFromRequest(req, targetRef);
    const resolvedToken = accessToken || cookieToken || undefined;

    // Stricter brute-force throttle for unauthenticated phone-only lookups
    if (phone && !resolvedToken && !authenticatedUser?.uid) {
      await enforceSharedRateLimit(req, 'lookup-booking-phone', 8, 60);
    }

    // 2. Delegate lookup and authorization to domain service
    const { booking, trip } = await lookupBookingByReference(
      targetRef,
      resolvedToken,
      authenticatedUser?.uid,
      phone
    );

    const response = NextResponse.json({
      success: true,
      booking,
      trip
    });

    if (accessToken && booking?.id) {
      response.headers.append('Set-Cookie', buildTicketTokenCookieHeader(booking.id, accessToken));
    }

    return response;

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
    console.error("Booking lookup error:", error);
    return NextResponse.json({ error: 'Failed to look up booking. Please try again.' }, { status: 500 });
  }
}
