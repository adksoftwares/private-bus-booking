import { NextResponse } from 'next/server';
import { getAuthenticatedUser, HttpError } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { createPendingBookingSchema } from '@/lib/validation/schemas';
import { createPendingBooking } from '@/lib/services/booking-service';
import { invalidateTripSeatsCache } from '@/app/api/seats/status/route';
import { getOrCreateGuestSession, getVerifiedGuestSessionId } from '@/lib/guest-session';
import { buildTicketTokenCookieHeader } from '@/lib/ticket-cookie';
import { enforcePendingReservationQuota, enforceSeatLockQuota, verifyTurnstileIfConfigured } from '@/lib/anti-hoard';

export async function POST(req: Request) {
  try {
    // 1. Abuse & Inventory-Hoarding Rate Limiting
    await enforceSharedRateLimit(req, 'create-pending', 8, 60);
    await enforceSharedRateLimit(req, 'create-pending-ip', 10, 600);

    // 2. Validate input schema & optional Turnstile verification
    const body = await req.json();
    await verifyTurnstileIfConfigured(req, (body as { turnstileToken?: unknown })?.turnstileToken);
    const validatedData = createPendingBookingSchema.parse(body);

    // 3. Authenticate caller server-side (anti-spoofing) + verify or mint signed HttpOnly guest session
    const authenticatedUser = await getAuthenticatedUser(req);
    let verifiedGuestId: string | undefined;
    let guestSetCookieHeader: string | null = null;

    if (!authenticatedUser) {
      const existingGuest = getVerifiedGuestSessionId(req);
      if (!existingGuest) {
        // Strictly throttle cookieless unauthenticated reservation attempts per IP.
        await enforceSharedRateLimit(req, 'seat-lock-guest-mint', 12, 600);
        await enforceSharedRateLimit(req, 'create-pending-no-cookie', 5, 600);
      }
      const guestSession = getOrCreateGuestSession(req);
      verifiedGuestId = guestSession.guestId;
      guestSetCookieHeader = guestSession.setCookieHeader;
    }

    const effectiveActorId = authenticatedUser?.uid || verifiedGuestId!;
    await enforceSeatLockQuota(effectiveActorId, validatedData.tripId, validatedData.selectedSeats);
    await enforcePendingReservationQuota(authenticatedUser?.uid, verifiedGuestId);

    // 4. Create pending booking via authoritative domain service
    const booking = await createPendingBooking({
      tripId: validatedData.tripId,
      selectedSeats: validatedData.selectedSeats,
      passengerDetails: validatedData.passengerDetails,
      authenticatedUser,
      guestSessionId: verifiedGuestId
    });

    invalidateTripSeatsCache(validatedData.tripId);

    const response = NextResponse.json({
      success: true,
      orderId: booking.id,
      bookingReference: booking.bookingReference,
      cCode: booking.cCode,
      accessToken: booking.accessToken,
      bookingType: booking.bookingType,
      amount: booking.totalAmount,
      originalAmount: booking.originalTotalAmount,
      isLastMinuteDeal: booking.isLastMinuteDeal,
      lastMinuteDiscountPct: booking.lastMinuteDiscountPct,
      commissionRate: booking.commissionRate,
      booking
    });

    if (guestSetCookieHeader) {
      response.headers.append('Set-Cookie', guestSetCookieHeader);
    }
    if (booking.accessToken) {
      response.headers.append('Set-Cookie', buildTicketTokenCookieHeader(booking.id, booking.accessToken));
    }

    return response;

  } catch (error: unknown) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error && typeof error === 'object' && 'issues' in error) {
      // Zod validation error
      const zodErr = error as { issues: Array<{ message: string }> };
      return NextResponse.json(
        { error: zodErr.issues[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }
    console.error("Create pending booking error:", error);
    return NextResponse.json({ error: 'Failed to create reservation. Please try again.' }, { status: 500 });
  }
}
