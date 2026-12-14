import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { HttpError } from '@/lib/auth-server';
import { MAX_SEATS_PER_BOOKING } from '@/lib/constants';

export const MAX_ACTIVE_LOCKS_PER_SESSION_ALL_TRIPS = 12;
export const MAX_ACTIVE_PENDING_BOOKINGS_PER_ACTOR = 3;

/**
 * Optional Cloudflare Turnstile challenge verification.
 * Activated automatically whenever TURNSTILE_SECRET_KEY is configured in environment.
 */
export async function verifyTurnstileIfConfigured(req: Request, bodyToken?: unknown): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret || secret.includes('placeholder')) return;

  const token =
    (typeof bodyToken === 'string' && bodyToken.trim()) ||
    req.headers.get('cf-turnstile-response')?.trim() ||
    '';

  if (!token) {
    throw new HttpError(403, 'Human verification challenge is required before locking seats.');
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);

    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form
    });

    if (!verifyRes.ok) {
      throw new HttpError(503, 'Bot verification service unavailable. Please try again.');
    }

    const result = (await verifyRes.json()) as { success?: boolean };
    if (!result.success) {
      throw new HttpError(403, 'Human verification failed. Please retry the challenge.');
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'Bot verification service unavailable. Please try again.');
  }
}

/**
 * Prevents one user/guest session from hoarding seats across one or multiple trips.
 */
export async function enforceSeatLockQuota(
  effectiveUserId: string,
  tripId: string,
  requestedSeats: string[]
): Promise<void> {
  if (!effectiveUserId) return;

  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { data: activeLocks, error } = await admin
    .from('seat_locks')
    .select('trip_id, seat_id')
    .eq('user_id', effectiveUserId)
    .eq('status', 'locked')
    .gt('expires_at', nowIso);

  if (error) {
    console.error('Seat lock quota check error:', error);
    return;
  }

  const requestedSet = new Set(requestedSeats);
  let activeSameTripOtherSeats = 0;
  let activeTotalOtherSeats = 0;

  for (const lock of activeLocks || []) {
    if (lock.trip_id === tripId && requestedSet.has(lock.seat_id)) {
      continue;
    }
    activeTotalOtherSeats += 1;
    if (lock.trip_id === tripId) {
      activeSameTripOtherSeats += 1;
    }
  }

  if (activeSameTripOtherSeats + requestedSet.size > MAX_SEATS_PER_BOOKING) {
    throw new HttpError(
      429,
      `You can hold at most ${MAX_SEATS_PER_BOOKING} seats on a single trip at a time. Release a seat before selecting another.`
    );
  }

  if (activeTotalOtherSeats + requestedSet.size > MAX_ACTIVE_LOCKS_PER_SESSION_ALL_TRIPS) {
    throw new HttpError(
      429,
      `Seat hold limit reached (${MAX_ACTIVE_LOCKS_PER_SESSION_ALL_TRIPS} seats maximum across active trips). Complete or release existing holds first.`
    );
  }
}

/**
 * Caps active unpaid pending reservations per signed-in user or guest session
 * to stop automated checkout-hold inventory exhaustion.
 */
export async function enforcePendingReservationQuota(
  authenticatedUserId?: string,
  guestSessionId?: string
): Promise<void> {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  if (authenticatedUserId) {
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { count } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', authenticatedUserId)
      .eq('status', 'pending')
      .gte('created_at', thirtyMinAgo);

    if ((count ?? 0) >= MAX_ACTIVE_PENDING_BOOKINGS_PER_ACTOR) {
      throw new HttpError(
        429,
        'You already have multiple unpaid reservations pending. Please complete payment or cancel an existing pending booking first.'
      );
    }
    return;
  }

  if (guestSessionId) {
    const { data: activeGuestBookingLocks } = await admin
      .from('seat_locks')
      .select('booking_id')
      .eq('user_id', guestSessionId)
      .eq('status', 'locked')
      .gt('expires_at', nowIso)
      .not('booking_id', 'is', null);

    const distinctPendingBookings = new Set(
      (activeGuestBookingLocks || []).map((r) => r.booking_id).filter(Boolean)
    );
    if (distinctPendingBookings.size >= MAX_ACTIVE_PENDING_BOOKINGS_PER_ACTOR) {
      throw new HttpError(
        429,
        'Guest reservation limit reached. Please complete or cancel your existing pending booking before creating another.'
      );
    }
  }
}
