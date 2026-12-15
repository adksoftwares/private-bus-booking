'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import {
  Shield,
  TrendingUp,
  Building2,
  Bus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Ban,
  Banknote,
  Clock,
  Link2,
  Copy,
  Trash2
} from 'lucide-react';

interface AdminSummary {
  totalGmv: number;
  totalPlatformRevenue: number;
  totalServiceFees: number;
  totalCommission: number;
  ownerNetTotal: number;
  directSettledGmv: number;
  directCommissionReceivable: number;
  agencySettledGmv: number;
  agencyCommissionRetained: number;
  confirmedBookingsCount: number;
  totalOwners: number;
  pendingOwnersCount: number;
  activeBusesCount: number;
  scheduledTripsCount: number;
  pendingRefundsCount: number;
  pendingRefundsAmount: number;
}

interface AdminOwner {
  id: string;
  name: string;
  email: string;
  phone: string;
  nic: string;
  address: string;
  status: 'pending' | 'active' | 'suspended';
  registeredAt: string;
  settlementMode: string;
  directSettlementStatus: string;
  payhereMerchantId: string;
  payhereSandbox: boolean;
  bankName: string;
  maskedAccountNumber: string;
  busCount: number;
  tripCount: number;
  confirmedBookingsCount: number;
  grossRevenue: number;
  netRevenue: number;
  platformCommission: number;
}

interface AdminTransaction {
  id: string;
  bookingReference: string;
  operatorId: string;
  operatorName: string;
  passengerName: string;
  routeLabel: string;
  seatsCount: number;
  grossAmount: number;
  ownerNetAmount: number;
  platformCommission: number;
  settlementMode: string;
  status: string;
  createdAt: string;
}

interface AdminRefund {
  id: string;
  bookingId: string;
  bookingReference: string;
  passengerName: string;
  originalAmount: number;
  refundAmount: number;
  refundPercentage: number;
  status: string;
  reason: string;
  createdAt: string;
}

interface AdminOwnerInvite {
  id: string;
  operatorName: string;
  invitedEmail: string;
  status: 'active' | 'claimed' | 'revoked' | 'expired';
  claimedBy: string | null;
  claimedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export default function AdminDashboardPage() {
  const { user, isAdmin, loading: authLoading, authFetch } = useAuth();
  const locale = useLocale();
  const router = useRouter();

  const [tab, setTab] = useState<'owners' | 'revenue' | 'invites' | 'refunds'>('owners');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [owners, setOwners] = useState<AdminOwner[]>([]);
  const [refunds, setRefunds] = useState<AdminRefund[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<AdminTransaction[]>([]);
  const [ownerInvites, setOwnerInvites] = useState<AdminOwnerInvite[]>([]);
  const [inviteOperatorName, setInviteOperatorName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDays, setInviteDays] = useState(7);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedLink, setGeneratedLink] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [res, invRes] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/owner-invites')
      ]);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load platform overview');
      }
      setSummary(data.summary || null);
      setOwners(data.owners || []);
      setRefunds(data.refunds || []);
      setRecentTransactions(data.recentTransactions || []);

      if (invRes.ok) {
        const invData = await invRes.json();
        setOwnerInvites(invData.invites || []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load admin metrics';
      setNotice({ type: 'error', message: msg });
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !isAdmin) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }
    Promise.resolve().then(() => loadOverview());
  }, [authLoading, user, isAdmin, loadOverview]);

  const handleOwnerStatus = async (ownerId: string, status: 'active' | 'suspended' | 'pending') => {
    setBusyId(ownerId);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_owner_status',
          targetId: ownerId,
          status
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update owner status');
      setOwners((prev) => prev.map((o) => (o.id === ownerId ? { ...o, status } : o)));
      setNotice({ type: 'success', message: `Operator status updated to ${status}.` });
      void loadOverview();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update operator'
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSettlementAction = async (
    ownerId: string,
    action: 'verify_direct_settlement' | 'reject_direct_settlement'
  ) => {
    setBusyId(ownerId);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          targetId: ownerId
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update direct settlement status');
      setNotice({
        type: 'success',
        message:
          action === 'verify_direct_settlement'
            ? 'Direct Bank Settlement verified and activated for this operator.'
            : 'Direct Bank Settlement disabled; operator reverted to Platform Agency settlement.'
      });
      void loadOverview();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update direct settlement status'
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateOwnerInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    setNotice(null);
    setGeneratedLink('');
    try {
      const res = await authFetch('/api/admin/owner-invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operatorName: inviteOperatorName.trim(),
          invitedEmail: inviteEmail.trim(),
          expiresInDays: inviteDays
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create onboarding invite link');

      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const fullLink = `${origin}/${locale}${data.invitePath}`;
      setGeneratedLink(fullLink);
      setCopiedLink(false);
      setInviteOperatorName('');
      setInviteEmail('');
      setNotice({ type: 'success', message: 'Private single-use Bus Operator invite link generated.' });
      void loadOverview();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create invite link'
      });
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeOwnerInvite = async (inviteId: string) => {
    setBusyId(inviteId);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/owner-invites?id=${encodeURIComponent(inviteId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke invite link');
      setNotice({ type: 'success', message: 'Operator invite link revoked.' });
      void loadOverview();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to revoke invite link'
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteRefund = async (refundId: string) => {
    setBusyId(refundId);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_refund',
          targetId: refundId
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark refund completed');
      setRefunds((prev) => prev.map((r) => (r.id === refundId ? { ...r, status: 'completed' } : r)));
      setNotice({ type: 'success', message: `Refund ${refundId} marked as completed.` });
      void loadOverview();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update refund'
      });
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f8fa]">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center p-8">
          <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Loading Platform Governance Console...
          </p>
        </main>
        <Footer />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f8fa]">
        <Header />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-lg">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
              <Shield className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-black text-[#0f1b2d] mb-2">Platform Admin Restricted</h1>
            <p className="text-sm text-slate-500 mb-6">
              This governance console is restricted to authorized LankaBus administrators.
            </p>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="w-full py-3 rounded-xl bg-[#0f1b2d] text-white font-bold text-sm cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-slate-900">
      <Header />

      <div className="bg-[#0f1b2d] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#cf6030] mb-1">
              <Shield className="w-4 h-4" />
              Platform Super-Dashboard
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Marketplace Operations & Payouts
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Metrics</span>
          </button>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {notice && (
          <div
            className={`p-4 rounded-2xl text-sm font-semibold flex items-center gap-3 border ${
              notice.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
        )}

        {/* Executive KPI Cards */}
        {summary && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase mb-2">
                <span>Platform GMV</span>
                <TrendingUp className="w-4 h-4 text-[#cf6030]" />
              </div>
              <div className="text-2xl font-black text-[#0f1b2d] tabular-nums">
                Rs. {summary.totalGmv.toLocaleString('en-LK')}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {summary.confirmedBookingsCount} confirmed bookings
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase mb-2">
                <span>Super Admin Earnings (5%)</span>
                <Banknote className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 tabular-nums">
                Rs. {summary.totalPlatformRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                95% Bus Owner Share: Rs. {summary.ownerNetTotal.toLocaleString('en-LK')}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase mb-2">
                <span>Fleet Network</span>
                <Building2 className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-black text-[#0f1b2d] tabular-nums">
                {summary.totalOwners} Operators
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {summary.activeBusesCount} active buses &bull; {summary.scheduledTripsCount} trips
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase mb-2">
                <span>Pending Refunds</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-amber-600 tabular-nums">
                {summary.pendingRefundsCount} Queue
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Rs. {summary.pendingRefundsAmount.toLocaleString('en-LK')} awaiting payout
              </p>
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setTab('owners')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
              tab === 'owners'
                ? 'bg-[#0f1b2d] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Bus Operators ({owners.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('revenue')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
              tab === 'revenue'
                ? 'bg-[#0f1b2d] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Super Admin Earnings 5% ({recentTransactions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('invites')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'invites'
                ? 'bg-[#0f1b2d] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#cf6030]" />
            <span>Owner Invite Links ({ownerInvites.filter((i) => i.status === 'active').length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('refunds')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
              tab === 'refunds'
                ? 'bg-[#0f1b2d] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Refund Payouts ({refunds.length})
          </button>
        </div>

        {/* Operators Table */}
        {tab === 'owners' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            {owners.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">No registered operators yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Operator</th>
                      <th className="px-5 py-3.5">Contact & NIC</th>
                      <th className="px-5 py-3.5">Fleet / Trips</th>
                      <th className="px-5 py-3.5">Owner (95%) / Admin (5%)</th>
                      <th className="px-5 py-3.5">Settlement / Bank</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {owners.map((owner) => (
                      <tr key={owner.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <div className="font-black text-[#0f1b2d]">{owner.name}</div>
                          <div className="text-xs text-slate-500">{owner.address || 'Sri Lanka'}</div>
                        </td>
                        <td className="px-5 py-4 text-xs">
                          <div className="font-mono font-bold text-slate-700">{owner.phone || '—'}</div>
                          <div className="text-slate-500">{owner.email || '—'}</div>
                          {owner.nic && <div className="text-slate-400 font-mono">NIC: {owner.nic}</div>}
                        </td>
                        <td className="px-5 py-4 text-xs font-bold text-slate-700">
                          <div className="inline-flex items-center gap-1.5">
                            <Bus className="w-3.5 h-3.5 text-[#cf6030]" />
                            {owner.busCount} buses &bull; {owner.tripCount} trips
                          </div>
                        </td>
                        <td className="px-5 py-4 tabular-nums">
                          <div className="font-black text-[#0f1b2d]">
                            Rs. {owner.netRevenue.toLocaleString('en-LK')}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-700">
                            Admin 5%: Rs. {(owner.platformCommission || 0).toLocaleString('en-LK')}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Gross: Rs. {(owner.grossRevenue || 0).toLocaleString('en-LK')}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-xs">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full font-black ${
                              owner.settlementMode === 'direct_merchant' &&
                              owner.directSettlementStatus === 'verified'
                                ? 'bg-emerald-100 text-emerald-800'
                                : owner.directSettlementStatus === 'pending_verification'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {owner.settlementMode === 'direct_merchant' &&
                            owner.directSettlementStatus === 'verified'
                              ? 'Direct Bank Verified'
                              : owner.directSettlementStatus === 'pending_verification'
                              ? 'Pending Direct Verify'
                              : 'Agency Escrow'}
                          </span>
                          {owner.payhereMerchantId && (
                            <div className="font-mono text-slate-500 mt-1">
                              MID: {owner.payhereMerchantId}
                            </div>
                          )}
                          {owner.bankName && (
                            <div className="text-slate-400">
                              {owner.bankName} {owner.maskedAccountNumber}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize ${
                              owner.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : owner.status === 'suspended'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {owner.status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right space-x-2">
                          {owner.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busyId === owner.id}
                              onClick={() => void handleOwnerStatus(owner.id, 'active')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Approve
                            </button>
                          )}
                          {owner.status !== 'suspended' && (
                            <button
                              type="button"
                              disabled={busyId === owner.id}
                              onClick={() => void handleOwnerStatus(owner.id, 'suspended')}
                              className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3 h-3" />
                              Suspend
                            </button>
                          )}
                          {owner.payhereMerchantId && owner.directSettlementStatus !== 'verified' && (
                            <button
                              type="button"
                              disabled={busyId === owner.id}
                              onClick={() => void handleSettlementAction(owner.id, 'verify_direct_settlement')}
                              className="px-3 py-1.5 rounded-lg bg-[#0f1b2d] hover:bg-[#182942] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Verify Direct Bank
                            </button>
                          )}
                          {owner.settlementMode === 'direct_merchant' && owner.directSettlementStatus === 'verified' && (
                            <button
                              type="button"
                              disabled={busyId === owner.id}
                              onClick={() => void handleSettlementAction(owner.id, 'reject_direct_settlement')}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Disable Direct
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Super Admin 5% Commission Ledger */}
        {tab === 'revenue' && (
          <div className="space-y-4">
            {summary && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span className="text-[#0f1b2d]">
                    Platform Revenue Split (GMV: Rs. {summary.totalGmv.toLocaleString('en-LK')})
                  </span>
                  <span className="text-slate-600">
                    <span className="text-[#0f1b2d] font-black">
                      95% Operators: Rs. {summary.ownerNetTotal.toLocaleString('en-LK')}
                    </span>
                    {' • '}
                    <span className="text-emerald-700 font-black">
                      5% Super Admin: Rs. {summary.totalPlatformRevenue.toLocaleString('en-LK')}
                    </span>
                  </span>
                </div>
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
                  <div className="h-full bg-[#0f1b2d] w-[95%]" />
                  <div className="h-full bg-emerald-600 w-[5%]" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex justify-between">
                    <span className="font-bold text-emerald-900">Direct Bank Settled (100% sent to Owner)</span>
                    <span className="font-black text-emerald-700 tabular-nums">
                      GMV Rs. {(summary.directSettledGmv || 0).toLocaleString('en-LK')} &bull; 5% Due: Rs. {(summary.directCommissionReceivable || 0).toLocaleString('en-LK')}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
                    <span className="font-bold text-slate-700">Agency Escrow Settled (95% Payout Due)</span>
                    <span className="font-black text-[#0f1b2d] tabular-nums">
                      GMV Rs. {(summary.agencySettledGmv || 0).toLocaleString('en-LK')} &bull; 5% Fee: Rs. {(summary.agencyCommissionRetained || 0).toLocaleString('en-LK')}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              {recentTransactions.length === 0 ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  No confirmed ticket commissions recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                        <th className="px-5 py-3.5">Booking Ref</th>
                        <th className="px-5 py-3.5">Bus Operator</th>
                        <th className="px-5 py-3.5">Passenger & Route</th>
                        <th className="px-5 py-3.5">Gross (100%)</th>
                        <th className="px-5 py-3.5">Owner (95%)</th>
                        <th className="px-5 py-3.5">Super Admin (5%)</th>
                        <th className="px-5 py-3.5">Settlement</th>
                        <th className="px-5 py-3.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recentTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4 text-xs">
                            <div className="font-mono font-black text-[#0f1b2d]">{tx.bookingReference}</div>
                            <div className="text-slate-400">
                              {new Date(tx.createdAt).toLocaleDateString('en-LK')}
                            </div>
                          </td>
                          <td className="px-5 py-4 font-bold text-slate-800">{tx.operatorName}</td>
                          <td className="px-5 py-4 text-xs">
                            <div className="font-bold text-slate-700">{tx.passengerName}</div>
                            <div className="text-slate-500">
                              {tx.routeLabel} ({tx.seatsCount} seats)
                            </div>
                          </td>
                          <td className="px-5 py-4 font-bold text-slate-800 tabular-nums">
                            Rs. {tx.grossAmount.toLocaleString('en-LK')}
                          </td>
                          <td className="px-5 py-4 font-bold text-slate-600 tabular-nums">
                            Rs. {tx.ownerNetAmount.toLocaleString('en-LK')}
                          </td>
                          <td className="px-5 py-4 font-black text-emerald-700 tabular-nums">
                            Rs. {tx.platformCommission.toLocaleString('en-LK')}
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                tx.settlementMode === 'direct_merchant'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {tx.settlementMode === 'direct_merchant' ? 'Direct Bank' : 'Agency'}
                            </span>
                          </td>
                          <td className="px-5 py-4">
                            <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize bg-emerald-100 text-emerald-800">
                              {tx.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Private Owner Invite Links Tab */}
        {tab === 'invites' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateOwnerInvite}
              className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4 h-fit"
            >
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#cf6030] flex items-center justify-center">
                  <Link2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[#0f1b2d]">
                    Generate Private Owner Invite Link
                  </h2>
                  <p className="text-xs text-slate-500">
                    Public registration is closed. Only operators with this single-use link can onboard.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Operator / Company Name (Optional)
                </label>
                <input
                  type="text"
                  value={inviteOperatorName}
                  onChange={(e) => setInviteOperatorName(e.target.value)}
                  placeholder="e.g. Kandy Super Line"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Lock to Email (Optional)
                </label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="operator@company.lk"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Expires After (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={inviteDays}
                  onChange={(e) => setInviteDays(Number(e.target.value || 7))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>

              <button
                type="submit"
                disabled={creatingInvite}
                className="w-full py-3 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white font-black text-sm cursor-pointer disabled:opacity-50"
              >
                {creatingInvite ? 'Generating Private Link...' : 'Create Private Onboarding Link'}
              </button>

              {generatedLink && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="text-xs font-black text-emerald-900">
                    Share This Private Link With the Bus Owner (Shown Once):
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-emerald-200 text-xs font-mono break-all text-slate-800 select-all">
                    {generatedLink}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(generatedLink);
                      setCopiedLink(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedLink ? 'Copied!' : 'Copy Private Link'}</span>
                  </button>
                </div>
              )}
            </form>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              {ownerInvites.length === 0 ? (
                <div className="p-12 text-center text-sm text-slate-500">
                  No private operator invites generated yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">Operator / Email</th>
                        <th className="px-5 py-3.5">Status</th>
                        <th className="px-5 py-3.5">Expires</th>
                        <th className="px-5 py-3.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ownerInvites.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4 text-xs">
                            <div className="font-black text-[#0f1b2d]">
                              {inv.operatorName || 'Open Operator Invite'}
                            </div>
                            <div className="text-slate-500">{inv.invitedEmail || 'Any verified email'}</div>
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize ${
                                inv.status === 'active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : inv.status === 'claimed'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-xs text-slate-500">
                            {new Date(inv.expiresAt).toLocaleDateString('en-LK')}
                          </td>
                          <td className="px-5 py-4 text-right">
                            {inv.status === 'active' ? (
                              <button
                                type="button"
                                disabled={busyId === inv.id}
                                onClick={() => void handleRevokeOwnerInvite(inv.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Revoke</span>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Refunds Table */}
        {tab === 'refunds' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            {refunds.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">No cancellation refunds recorded.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Refund / Booking Ref</th>
                      <th className="px-5 py-3.5">Passenger</th>
                      <th className="px-5 py-3.5">Refund Amount</th>
                      <th className="px-5 py-3.5">Policy %</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Settlement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {refunds.map((ref) => {
                      const canComplete = ref.status === 'pending' || ref.status === 'pending_payout';
                      return (
                        <tr key={ref.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4 text-xs">
                            <div className="font-mono font-bold text-[#0f1b2d]">{ref.bookingReference}</div>
                            <div className="font-mono text-slate-400">{ref.id}</div>
                          </td>
                          <td className="px-5 py-4 font-semibold text-slate-800">{ref.passengerName}</td>
                          <td className="px-5 py-4 font-black text-[#0f1b2d] tabular-nums">
                            Rs. {ref.refundAmount.toLocaleString('en-LK')}
                          </td>
                          <td className="px-5 py-4 text-xs font-bold text-slate-600">
                            {ref.refundPercentage}%
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize ${
                                ref.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : canComplete
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {ref.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-5 py-4 text-right">
                            {canComplete ? (
                              <button
                                type="button"
                                disabled={busyId === ref.id}
                                onClick={() => void handleCompleteRefund(ref.id)}
                                className="px-3.5 py-1.5 rounded-lg bg-[#cf6030] hover:bg-[#ad4825] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Mark Paid Out
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-slate-400">Settled</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
