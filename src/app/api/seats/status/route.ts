import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedUser } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { getVerifiedGuestSessionId } from '@/lib/guest-session';

interface CachedSeatLock {
  seat_id: string;
  user_id: string;
  status: string;
  expires_at: string | null;
}

interface CachedTripSeats {
  locks: CachedSeatLock[];
  cachedAt: number;
}

const tripSeatsMemoryCache = new Map<string, CachedTripSeats>();
const SEATS_CACHE_TTL_SECONDS = 5;
const SEATS_CACHE_TTL_MS = SEATS_CACHE_TTL_SECONDS * 1000;

function getRedisCreds() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

async function redisGetTripSeats(tripId: string): Promise<CachedSeatLock[] | null> {
  const redis = getRedisCreds();
  if (!redis) return null;
  try {
    const key = encodeURIComponent(`seats:status:${tripId}`);
    const res = await fetch(`${redis.url}/get/${key}`, {
      headers: { Authorization: `Bearer ${redis.token}` },
      cache: 'no-store'
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string | null };
    if (!json.result) return null;
    return JSON.parse(json.result) as CachedSeatLock[];
  } catch {
    return null;
  }
}

async function redisSetTripSeats(tripId: string, locks: CachedSeatLock[]): Promise<void> {
  const redis = getRedisCreds();
  if (!redis) return;
  try {
    await fetch(`${redis.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([['SET', `seats:status:${tripId}`, JSON.stringify(locks), 'EX', String(SEATS_CACHE_TTL_SECONDS)]])
    });
  } catch {
    // non-fatal
  }
}

export function invalidateTripSeatsCache(tripId?: string) {
  if (tripId) {
    tripSeatsMemoryCache.delete(tripId);
    const redis = getRedisCreds();
    if (redis) {
      void fetch(`${redis.url}/del/${encodeURIComponent(`seats:status:${tripId}`)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${redis.token}` }
      }).catch(() => {});
    }
  } else {
    tripSeatsMemoryCache.clear();
  }
}

function buildMaskedStatuses(locks: CachedSeatLock[], callerId: string | null, nowMs: number) {
  const statuses: Record<string, { status: 'locked' | 'booked'; isMine: boolean; userId: string; expiresAt?: number }> = {};

  for (const lock of locks) {
    const isMine = Boolean(callerId && lock.user_id === callerId);
    const safeUserId = isMine && callerId ? callerId : 'masked';

    if (lock.status === 'booked') {
      statuses[lock.seat_id] = {
        status: 'booked',
        isMine,
        userId: safeUserId
      };
    } else if (lock.status === 'locked' && lock.expires_at) {
      const expTime = new Date(lock.expires_at).getTime();
      if (expTime > nowMs) {
        statuses[lock.seat_id] = {
          status: 'locked',
          isMine,
          userId: safeUserId,
          expiresAt: expTime
        };
      }
    }
  }

  return statuses;
}

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'seat_status', 60, 60);

    const { searchParams } = new URL(req.url);
    const tripId = searchParams.get('tripId');

    if (!tripId) {
      return NextResponse.json({ error: 'tripId is required' }, { status: 400 });
    }

    const authUser = await getAuthenticatedUser(req);
    const callerId = authUser?.uid || getVerifiedGuestSessionId(req) || null;
    const nowMs = Date.now();

    // 1. Check cross-instance Redis cache when available
    const redisLocks = await redisGetTripSeats(tripId);
    if (redisLocks) {
      return NextResponse.json(
        { statuses: buildMaskedStatuses(redisLocks, callerId, nowMs) },
        { headers: { 'X-Cache': 'HIT-REDIS', 'Cache-Control': 'private, no-store' } }
      );
    }

    // 2. Fallback to short local cache only when Redis isn't configured
    if (!getRedisCreds()) {
      const cached = tripSeatsMemoryCache.get(tripId);
      if (cached && nowMs - cached.cachedAt < SEATS_CACHE_TTL_MS) {
        return NextResponse.json(
          { statuses: buildMaskedStatuses(cached.locks, callerId, nowMs) },
          { headers: { 'X-Cache': 'HIT-LOCAL', 'Cache-Control': 'private, no-store' } }
        );
      }
    }

    const supabase = getSupabaseAdminClient();
    const { data: seatLocks, error: selectError } = await supabase
      .from('seat_locks')
      .select('seat_id, user_id, status, expires_at')
      .eq('trip_id', tripId);

    if (selectError) {
      console.error('GET /api/seats/status error:', selectError);
      return NextResponse.json({ error: selectError.message }, { status: 500 });
    }

    const validLocks = seatLocks || [];
    if (getRedisCreds()) {
      await redisSetTripSeats(tripId, validLocks);
    } else {
      tripSeatsMemoryCache.set(tripId, { locks: validLocks, cachedAt: nowMs });
    }

    return NextResponse.json(
      { statuses: buildMaskedStatuses(validLocks, callerId, nowMs) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: err.message || 'Failed to fetch seat statuses' },
      { status: err.statusCode || 500 }
    );
  }
}
