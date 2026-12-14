import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { submitBusRatingSchema, formatZodError } from '@/lib/validation/schemas';
import { getVerifiedTicketTokenFromRequest } from '@/lib/ticket-cookie';
import { Json } from '@/types/database';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'ratings_read', 60, 60);

    const { searchParams } = new URL(req.url);
    const busId = searchParams.get('busId');

    const supabase = getSupabaseAdminClient();

    if (busId) {
      // Strictly select only public-safe columns (never booking_id or user_id)
      const { data: reviews, error } = await supabase
        .from('bus_reviews')
        .select('id, bus_id, passenger_name, rating, comment, cleanliness_rating, punctuality_rating, comfort_rating, created_at')
        .eq('bus_id', busId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const count = reviews.length;
      const avg = count > 0
        ? Number((reviews.reduce((acc, r) => acc + r.rating, 0) / count).toFixed(1))
        : 5.0;

      return NextResponse.json({
        busId,
        rating: avg,
        ratingCount: count,
        reviews
      });
    }

    // Return aggregate bus ratings
    const { data: allReviews, error } = await supabase
      .from('bus_reviews')
      .select('bus_id, rating');

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const ratingsMap: Record<string, { rating: number; count: number }> = {};
    for (const r of allReviews || []) {
      if (!ratingsMap[r.bus_id]) {
        ratingsMap[r.bus_id] = { rating: 0, count: 0 };
      }
      ratingsMap[r.bus_id].rating += r.rating;
      ratingsMap[r.bus_id].count += 1;
    }

    const result: Record<string, { rating: number; count: number }> = {};
    for (const [bId, data] of Object.entries(ratingsMap)) {
      result[bId] = {
        rating: Number((data.rating / data.count).toFixed(1)),
        count: data.count
      };
    }

    return NextResponse.json({ ratings: result });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Failed to fetch ratings' }, { status: err.statusCode || 500 });
  }
}

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'submit_rating', 10, 60);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parseResult = submitBusRatingSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: formatZodError(parseResult.error) }, { status: 400 });
    }

    const { busId, bookingId, rating, review, accessToken: schemaToken } = parseResult.data;
    const providedToken = schemaToken || getVerifiedTicketTokenFromRequest(req, bookingId) || undefined;
    const supabase = getSupabaseAdminClient();

    const authUser = await getAuthenticatedUser(req);

    // Verify booking eligibility (must be confirmed or boarded)
    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select('id, trip_id, user_id, passenger_name, status, access_token, access_token_hash, trip_snapshot')
      .eq('id', bookingId)
      .maybeSingle();

    if (bookingError || !booking) {
      return NextResponse.json({ error: 'Valid booking reference is required to submit a rating.' }, { status: 404 });
    }

    if (booking.status !== 'confirmed' && booking.status !== 'boarded') {
      return NextResponse.json({ error: 'Only confirmed or completed journeys can be reviewed.' }, { status: 400 });
    }

    // Strict ownership verification:
    // - Account bookings (booking.user_id NOT NULL) require matching authenticated uid
    // - Guest bookings (booking.user_id IS NULL) ALWAYS require valid cryptographic accessToken (even if caller is signed in!)
    if (booking.user_id) {
      if (!authUser || booking.user_id !== authUser.uid) {
        return NextResponse.json({ error: 'You can only rate trips booked under your account.' }, { status: 403 });
      }
    } else {
      if (!providedToken) {
        return NextResponse.json(
          { error: 'Valid booking access token is required to submit a verified guest review.' },
          { status: 403 }
        );
      }

      const providedHash = crypto.createHash('sha256').update(providedToken).digest('hex');
      const storedHash = booking.access_token_hash || undefined;
      const storedToken = booking.access_token || undefined;

      const tokenMatches =
        (storedHash && (storedHash === providedHash || storedHash === providedToken)) ||
        (storedToken && (storedToken === providedToken || storedToken === providedHash));

      if (!tokenMatches) {
        return NextResponse.json(
          { error: 'Valid booking access token is required to submit a verified guest review.' },
          { status: 403 }
        );
      }
    }

    // Verify the booking belongs to this exact bus (fail closed if busId cannot be resolved)
    const tripSnapshot = booking.trip_snapshot as Record<string, unknown> | null;
    const busSnapshot = tripSnapshot?.busSnapshot as Record<string, unknown> | null;
    let tripBusId = (tripSnapshot?.busId as string) || (busSnapshot?.id as string) || '';

    if (!tripBusId && booking.trip_id) {
      const { data: tripRow } = await supabase
        .from('trips')
        .select('bus_id')
        .eq('id', booking.trip_id)
        .maybeSingle();
      tripBusId = tripRow?.bus_id || '';
    }

    if (!tripBusId || tripBusId !== busId) {
      return NextResponse.json({ error: 'This booking does not match the selected bus.' }, { status: 400 });
    }

    // Anti-review stuffing
    const { data: existingReview } = await supabase
      .from('bus_reviews')
      .select('id')
      .eq('bus_id', busId)
      .eq('booking_id', bookingId)
      .maybeSingle();

    if (existingReview) {
      return NextResponse.json({ error: 'You have already submitted a review for this journey.' }, { status: 409 });
    }

    const passengerName = booking.passenger_name ? `${booking.passenger_name[0]}***` : 'Verified Passenger';

    const { error: insertReviewError } = await supabase.from('bus_reviews').insert([
      {
        bus_id: busId,
        booking_id: bookingId,
        user_id: authUser?.uid || null,
        passenger_name: passengerName,
        rating,
        comment: review?.trim() || null,
        created_at: new Date().toISOString()
      }
    ]);

    if (insertReviewError) {
      console.error('Insert rating error:', insertReviewError);
      return NextResponse.json({ error: 'Failed to save bus rating.' }, { status: 500 });
    }

    try {
      await supabase.from('audit_logs').insert([
        {
          action: 'bus_rated',
          resource_type: 'bus',
          resource_id: busId,
          actor_id: authUser?.uid || 'guest',
          metadata: { bookingId, rating } as unknown as Json,
          created_at: new Date().toISOString()
        }
      ]);
    } catch {
      // ignore non-critical audit error
    }

    return NextResponse.json({
      success: true,
      message: 'Thank you for rating your journey! Your feedback helps fellow Sri Lankan travelers.'
    });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: err.statusCode || 500 });
  }
}
