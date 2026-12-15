import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth, invalidateAuthUserCache } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { ownerRegisterSchema, formatZodError } from '@/lib/validation/schemas';
import { Json } from '@/types/database';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_invite_check', 20, 60);
    const { searchParams } = new URL(req.url);
    const inviteToken = searchParams.get('invite')?.trim() || '';

    if (!inviteToken || inviteToken.length < 16) {
      return NextResponse.json(
        { valid: false, error: 'A valid Super Admin invitation link is required.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const tokenHash = crypto.createHash('sha256').update(inviteToken).digest('hex');
    const supabase = getSupabaseAdminClient();

    const { data: invite } = await supabase
      .from('owner_invites')
      .select('id, operator_name, invited_email, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!invite || invite.status !== 'active' || new Date(invite.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { valid: false, error: 'This operator invitation link is invalid, expired, or has already been used.' },
        { status: 403, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        operatorName: invite.operator_name || '',
        invitedEmail: invite.invited_email || '',
        expiresAt: invite.expires_at
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { valid: false, error: errorObj.message || 'Unable to verify invitation' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_register', 5, 60);
    const user = await requireAuth(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parseResult = ownerRegisterSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: formatZodError(parseResult.error) }, { status: 400 });
    }

    const { inviteToken, name, phone, nic, address } = parseResult.data;
    const supabase = getSupabaseAdminClient();

    // Check existing operator registration state
    const { data: existingOwner } = await supabase
      .from('owners')
      .select('id, status')
      .eq('id', user.uid)
      .maybeSingle();

    if (existingOwner?.status === 'suspended') {
      return NextResponse.json(
        { error: 'Your bus operator account is suspended. Please contact platform support.' },
        { status: 403 }
      );
    }

    const canUpdateWithoutInvite = existingOwner?.status === 'active' || user.role === 'Admin';
    let claimedInviteId: string | null = null;

    if (!canUpdateWithoutInvite) {
      if (!inviteToken) {
        return NextResponse.json(
          {
            error:
              'Public Bus Operator registration is disabled. Please request a private onboarding link from the Super Admin.'
          },
          { status: 403 }
        );
      }

      const tokenHash = crypto.createHash('sha256').update(inviteToken).digest('hex');
      const { data: invite } = await supabase
        .from('owner_invites')
        .select('id, invited_email, status, expires_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (!invite || invite.status !== 'active' || new Date(invite.expires_at).getTime() <= Date.now()) {
        return NextResponse.json(
          { error: 'This operator invitation link is invalid, expired, or already used.' },
          { status: 403 }
        );
      }

      if (
        invite.invited_email &&
        (user.email || '').toLowerCase() !== invite.invited_email.toLowerCase()
      ) {
        return NextResponse.json(
          {
            error: `This invitation is restricted to ${invite.invited_email}. Sign in with that email to complete onboarding.`
          },
          { status: 403 }
        );
      }

      // Atomically mark single-use invite as claimed before registering operator
      const { data: claimedRow, error: claimErr } = await supabase
        .from('owner_invites')
        .update({
          status: 'claimed',
          claimed_by: user.uid,
          claimed_at: new Date().toISOString()
        })
        .eq('id', invite.id)
        .eq('status', 'active')
        .select('id')
        .maybeSingle();

      if (claimErr || !claimedRow) {
        return NextResponse.json(
          { error: 'This invitation link has already been claimed.' },
          { status: 409 }
        );
      }
      claimedInviteId = claimedRow.id;
    }

    // Preserve 'active' if already Admin-approved; otherwise require Admin approval ('pending')
    const nextOwnerStatus = canUpdateWithoutInvite ? 'active' : 'pending';

    const { error: ownerError } = await supabase
      .from('owners')
      .upsert(
        {
          id: user.uid,
          name: name.trim(),
          email: user.email || null,
          phone: phone.trim(),
          nic: nic.trim().toUpperCase(),
          address: address.trim(),
          status: nextOwnerStatus,
          registered_at: new Date().toISOString()
        },
        { onConflict: 'id' }
      );

    if (ownerError) {
      console.error('Owner register error:', ownerError);
      return NextResponse.json({ error: 'Failed to submit operator registration.' }, { status: 500 });
    }

    // NEVER promote profiles.role to 'Owner' until Admin approves (unless already active or Admin)
    const targetProfileRole =
      user.role === 'Admin'
        ? 'Admin'
        : nextOwnerStatus === 'active'
        ? 'Owner'
        : 'Passenger';

    await supabase
      .from('profiles')
      .upsert(
        {
          id: user.uid,
          name: name.trim(),
          email: user.email || null,
          phone: phone.trim(),
          role: targetProfileRole,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'id' }
      );

    invalidateAuthUserCache(user.uid);

    try {
      await supabase.from('audit_logs').insert([
        {
          action: nextOwnerStatus === 'pending' ? 'owner_application_submitted' : 'owner_profile_updated',
          resource_type: 'owner',
          resource_id: user.uid,
          actor_id: user.uid,
          metadata: {
            name: name.trim(),
            nic: nic.trim().toUpperCase(),
            status: nextOwnerStatus,
            inviteId: claimedInviteId
          } as unknown as Json,
          created_at: new Date().toISOString()
        }
      ]);
    } catch (auditErr) {
      console.warn('Non-critical: Audit log insert error:', auditErr);
    }

    return NextResponse.json({
      success: true,
      pendingApproval: nextOwnerStatus === 'pending',
      status: nextOwnerStatus,
      message:
        nextOwnerStatus === 'pending'
          ? 'Application submitted! Your Bus Operator account is pending Super Admin verification before fleet access is enabled.'
          : 'Your Bus Operator profile has been updated.'
    });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json({ error: err.message || 'Unauthorized' }, { status: err.statusCode || 500 });
  }
}
