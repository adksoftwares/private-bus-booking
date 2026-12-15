import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { logAudit, requireAdmin } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { createOwnerInviteSchema, formatZodError } from '@/lib/validation/schemas';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'admin_owner_invites_read', 30, 60);
    await requireAdmin(req);

    const admin = getSupabaseAdminClient();
    const { data: invites, error } = await admin
      .from('owner_invites')
      .select('id, operator_name, invited_email, status, claimed_by, claimed_at, expires_at, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    const nowMs = Date.now();
    return NextResponse.json(
      {
        invites: (invites || []).map((inv) => {
          const isExpired = inv.status === 'active' && new Date(inv.expires_at).getTime() <= nowMs;
          return {
            id: inv.id,
            operatorName: inv.operator_name || '',
            invitedEmail: inv.invited_email || '',
            status: isExpired ? 'expired' : inv.status,
            claimedBy: inv.claimed_by,
            claimedAt: inv.claimed_at,
            expiresAt: inv.expires_at,
            createdAt: inv.created_at
          };
        })
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load operator invite links' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'admin_owner_invites_create', 20, 60);
    const adminUser = await requireAdmin(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const parsed = createOwnerInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { operatorName, invitedEmail, expiresInDays } = parsed.data;
    const rawToken = `owninv_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    const admin = getSupabaseAdminClient();
    const { data: inserted, error } = await admin
      .from('owner_invites')
      .insert({
        token_hash: tokenHash,
        operator_name: operatorName || null,
        invited_email: invitedEmail ? invitedEmail.toLowerCase() : null,
        created_by: adminUser.uid,
        status: 'active',
        expires_at: expiresAt
      })
      .select('id, operator_name, invited_email, status, expires_at, created_at')
      .single();

    if (error || !inserted) throw error || new Error('Failed to create invite link');

    await logAudit(
      'ADMIN_OWNER_INVITE_CREATED',
      'owner_invites',
      inserted.id,
      { operatorName: operatorName || null, invitedEmail: invitedEmail || null, expiresAt },
      adminUser.uid,
      adminUser.role
    );

    const invitePath = `/owner-onboarding?invite=${encodeURIComponent(rawToken)}`;

    return NextResponse.json(
      {
        success: true,
        rawToken,
        invitePath,
        invite: {
          id: inserted.id,
          operatorName: inserted.operator_name || '',
          invitedEmail: inserted.invited_email || '',
          status: inserted.status,
          expiresAt: inserted.expires_at,
          createdAt: inserted.created_at
        }
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to generate operator invite link' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'admin_owner_invites_revoke', 20, 60);
    const adminUser = await requireAdmin(req);
    const { searchParams } = new URL(req.url);
    const inviteId = searchParams.get('id')?.trim();

    if (!inviteId) {
      return NextResponse.json({ error: 'Invite id is required' }, { status: 400 });
    }

    const admin = getSupabaseAdminClient();
    const { error } = await admin
      .from('owner_invites')
      .update({ status: 'revoked' })
      .eq('id', inviteId)
      .eq('status', 'active');

    if (error) throw error;

    await logAudit('ADMIN_OWNER_INVITE_REVOKED', 'owner_invites', inviteId, {}, adminUser.uid, adminUser.role);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to revoke invite link' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
