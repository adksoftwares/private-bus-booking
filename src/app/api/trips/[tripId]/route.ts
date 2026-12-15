import { NextResponse } from 'next/server';
import { getAuthenticatedRequestClient } from '@/lib/supabase/authenticated-client';
import { HttpError, requireTripOwnership } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { evaluateLastMinuteDeal, LAST_MINUTE_PLATFORM_COMMISSION_RATE } from '@/lib/last-minute';
import { updateTripSchema, formatZodError } from '@/lib/validation/schemas';
import { Database, Json } from '@/types/database';

// Avoid process-global and shared public caching for trip data that includes owner metadata.
export async function GET(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    await enforceSharedRateLimit(req, 'trip_detail_read', 60, 60);
    const { tripId } = await params;
    const supabase = getAuthenticatedRequestClient(req);
    const { data: trip, error } = await supabase
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .maybeSingle();

    if (error || !trip) {
      return NextResponse.json(
        { error: 'Trip not found' },
        { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const { data: activeLocks } = await supabase
      .from('seat_locks')
      .select('seat_id, status, expires_at')
      .eq('trip_id', tripId);

    const nowMs = Date.now();
    let occupiedCount = 0;
    for (const lock of activeLocks || []) {
      if (lock.status === 'booked' || (lock.status === 'locked' && lock.expires_at && new Date(lock.expires_at).getTime() > nowMs)) {
        occupiedCount += 1;
      }
    }

    const busSnap = (trip.bus_snapshot || {}) as { totalSeats?: number };
    const seatsRemaining = Math.max(0, Number(busSnap.totalSeats || 40) - occupiedCount);
    const lastMinuteEnabled = trip.last_minute_enabled !== false;
    const lastMinuteDiscountPct = Number(trip.last_minute_discount_pct ?? 15);
    const lastMinuteWindowMinutes = Number(trip.last_minute_window_minutes ?? 180);
    const lastMinuteCommissionRate = Number(trip.last_minute_commission_rate ?? LAST_MINUTE_PLATFORM_COMMISSION_RATE);

    const formattedTrip = {
      id: trip.id,
      busId: trip.bus_id,
      ownerId: trip.owner_id,
      routeId: trip.route_id,
      routeSnapshot: trip.route_snapshot,
      busSnapshot: trip.bus_snapshot,
      departureDate: trip.departure_date,
      departureTime: trip.departure_time,
      arrivalTime: trip.arrival_time,
      duration: trip.duration,
      baseFare: trip.base_fare,
      farePerSeat: trip.fare_per_seat,
      operatorName: trip.operator_name,
      status: trip.status,
      lastMinuteEnabled,
      lastMinuteDiscountPct,
      lastMinuteWindowMinutes,
      lastMinuteCommissionRate,
      lastMinute: evaluateLastMinuteDeal(
        {
          departureDate: trip.departure_date,
          departureTime: trip.departure_time,
          baseFare: Number(trip.base_fare),
          farePerSeat: Number(trip.fare_per_seat),
          status: trip.status,
          lastMinuteEnabled,
          lastMinuteDiscountPct,
          lastMinuteWindowMinutes,
          lastMinuteCommissionRate,
          seatsRemaining
        },
        nowMs
      )
    };

    return NextResponse.json(
      { trip: formattedTrip },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }
    console.error('GET /api/trips/[tripId] error:', err);
    return NextResponse.json(
      { error: 'Failed to fetch trip' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    await enforceSharedRateLimit(req, 'update_trip', 30, 60);
    const { tripId } = await params;

    // 1. Authoritative Server Ownership Check (Caller must be Admin or the Trip's verified Owner)
    const user = await requireTripOwnership(req, tripId);

    // 2. Validate update payload with Zod
    const body = await req.json();
    const parseResult = updateTripSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: formatZodError(parseResult.error) },
        { status: 400 }
      );
    }

    const {
      status,
      farePerSeat,
      departureTime,
      arrivalTime,
      lastMinuteEnabled,
      lastMinuteDiscountPct,
      lastMinuteWindowMinutes
    } = parseResult.data;
    const supabase = getAuthenticatedRequestClient(req);

    const updates: Database['public']['Tables']['trips']['Update'] = {
      updated_at: new Date().toISOString()
    };

    if (status) {
      updates.status = status;
    }

    if (farePerSeat !== undefined && farePerSeat !== null) {
      const newFare = Number(farePerSeat);
      updates.base_fare = newFare;
      updates.fare_per_seat = newFare;
    }

    if (departureTime) {
      updates.departure_time = departureTime;
    }

    if (arrivalTime) {
      updates.arrival_time = arrivalTime;
    }

    if (typeof lastMinuteEnabled === 'boolean') {
      updates.last_minute_enabled = lastMinuteEnabled;
    }

    if (lastMinuteDiscountPct !== undefined && lastMinuteDiscountPct !== null) {
      updates.last_minute_discount_pct = Number(lastMinuteDiscountPct);
    }

    if (lastMinuteWindowMinutes !== undefined && lastMinuteWindowMinutes !== null) {
      updates.last_minute_window_minutes = Number(lastMinuteWindowMinutes);
    }

    const { error: updateError } = await supabase
      .from('trips')
      .update(updates)
      .eq('id', tripId);

    if (updateError) {
      console.error("Failed to update trip:", updateError);
      return NextResponse.json({ error: 'Failed to update trip' }, { status: 500 });
    }

    // 3. Audit Log
    try {
      await supabase.from('audit_logs').insert([{
        action: 'trip_updated',
        resource_type: 'trip',
        resource_id: tripId,
        actor_id: user.uid,
        metadata: updates as unknown as Json,
        created_at: new Date().toISOString()
      }]);
    } catch (auditErr) {
      console.warn("Non-critical: Audit log insert error:", auditErr);
    }

    return NextResponse.json({ success: true, tripId });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    const statusCode = err.statusCode || 500;
    return NextResponse.json({ error: err.message || 'Failed to update trip' }, { status: statusCode });
  }
}
