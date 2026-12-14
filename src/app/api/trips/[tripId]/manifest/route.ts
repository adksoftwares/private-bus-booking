import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireTripStaffAssignment } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { BusSnapshot, RouteSnapshot } from '@/types/trip';

export async function GET(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    await enforceSharedRateLimit(req, 'trip_manifest_read', 30, 60);
    const { tripId } = await params;
    await requireTripStaffAssignment(req, tripId);

    const admin = getSupabaseAdminClient();
    const [
      { data: trip, error: tripErr },
      { data: bookings, error: bookingsErr },
      { data: assignments }
    ] = await Promise.all([
      admin.from('trips').select('*').eq('id', tripId).maybeSingle(),
      admin
        .from('bookings')
        .select('id, booking_reference, c_code, passenger_name, passenger_phone, passenger_email, seats, total_amount, fares, status, boarded, boarded_at, booking_type, created_at')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: false }),
      admin
        .from('staff_trip_assignments')
        .select('id, staff_id, assigned_role')
        .eq('trip_id', tripId)
    ]);

    if (tripErr) throw tripErr;
    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    if (bookingsErr) throw bookingsErr;

    const crewIds = (assignments || []).map((a) => a.staff_id);
    const crewMap = new Map<string, { name: string; phone: string | null }>();
    if (crewIds.length > 0) {
      const { data: staffRows } = await admin
        .from('staff')
        .select('id, name, phone')
        .in('id', crewIds);
      for (const s of staffRows || []) {
        crewMap.set(s.id, { name: s.name, phone: s.phone });
      }
    }

    const busSnapshot = trip.bus_snapshot as unknown as BusSnapshot;
    const routeSnapshot = trip.route_snapshot as unknown as RouteSnapshot;

    let confirmedSeats = 0;
    let boardedSeats = 0;
    let pendingSeats = 0;
    let cancelledBookings = 0;
    let grossRevenue = 0;

    const manifest = (bookings || []).map((b) => {
      const seatCount = Array.isArray(b.seats) ? b.seats.length : 0;
      if (b.status === 'confirmed' || b.status === 'boarded') {
        confirmedSeats += seatCount;
        grossRevenue += Number(b.total_amount || 0);
        if (b.boarded || b.status === 'boarded') {
          boardedSeats += seatCount;
        }
      } else if (b.status === 'pending') {
        pendingSeats += seatCount;
      } else if (b.status === 'cancelled') {
        cancelledBookings += 1;
      }

      return {
        id: b.id,
        bookingReference: b.booking_reference,
        cCode: b.c_code || '',
        passengerName: b.passenger_name,
        passengerPhone: b.passenger_phone,
        passengerEmail: b.passenger_email || '',
        seats: b.seats || [],
        totalAmount: Number(b.total_amount || 0),
        status: b.status,
        boarded: Boolean(b.boarded || b.status === 'boarded'),
        boardedAt: b.boarded_at,
        bookingType: b.booking_type,
        createdAt: b.created_at
      };
    });

    return NextResponse.json(
      {
        trip: {
          id: trip.id,
          departureDate: trip.departure_date,
          departureTime: trip.departure_time,
          arrivalTime: trip.arrival_time,
          status: trip.status,
          farePerSeat: Number(trip.fare_per_seat),
          routeSnapshot,
          busSnapshot
        },
        summary: {
          totalSeats: Number(busSnapshot?.totalSeats || 40),
          confirmedSeats,
          boardedSeats,
          pendingSeats,
          cancelledBookings,
          grossRevenue
        },
        assignedCrew: (assignments || []).map((a) => ({
          id: a.id,
          staffId: a.staff_id,
          assignedRole: a.assigned_role,
          name: crewMap.get(a.staff_id)?.name || 'Crew',
          phone: crewMap.get(a.staff_id)?.phone || ''
        })),
        manifest
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load trip manifest' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
