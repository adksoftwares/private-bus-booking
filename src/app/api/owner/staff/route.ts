import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { HttpError, logAudit, requireOwner } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { createStaffSchema, formatZodError, updateStaffSchema } from '@/lib/validation/schemas';
import { Database } from '@/types/database';

export async function GET(req: Request) {
  try {
    const authUser = await requireOwner(req);
    const { searchParams } = new URL(req.url);
    const requestedOwnerId = searchParams.get('ownerId');
    const targetOwnerId = authUser.isAdmin && requestedOwnerId ? requestedOwnerId : authUser.uid;

    const admin = getSupabaseAdminClient();
    let query = admin
      .from('staff')
      .select('id, owner_id, name, phone, role, status, created_at')
      .order('created_at', { ascending: false });

    if (!authUser.isAdmin || requestedOwnerId) {
      query = query.eq('owner_id', targetOwnerId);
    }

    const { data: staffRows, error } = await query;
    if (error) throw error;

    const staffIds = (staffRows || []).map((s) => s.id);
    const emailMap = new Map<string, string | null>();
    const assignmentCountMap = new Map<string, number>();

    if (staffIds.length > 0) {
      const [{ data: profiles }, { data: assignments }] = await Promise.all([
        admin.from('profiles').select('id, email').in('id', staffIds),
        admin.from('staff_trip_assignments').select('staff_id').in('staff_id', staffIds)
      ]);

      for (const p of profiles || []) {
        emailMap.set(p.id, p.email);
      }
      for (const a of assignments || []) {
        assignmentCountMap.set(a.staff_id, (assignmentCountMap.get(a.staff_id) || 0) + 1);
      }
    }

    const staff = (staffRows || []).map((row) => ({
      id: row.id,
      ownerId: row.owner_id,
      name: row.name,
      email: emailMap.get(row.id) || '',
      phone: row.phone || '',
      role: row.role as 'Conductor' | 'Driver',
      status: row.status as 'active' | 'inactive',
      assignedTripsCount: assignmentCountMap.get(row.id) || 0,
      createdAt: row.created_at
    }));

    return NextResponse.json({ staff }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load staff roster' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_staff_create', 20, 60);
    const authUser = await requireOwner(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = createStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { name, email, phone, role, password, ownerId } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const targetOwnerId = authUser.isAdmin && ownerId ? ownerId : authUser.uid;

    const admin = getSupabaseAdminClient();

    // Ensure owner record exists (staff.owner_id references owners.id)
    const { data: ownerRow } = await admin
      .from('owners')
      .select('id, status')
      .eq('id', targetOwnerId)
      .maybeSingle();

    if (!ownerRow) {
      if (authUser.isAdmin) {
        await admin.from('owners').upsert({
          id: targetOwnerId,
          name: authUser.name || 'Platform Operator',
          email: authUser.email,
          status: 'active'
        }, { onConflict: 'id' });
      } else {
        throw new HttpError(400, 'Complete your Bus Operator registration before adding crew accounts.');
      }
    }

    // Check if an account already exists with this email in profiles
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id, role, name, phone, email')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    let staffUserId = existingProfile?.id || '';
    let linkedExisting = false;

    if (existingProfile) {
      if (existingProfile.role === 'Owner' || existingProfile.role === 'Admin') {
        return NextResponse.json(
          { error: 'This email belongs to an Owner or Admin account and cannot be added as crew.' },
          { status: 409 }
        );
      }

      const { data: existingStaff } = await admin
        .from('staff')
        .select('id, owner_id')
        .eq('id', existingProfile.id)
        .maybeSingle();

      if (existingStaff && existingStaff.owner_id !== targetOwnerId) {
        return NextResponse.json(
          { error: 'This staff account is already linked to another bus operator.' },
          { status: 409 }
        );
      }

      staffUserId = existingProfile.id;
      linkedExisting = true;

      const { error: profileUpErr } = await admin
        .from('profiles')
        .update({
          role: 'Conductor',
          name: existingProfile.name || name,
          phone: phone || existingProfile.phone,
          updated_at: new Date().toISOString()
        })
        .eq('id', staffUserId);

      if (profileUpErr) throw profileUpErr;
    } else {
      if (!password || password.length < 8) {
        return NextResponse.json(
          { error: 'Password (at least 8 characters) is required when creating a new crew login.' },
          { status: 400 }
        );
      }

      const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: {
          name,
          phone,
          role: 'Conductor',
          staffRole: role
        }
      });

      if (createErr || !createdAuth?.user) {
        return NextResponse.json(
          { error: createErr?.message || 'Unable to create crew login account.' },
          { status: 400 }
        );
      }

      staffUserId = createdAuth.user.id;

      const { error: profileInsertErr } = await admin.from('profiles').upsert({
        id: staffUserId,
        name,
        email: normalizedEmail,
        phone,
        role: 'Conductor',
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

      if (profileInsertErr) throw profileInsertErr;
    }

    const { data: insertedStaff, error: staffErr } = await admin
      .from('staff')
      .upsert({
        id: staffUserId,
        owner_id: targetOwnerId,
        name,
        phone,
        role,
        status: 'active'
      }, { onConflict: 'id' })
      .select('id, owner_id, name, phone, role, status, created_at')
      .single();

    if (staffErr) throw staffErr;

    await logAudit(
      linkedExisting ? 'STAFF_LINKED' : 'STAFF_CREATED',
      'staff',
      staffUserId,
      { ownerId: targetOwnerId, role, email: normalizedEmail },
      authUser.uid,
      authUser.role
    );

    return NextResponse.json(
      {
        staff: {
          id: insertedStaff.id,
          ownerId: insertedStaff.owner_id,
          name: insertedStaff.name,
          email: normalizedEmail,
          phone: insertedStaff.phone || '',
          role: insertedStaff.role,
          status: insertedStaff.status,
          assignedTripsCount: 0,
          createdAt: insertedStaff.created_at
        },
        linkedExisting
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to add crew account' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_staff_update', 30, 60);
    const authUser = await requireOwner(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = updateStaffSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { id, name, phone, role, status } = parsed.data;
    const admin = getSupabaseAdminClient();

    const { data: existing, error: fetchErr } = await admin
      .from('staff')
      .select('id, owner_id')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }

    if (!authUser.isAdmin && existing.owner_id !== authUser.uid) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const staffUpdate: Database['public']['Tables']['staff']['Update'] = {};
    if (name !== undefined) staffUpdate.name = name;
    if (phone !== undefined) staffUpdate.phone = phone;
    if (role !== undefined) staffUpdate.role = role;
    if (status !== undefined) staffUpdate.status = status;

    if (Object.keys(staffUpdate).length > 0) {
      const { error: updateErr } = await admin
        .from('staff')
        .update(staffUpdate)
        .eq('id', id);
      if (updateErr) throw updateErr;
    }

    if (name !== undefined || phone !== undefined) {
      const profileUpdate: Database['public']['Tables']['profiles']['Update'] = {
        updated_at: new Date().toISOString()
      };
      if (name !== undefined) profileUpdate.name = name;
      if (phone !== undefined) profileUpdate.phone = phone;
      await admin.from('profiles').update(profileUpdate).eq('id', id);
    }

    await logAudit(
      'STAFF_UPDATED',
      'staff',
      id,
      staffUpdate as Record<string, unknown>,
      authUser.uid,
      authUser.role
    );

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to update staff account' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_staff_delete', 20, 60);
    const authUser = await requireOwner(req);
    const { searchParams } = new URL(req.url);
    const staffId = searchParams.get('id')?.trim();

    if (!staffId) {
      return NextResponse.json({ error: 'Staff id query parameter is required' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { data: existing } = await admin
      .from('staff')
      .select('id, owner_id')
      .eq('id', staffId)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }

    if (!authUser.isAdmin && existing.owner_id !== authUser.uid) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Remove trip assignments and staff record
    await admin.from('staff_trip_assignments').delete().eq('staff_id', staffId);
    const { error: delErr } = await admin.from('staff').delete().eq('id', staffId);
    if (delErr) throw delErr;

    // Downgrade profile role back to Passenger if currently Conductor
    const { data: profileRow } = await admin
      .from('profiles')
      .select('role')
      .eq('id', staffId)
      .maybeSingle();

    if (profileRow?.role === 'Conductor') {
      await admin
        .from('profiles')
        .update({ role: 'Passenger', updated_at: new Date().toISOString() })
        .eq('id', staffId);
    }

    await logAudit('STAFF_REMOVED', 'staff', staffId, { ownerId: existing.owner_id }, authUser.uid, authUser.role);

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to remove staff member' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
