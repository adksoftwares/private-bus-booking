import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireOwner } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { BookingFares } from '@/types/booking';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_overview_read', 30, 60);
    const authUser = await requireOwner(req);
    const { searchParams } = new URL(req.url);
    const requestedOwnerId = searchParams.get('ownerId');
    const targetOwnerId = authUser.isAdmin && requestedOwnerId ? requestedOwnerId : authUser.uid;

    const admin = getSupabaseAdminClient();
    const [
      { data: ownerRow },
      { data: buses },
      { data: trips },
      { data: staff },
      { data: contacts },
      { data: bookings, error: bookingsErr }
    ] = await Promise.all([
      admin.from('owners').select('*').eq('id', targetOwnerId).maybeSingle(),
      admin.from('buses').select('id, status').eq('owner_id', targetOwnerId),
      admin.from('trips').select('id, status, departure_date').eq('owner_id', targetOwnerId),
      admin.from('staff').select('id, status').eq('owner_id', targetOwnerId),
      admin.from('owner_contacts').select('id, active').eq('owner_id', targetOwnerId),
      admin
        .from('bookings')
        .select('id, booking_reference, trip_id, passenger_name, passenger_phone, seats, total_amount, fares, status, boarded, created_at')
        .eq('owner_id', targetOwnerId)
        .order('created_at', { ascending: false })
        .limit(500)
    ]);

    if (bookingsErr) throw bookingsErr;

    let grossTicketRevenue = 0;
    let ownerNetRevenue = 0;
    let platformFees = 0;
    let confirmedBookings = 0;
    let boardedPassengers = 0;

    const tripStats: Record<
      string,
      {
        bookedSeatsCount: number;
        bookingsCount: number;
        boardedCount: number;
        grossRevenue: number;
        ownerNetRevenue: number;
      }
    > = {};

    for (const b of bookings || []) {
      if (b.status === 'confirmed' || b.status === 'boarded') {
        const fares = (b.fares || {}) as unknown as BookingFares;
        const ticketAmount = Number(fares.ticketAmount ?? b.total_amount ?? 0);
        const fee = Number((fares.serviceFee ?? 0) + (fares.platformCommission ?? 0));
        const net = Number(fares.ownerNetAmount ?? Math.max(0, ticketAmount - fee));
        const seatsLen = Array.isArray(b.seats) ? b.seats.length : 0;

        confirmedBookings += 1;
        grossTicketRevenue += Number(b.total_amount || 0);
        ownerNetRevenue += net;
        platformFees += fee;
        if (b.boarded || b.status === 'boarded') {
          boardedPassengers += seatsLen || 1;
        }

        if (!tripStats[b.trip_id]) {
          tripStats[b.trip_id] = {
            bookedSeatsCount: 0,
            bookingsCount: 0,
            boardedCount: 0,
            grossRevenue: 0,
            ownerNetRevenue: 0
          };
        }
        tripStats[b.trip_id].bookingsCount += 1;
        tripStats[b.trip_id].bookedSeatsCount += seatsLen;
        tripStats[b.trip_id].grossRevenue += Number(b.total_amount || 0);
        tripStats[b.trip_id].ownerNetRevenue += net;
        if (b.boarded || b.status === 'boarded') {
          tripStats[b.trip_id].boardedCount += seatsLen || 1;
        }
      }
    }

    const recentBookings = (bookings || []).slice(0, 20).map((b) => ({
      id: b.id,
      bookingReference: b.booking_reference,
      tripId: b.trip_id,
      passengerName: b.passenger_name,
      passengerPhone: b.passenger_phone,
      seats: b.seats || [],
      totalAmount: Number(b.total_amount || 0),
      status: b.status,
      boarded: Boolean(b.boarded),
      createdAt: b.created_at
    }));

    return NextResponse.json(
      {
        owner: ownerRow
          ? {
              id: ownerRow.id,
              name: ownerRow.name,
              email: ownerRow.email,
              phone: ownerRow.phone,
              status: ownerRow.status
            }
          : null,
        summary: {
          totalBuses: (buses || []).length,
          activeBuses: (buses || []).filter((b) => b.status === 'active').length,
          totalTrips: (trips || []).length,
          scheduledTrips: (trips || []).filter((t) => t.status === 'scheduled').length,
          departedTrips: (trips || []).filter((t) => t.status === 'departed').length,
          totalStaff: (staff || []).filter((s) => s.status === 'active').length,
          totalContacts: (contacts || []).filter((c) => c.active).length,
          confirmedBookings,
          boardedPassengers,
          grossTicketRevenue,
          ownerNetRevenue,
          platformFees
        },
        tripStats,
        recentBookings
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load operator overview' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
