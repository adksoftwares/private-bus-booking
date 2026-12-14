import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { invalidateAuthUserCache, logAudit, requireAuth } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { z } from 'zod';

const respondInviteSchema = z.object({
  inviteId: z.string().uuid('Valid inviteId is required'),
  action: z.enum(['accept', 'decline'])
});

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'staff_invites_read', 30, 60);
    const user = await requireAuth(req);
    const admin = getSupabaseAdminClient();

    const { data: invites, error } = await admin
      .from('staff_invites')
      .select('id, owner_id, name, phone, role, status, created_at')
      .eq('target_user_id', user.uid)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw error;

    const ownerIds = Array.from(new Set((invites || []).map((i) => i.owner_id)));
    const ownerNameMap = new Map<string, string>();
    if (ownerIds.length > 0) {
      const { data: owners } = await admin
        .from('owners')
        .select('id, name')
        .in('id', ownerIds);
      for (const o of owners || []) {
        ownerNameMap.set(o.id, o.name);
      }
    }

    return NextResponse.json(
      {
        invites: (invites || []).map((i) => ({
          id: i.id,
          ownerId: i.owner_id,
          operatorName: ownerNameMap.get(i.owner_id) || 'Bus Operator',
          crewName: i.name,
          phone: i.phone || '',
          role: i.role,
          status: i.status,
          createdAt: i.created_at
        }))
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load crew invitations' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'staff_invites_respond', 20, 60);
    const user = await requireAuth(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = respondInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request' }, { status: 400 });
    }

    const { inviteId, action } = parsed.data;
    const admin = getSupabaseAdminClient();

    const { data: invite, error: fetchErr } = await admin
      .from('staff_invites')
      .select('*')
      .eq('id', inviteId)
      .maybeSingle();

    if (fetchErr || !invite) {
      return NextResponse.json({ error: 'Invitation not found' }, { status: 404 });
    }
    if (invite.target_user_id !== user.uid) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    if (invite.status !== 'pending') {
      return NextResponse.json({ error: `Invitation was already ${invite.status}.` }, { status: 409 });
    }

    const now = new Date().toISOString();

    if (action === 'decline') {
      await admin
        .from('staff_invites')
        .update({ status: 'declined', responded_at: now })
        .eq('id', inviteId);

      await logAudit('STAFF_INVITE_DECLINED', 'staff_invite', inviteId, { ownerId: invite.owner_id }, user.uid, user.role);
      return NextResponse.json({ success: true, status: 'declined' });
    }

    // Explicit acceptance
    if (user.role === 'Owner' || user.role === 'Admin') {
      return NextResponse.json(
        { error: 'Operator and Admin accounts cannot accept crew invitations.' },
        { status: 409 }
      );
    }

    const { data: existingStaff } = await admin
      .from('staff')
      .select('id, owner_id, status')
      .eq('id', user.uid)
      .maybeSingle();

    if (existingStaff && existingStaff.owner_id !== invite.owner_id && existingStaff.status === 'active') {
      return NextResponse.json(
        { error: 'Your account is already active crew under another operator.' },
        { status: 409 }
      );
    }

    const { error: staffErr } = await admin.from('staff').upsert(
      {
        id: user.uid,
        owner_id: invite.owner_id,
        name: invite.name,
        phone: invite.phone,
        role: invite.role,
        status: 'active'
      },
      { onConflict: 'id' }
    );
    if (staffErr) throw staffErr;

    // Update role only upon explicit user consent; preserve user's own personal profile name/phone
    await admin
      .from('profiles')
      .update({ role: 'Conductor', updated_at: now })
      .eq('id', user.uid);

    await admin
      .from('staff_invites')
      .update({ status: 'accepted', responded_at: now })
      .eq('id', inviteId);

    invalidateAuthUserCache(user.uid);
    await logAudit(
      'STAFF_INVITE_ACCEPTED',
      'staff',
      user.uid,
      { ownerId: invite.owner_id, role: invite.role },
      user.uid,
      'Conductor'
    );

    return NextResponse.json({
      success: true,
      status: 'accepted',
      message: `You are now active ${invite.role} crew.`
    });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to process invitation' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
