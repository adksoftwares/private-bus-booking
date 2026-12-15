import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { getColomboDateString, getColomboNowParts } from '@/lib/date-utils';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { evaluateLastMinuteDeal, LAST_MINUTE_PLATFORM_COMMISSION_RATE } from '@/lib/last-minute';
import { BookedSeatInfo, BusSnapshot, RouteSnapshot, Trip } from '@/types/trip';

function normalizePlace(value: string): string {
  return value.toLowerCase().trim();
}

function cityMatches(candidate: string | undefined, query: string): boolean {
  if (!candidate || !query) return false;
  const c = normalizePlace(candidate);
  const q = normalizePlace(query);
  return c === q || c.includes(q) || q.includes(c);
}

function tripMatchesRoute(route: RouteSnapshot, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  const stops = [
    route.startCity,
    ...(route.stops || []).map((s) => s.city),
    route.endCity
  ].filter(Boolean);

  if (from && to) {
    let fromIndex = -1;
    let toIndex = -1;
    for (let i = 0; i < stops.length; i++) {
      if (fromIndex === -1 && cityMatches(stops[i], from)) {
        fromIndex = i;
      }
      if (cityMatches(stops[i], to)) {
        toIndex = i;
      }
    }
    return fromIndex !== -1 && toIndex !== -1 && fromIndex < toIndex;
  }

  if (from) {
    return stops.slice(0, -1).some((s) => cityMatches(s, from));
  }
  if (to) {
    return stops.slice(1).some((s) => cityMatches(s, to));
  }
  return true;
}

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'trips_upcoming', 60, 60);

    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get('limit') || '12');
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, limitParam), 30) : 12;
    const from = searchParams.get('from')?.trim() || '';
    const to = searchParams.get('to')?.trim() || '';
    const excludeDate = searchParams.get('excludeDate')?.trim() || '';

    const { date: todayColombo, time: nowColombo } = getColomboNowParts();
    const minDate = getColomboDateString(0);

    const supabase = getSupabaseAdminClient();
    const { data: rows, error } = await supabase
      .from('trips')
      .select('*')
      .eq('status', 'scheduled')
      .gte('departure_date', minDate)
      .order('departure_date', { ascending: true })
      .order('departure_time', { ascending: true })
      .limit(200);

    if (error) throw error;

    const upcomingPool = (rows || []).filter((row) => {
      if (row.departure_date === todayColombo && row.departure_time < nowColombo) {
        return false;
      }
      const route = (row.route_snapshot || {}) as unknown as RouteSnapshot;
      return tripMatchesRoute(route, from, to);
    });

    const tripIds = upcomingPool.slice(0, 60).map((t) => t.id);
    const locksMap: Record<string, Record<string, BookedSeatInfo>> = {};

    if (tripIds.length > 0) {
      const { data: seatLocks } = await supabase
        .from('seat_locks')
        .select('trip_id, seat_id, status, expires_at')
        .in('trip_id', tripIds);

      const nowMs = Date.now();
      for (const lock of seatLocks || []) {
        if (
          lock.status === 'booked' ||
          (lock.status === 'locked' && lock.expires_at && new Date(lock.expires_at).getTime() > nowMs)
        ) {
          if (!locksMap[lock.trip_id]) locksMap[lock.trip_id] = {};
          locksMap[lock.trip_id][lock.seat_id] = {
            status: lock.status as BookedSeatInfo['status'],
            uid: 'masked'
          };
        }
      }
    }

    const nowEpochMs = Date.now();
    const mapTripRow = (t: (typeof upcomingPool)[number]): Trip & { seatsRemaining: number } => {
      const busSnapshot = t.bus_snapshot as unknown as BusSnapshot;
      const bookedSeats = locksMap[t.id] || {};
      const totalSeats = Number(busSnapshot?.totalSeats || 40);
      const occupiedCount = Object.keys(bookedSeats).length;
      const seatsRemaining = Math.max(0, totalSeats - occupiedCount);
      const lastMinuteEnabled = t.last_minute_enabled !== false;
      const lastMinuteDiscountPct = Number(t.last_minute_discount_pct ?? 15);
      const lastMinuteWindowMinutes = Number(t.last_minute_window_minutes ?? 180);
      const lastMinuteCommissionRate = Number(t.last_minute_commission_rate ?? LAST_MINUTE_PLATFORM_COMMISSION_RATE);

      return {
        id: t.id,
        busId: t.bus_id,
        ownerId: t.owner_id,
        routeId: t.route_id || '',
        routeSnapshot: t.route_snapshot as unknown as RouteSnapshot,
        busSnapshot,
        departureDate: t.departure_date,
        departureTime: t.departure_time,
        arrivalTime: t.arrival_time || undefined,
        duration: t.duration || undefined,
        baseFare: Number(t.base_fare),
        farePerSeat: Number(t.fare_per_seat),
        operatorName: t.operator_name || busSnapshot?.operatorName || undefined,
        status: t.status as Trip['status'],
        lastMinuteEnabled,
        lastMinuteDiscountPct,
        lastMinuteWindowMinutes,
        lastMinuteCommissionRate,
        lastMinute: evaluateLastMinuteDeal(
          {
            departureDate: t.departure_date,
            departureTime: t.departure_time,
            baseFare: Number(t.base_fare),
            farePerSeat: Number(t.fare_per_seat),
            status: t.status,
            lastMinuteEnabled,
            lastMinuteDiscountPct,
            lastMinuteWindowMinutes,
            lastMinuteCommissionRate,
            seatsRemaining
          },
          nowEpochMs
        ),
        bookedSeats,
        seatsRemaining,
        createdAt: new Date(t.created_at).getTime(),
        updatedAt: new Date(t.updated_at).getTime()
      };
    };

    const allEvaluatedTrips = upcomingPool.slice(0, 60).map(mapTripRow);
    const mappedTrips = allEvaluatedTrips.slice(0, limit);
    const lastMinuteDeals = allEvaluatedTrips
      .filter((tr) => tr.lastMinute?.isActive && tr.seatsRemaining > 0)
      .slice(0, 6);

    // Build deduplicated active corridors from real scheduled trips
    const routeStatsMap = new Map<
      string,
      {
        startCity: string;
        endCity: string;
        minFare: number;
        tripCount: number;
        nextDepartureDate: string;
        nextDepartureTime: string;
        busTypes: Set<string>;
      }
    >();

    const dateStatsMap = new Map<
      string,
      { date: string; tripCount: number; minFare: number }
    >();

    for (const row of upcomingPool) {
      const route = (row.route_snapshot || {}) as unknown as RouteSnapshot;
      const bus = (row.bus_snapshot || {}) as unknown as BusSnapshot;
      const start = route.startCity?.trim();
      const end = route.endCity?.trim();
      const fare = Number(row.fare_per_seat || row.base_fare || 0);

      if (start && end) {
        const key = `${start.toLowerCase()}__${end.toLowerCase()}`;
        const existing = routeStatsMap.get(key);
        if (!existing) {
          routeStatsMap.set(key, {
            startCity: start,
            endCity: end,
            minFare: fare,
            tripCount: 1,
            nextDepartureDate: row.departure_date,
            nextDepartureTime: row.departure_time,
            busTypes: new Set(bus?.type ? [bus.type] : [])
          });
        } else {
          existing.tripCount += 1;
          if (fare > 0 && fare < existing.minFare) existing.minFare = fare;
          if (bus?.type) existing.busTypes.add(bus.type);
        }
      }

      if (!excludeDate || row.departure_date !== excludeDate) {
        const dExisting = dateStatsMap.get(row.departure_date);
        if (!dExisting) {
          dateStatsMap.set(row.departure_date, {
            date: row.departure_date,
            tripCount: 1,
            minFare: fare
          });
        } else {
          dExisting.tripCount += 1;
          if (fare > 0 && fare < dExisting.minFare) dExisting.minFare = fare;
        }
      }
    }

    const popularRoutes = Array.from(routeStatsMap.values())
      .map((r) => ({
        startCity: r.startCity,
        endCity: r.endCity,
        minFare: r.minFare,
        tripCount: r.tripCount,
        nextDepartureDate: r.nextDepartureDate,
        nextDepartureTime: r.nextDepartureTime,
        busTypes: Array.from(r.busTypes)
      }))
      .sort((a, b) => b.tripCount - a.tripCount)
      .slice(0, 8);

    const nextAvailableDates = Array.from(dateStatsMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 7);

    return NextResponse.json(
      {
        todayColombo,
        upcomingTrips: mappedTrips,
        lastMinuteDeals,
        popularRoutes,
        nextAvailableDates
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load upcoming trips' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
