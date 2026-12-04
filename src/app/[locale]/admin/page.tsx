'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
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
  Clock
} from 'lucide-react';

interface AdminSummary {
  totalGmv: number;
  totalPlatformRevenue: number;
  totalServiceFees: number;
  totalCommission: number;
  ownerNetTotal: number;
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
  busCount: number;
  tripCount: number;
  netRevenue: number;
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

export default function AdminDashboardPage() {
  const { user, isAdmin, loading: authLoading, authFetch } = useAuth();
  const router = useRouter();

  const [tab, setTab] = useState<'owners' | 'refunds'>('owners');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [owners, setOwners] = useState<AdminOwner[]>([]);
  const [refunds, setRefunds] = useState<AdminRefund[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/overview');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load platform overview');
      }
      setSummary(data.summary || null);
      setOwners(data.owners || []);
      setRefunds(data.refunds || []);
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
                <span>Commission & Fees</span>
                <Banknote className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 tabular-nums">
                Rs. {summary.totalPlatformRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Owner Net: Rs. {summary.ownerNetTotal.toLocaleString('en-LK')}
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
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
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
                      <th className="px-5 py-3.5">Net Earnings</th>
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
                        <td className="px-5 py-4 font-black text-[#0f1b2d] tabular-nums">
                          Rs. {owner.netRevenue.toLocaleString('en-LK')}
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
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
