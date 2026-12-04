import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { logAudit, requireTripOwnership } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { assignTripStaffSchema, formatZodError } from '@/lib/validation/schemas';

export async function GET(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    const { tripId } = await params;
    await requireTripOwnership(req, tripId);

    const admin = getSupabaseAdminClient();
    const { data: rows, error } = await admin
      .from('staff_trip_assignments')
      .select('id, trip_id, staff_id, assigned_role, created_at')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true });

    if (error) throw error;

    const staffIds = (rows || []).map((r) => r.staff_id);
    const staffMap = new Map<string, { name: string; phone: string | null; role: string; status: string }>();
    const emailMap = new Map<string, string | null>();

    if (staffIds.length > 0) {
      const [{ data: staffRows }, { data: profileRows }] = await Promise.all([
        admin.from('staff').select('id, name, phone, role, status').in('id', staffIds),
        admin.from('profiles').select('id, email, name, phone').in('id', staffIds)
      ]);
      for (const s of staffRows || []) {
        staffMap.set(s.id, { name: s.name, phone: s.phone, role: s.role, status: s.status });
      }
      for (const p of profileRows || []) {
        emailMap.set(p.id, p.email);
        if (!staffMap.has(p.id)) {
          staffMap.set(p.id, { name: p.name, phone: p.phone, role: 'Conductor', status: 'active' });
        }
      }
    }

    const assignments = (rows || []).map((r) => {
      const s = staffMap.get(r.staff_id);
      return {
        id: r.id,
        tripId: r.trip_id,
        staffId: r.staff_id,
        assignedRole: r.assigned_role as 'Conductor' | 'Driver',
        name: s?.name || 'Crew Member',
        phone: s?.phone || '',
        email: emailMap.get(r.staff_id) || '',
        status: s?.status || 'active',
        createdAt: r.created_at
      };
    });

    return NextResponse.json({ assignments }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load trip crew assignments' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    await enforceSharedRateLimit(req, 'assign_trip_staff', 30, 60);
    const { tripId } = await params;
    const authUser = await requireTripOwnership(req, tripId);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = assignTripStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { staffId, assignedRole } = parsed.data;
    const admin = getSupabaseAdminClient();

    const [{ data: trip }, { data: staffMember }] = await Promise.all([
      admin.from('trips').select('id, owner_id').eq('id', tripId).maybeSingle(),
      admin.from('staff').select('id, owner_id, name, phone, status').eq('id', staffId).maybeSingle()
    ]);

    if (!trip) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    if (!staffMember) {
      return NextResponse.json({ error: 'Crew member not found in your roster' }, { status: 404 });
    }
    if (!authUser.isAdmin && staffMember.owner_id !== trip.owner_id) {
      return NextResponse.json(
        { error: 'Access denied: Crew member belongs to a different operator.' },
        { status: 403 }
      );
    }
    if (staffMember.status !== 'active') {
      return NextResponse.json(
        { error: 'Inactive crew members cannot be assigned to trips.' },
        { status: 400 }
      );
    }

    const { data: saved, error: upsertErr } = await admin
      .from('staff_trip_assignments')
      .upsert(
        {
          trip_id: tripId,
          staff_id: staffId,
          assigned_role: assignedRole
        },
        { onConflict: 'trip_id,staff_id' }
      )
      .select('id, trip_id, staff_id, assigned_role, created_at')
      .single();

    if (upsertErr) throw upsertErr;

    await logAudit(
      'TRIP_STAFF_ASSIGNED',
      'trip',
      tripId,
      { staffId, assignedRole },
      authUser.uid,
      authUser.role
    );

    return NextResponse.json(
      {
        assignment: {
          id: saved.id,
          tripId: saved.trip_id,
          staffId: saved.staff_id,
          assignedRole: saved.assigned_role,
          name: staffMember.name,
          phone: staffMember.phone || '',
          createdAt: saved.created_at
        }
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to assign crew to trip' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    await enforceSharedRateLimit(req, 'unassign_trip_staff', 30, 60);
    const { tripId } = await params;
    const authUser = await requireTripOwnership(req, tripId);

    const { searchParams } = new URL(req.url);
    const staffId = searchParams.get('staffId')?.trim();

    if (!staffId) {
      return NextResponse.json({ error: 'staffId query parameter is required' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { error } = await admin
      .from('staff_trip_assignments')
      .delete()
      .eq('trip_id', tripId)
      .eq('staff_id', staffId);

    if (error) throw error;

    await logAudit(
      'TRIP_STAFF_UNASSIGNED',
      'trip',
      tripId,
      { staffId },
      authUser.uid,
      authUser.role
    );

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to unassign crew from trip' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
