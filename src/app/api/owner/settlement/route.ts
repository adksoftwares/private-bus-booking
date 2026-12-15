import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { HttpError, logAudit, requireOwner } from '@/lib/auth-server';
import { enforceSharedRateLimit } from '@/lib/rate-limiter';
import { encryptMerchantSecret, maskBankAccountNumber } from '@/lib/merchant-vault';
import { formatZodError, ownerSettlementSchema } from '@/lib/validation/schemas';

export async function GET(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_settlement_read', 30, 60);
    const authUser = await requireOwner(req);
    const admin = getSupabaseAdminClient();

    const { data: owner, error } = await admin
      .from('owners')
      .select(
        'id, name, status, settlement_mode, direct_settlement_status, payhere_merchant_id, payhere_merchant_secret_enc, payhere_sandbox, bank_name, bank_branch, bank_account_name, bank_account_number, settlement_verified_at'
      )
      .eq('id', authUser.uid)
      .maybeSingle();

    if (error) throw error;
    if (!owner) {
      throw new HttpError(404, 'Operator profile not found.');
    }

    return NextResponse.json(
      {
        settlement: {
          settlementMode: owner.settlement_mode,
          directSettlementStatus: owner.direct_settlement_status,
          payhereMerchantId: owner.payhere_merchant_id || '',
          hasMerchantSecret: Boolean(owner.payhere_merchant_secret_enc),
          payhereSandbox: Boolean(owner.payhere_sandbox),
          bankName: owner.bank_name || '',
          bankBranch: owner.bank_branch || '',
          bankAccountName: owner.bank_account_name || '',
          maskedAccountNumber: maskBankAccountNumber(owner.bank_account_number),
          settlementVerifiedAt: owner.settlement_verified_at
        }
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to load settlement settings' },
      { status: errorObj.statusCode || 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    await enforceSharedRateLimit(req, 'owner_settlement_write', 15, 60);
    const authUser = await requireOwner(req);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = ownerSettlementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const {
      settlementMode,
      bankName,
      bankBranch,
      bankAccountName,
      bankAccountNumber,
      payhereMerchantId,
      payhereMerchantSecret,
      payhereSandbox
    } = parsed.data;

    const admin = getSupabaseAdminClient();
    const { data: existing, error: fetchErr } = await admin
      .from('owners')
      .select(
        'id, settlement_mode, direct_settlement_status, payhere_merchant_id, payhere_merchant_secret_enc, bank_account_number'
      )
      .eq('id', authUser.uid)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) {
      throw new HttpError(404, 'Operator record not found.');
    }

    const hasNewAccountNumber = Boolean(bankAccountNumber && !bankAccountNumber.includes('•'));
    const nextAccountNumber = hasNewAccountNumber
      ? bankAccountNumber.replace(/\s+/g, '')
      : existing.bank_account_number;

    let encryptedSecret = existing.payhere_merchant_secret_enc;
    const merchantSecretChanged = Boolean(payhereMerchantSecret);
    if (merchantSecretChanged) {
      encryptedSecret = encryptMerchantSecret(payhereMerchantSecret);
    }

    const merchantIdChanged = Boolean(
      payhereMerchantId && payhereMerchantId !== (existing.payhere_merchant_id || '')
    );

    if (settlementMode === 'direct_merchant') {
      if (!payhereMerchantId || !/^[A-Za-z0-9_-]{4,40}$/.test(payhereMerchantId)) {
        return NextResponse.json(
          { error: 'Valid PayHere Client Merchant ID is required for Direct Bank Settlement.' },
          { status: 400 }
        );
      }
      if (!encryptedSecret) {
        return NextResponse.json(
          { error: 'PayHere Merchant Secret is required for Direct Bank Settlement.' },
          { status: 400 }
        );
      }
      if (!bankName || !bankAccountName || !nextAccountNumber) {
        return NextResponse.json(
          { error: 'Bank Name, Account Holder Name, and Account Number are required.' },
          { status: 400 }
        );
      }
    }

    // Require Super Admin verification whenever Direct Merchant credentials are newly configured or changed.
    let nextDirectStatus = existing.direct_settlement_status;
    if (settlementMode === 'direct_merchant') {
      if (authUser.isAdmin) {
        nextDirectStatus = 'verified';
      } else if (
        existing.direct_settlement_status !== 'verified' ||
        merchantIdChanged ||
        merchantSecretChanged
      ) {
        nextDirectStatus = 'pending_verification';
      }
    }

    const { error: updateErr } = await admin
      .from('owners')
      .update({
        settlement_mode: settlementMode,
        direct_settlement_status: nextDirectStatus,
        payhere_merchant_id: payhereMerchantId || existing.payhere_merchant_id,
        payhere_merchant_secret_enc: encryptedSecret,
        payhere_sandbox: payhereSandbox,
        bank_name: bankName || null,
        bank_branch: bankBranch || null,
        bank_account_name: bankAccountName || null,
        bank_account_number: nextAccountNumber || null,
        settlement_verified_at:
          nextDirectStatus === 'verified' ? new Date().toISOString() : null
      })
      .eq('id', authUser.uid);

    if (updateErr) throw updateErr;

    await logAudit(
      'OWNER_SETTLEMENT_UPDATED',
      'owner',
      authUser.uid,
      {
        settlementMode,
        directSettlementStatus: nextDirectStatus,
        payhereMerchantId: payhereMerchantId || existing.payhere_merchant_id,
        payhereSandbox
      },
      authUser.uid,
      authUser.role
    );

    return NextResponse.json({
      success: true,
      settlement: {
        settlementMode,
        directSettlementStatus: nextDirectStatus,
        payhereMerchantId: payhereMerchantId || existing.payhere_merchant_id || '',
        hasMerchantSecret: Boolean(encryptedSecret),
        payhereSandbox,
        bankName,
        bankBranch,
        bankAccountName,
        maskedAccountNumber: maskBankAccountNumber(nextAccountNumber)
      },
      message:
        settlementMode === 'direct_merchant' && nextDirectStatus === 'pending_verification'
          ? 'Direct Bank Settlement details saved. Awaiting Super Admin verification before live ticket routing activates.'
          : 'Settlement settings updated successfully.'
    });
  } catch (err: unknown) {
    const errorObj = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: errorObj.message || 'Failed to save settlement settings' },
      { status: errorObj.statusCode || 500 }
    );
  }
}
