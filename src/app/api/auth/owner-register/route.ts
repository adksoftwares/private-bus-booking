import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { requireAuth, invalidateAuthUserCache } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { ownerRegisterSchema, formatZodError } from '@/lib/validation/schemas';
import { Json } from '@/types/database';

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

    const { name, phone, nic, address } = parseResult.data;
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

    // Preserve 'active' if already Admin-approved; otherwise require Admin approval ('pending')
    const nextOwnerStatus = existingOwner?.status === 'active' || user.role === 'Admin' ? 'active' : 'pending';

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
            status: nextOwnerStatus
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
