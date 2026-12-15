'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Link } from '@/i18n/routing';
import OwnerShell from '@/components/owner/OwnerShell';
import {
  Banknote,
  TrendingUp,
  Percent,
  Clock,
  RefreshCw,
  AlertCircle,
  Calendar,
  Ticket,
  Landmark,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';

interface OwnerPaymentSummary {
  confirmedBookings: number;
  boardedPassengers: number;
  pendingBookings: number;
  pendingGrossAmount: number;
  cancelledBookings: number;
  disputedBookings: number;
  grossTicketRevenue: number;
  ownerNetRevenue: number;
  platformFees: number;
  directGrossRevenue: number;
  directCommissionOwed: number;
  agencyGrossRevenue: number;
  agencyOwnerPayoutDue: number;
  ownerShareRate: number;
  commissionRate: number;
}

interface OwnerSettlementConfig {
  settlementMode: 'platform_agency' | 'direct_merchant';
  directSettlementStatus: 'not_configured' | 'pending_verification' | 'verified' | 'rejected';
  payhereMerchantId: string;
  hasMerchantSecret: boolean;
  payhereSandbox: boolean;
  bankName: string;
  bankBranch: string;
  bankAccountName: string;
  maskedAccountNumber: string;
  settlementVerifiedAt: string | null;
}

interface TripBreakdownRow {
  tripId: string;
  routeLabel: string;
  departureDate: string;
  departureTime: string;
  status: string;
  bookedSeatsCount: number;
  bookingsCount: number;
  boardedCount: number;
  grossRevenue: number;
  platformCommission: number;
  ownerNetRevenue: number;
}

interface BookingPaymentRow {
  id: string;
  bookingReference: string;
  tripId: string;
  routeLabel: string;
  departureDate: string;
  passengerName: string;
  passengerPhone: string;
  seats: string[];
  totalAmount: number;
  ownerNetAmount: number;
  platformCommission: number;
  settlementMode: 'platform_agency' | 'direct_merchant';
  isLastMinuteDeal?: boolean;
  lastMinuteDiscountPct?: number;
  commissionRate?: number;
  paymentId: string | null;
  status: string;
  boarded: boolean;
  createdAt: string;
}

export default function OwnerPaymentsPage() {
  const { user, isOwner, isAdmin, loading: authLoading, authFetch } = useAuth();

  const [tab, setTab] = useState<'ledger' | 'trips' | 'settlement'>('ledger');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<OwnerPaymentSummary | null>(null);
  const [settlement, setSettlement] = useState<OwnerSettlementConfig | null>(null);
  const [tripBreakdown, setTripBreakdown] = useState<TripBreakdownRow[]>([]);
  const [recentBookings, setRecentBookings] = useState<BookingPaymentRow[]>([]);

  const [savingSettlement, setSavingSettlement] = useState(false);
  const [formMode, setFormMode] = useState<'platform_agency' | 'direct_merchant'>('platform_agency');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [payhereMerchantId, setPayhereMerchantId] = useState('');
  const [payhereMerchantSecret, setPayhereMerchantSecret] = useState('');
  const [payhereSandbox, setPayhereSandbox] = useState(false);

  const loadPayments = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [ovRes, setRes] = await Promise.all([
        authFetch('/api/owner/overview'),
        authFetch('/api/owner/settlement')
      ]);
      const ovData = await ovRes.json();
      if (!ovRes.ok) {
        throw new Error(ovData.error || 'Failed to load payment details');
      }
      setSummary(ovData.summary || null);
      setTripBreakdown(ovData.tripBreakdown || []);
      setRecentBookings(ovData.recentBookings || []);

      const setData = await setRes.json().catch(() => ({}));
      const cfg: OwnerSettlementConfig | null = setRes.ok ? setData.settlement : ovData.owner || null;
      if (cfg) {
        setSettlement(cfg);
        setFormMode(cfg.settlementMode || 'platform_agency');
        setBankName(cfg.bankName || '');
        setBankBranch(cfg.bankBranch || '');
        setBankAccountName(cfg.bankAccountName || '');
        setBankAccountNumber(cfg.maskedAccountNumber || '');
        setPayhereMerchantId(cfg.payhereMerchantId || '');
        setPayhereSandbox(Boolean(cfg.payhereSandbox));
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load earnings breakdown');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || (!isOwner && !isAdmin)) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }
    Promise.resolve().then(() => loadPayments());
  }, [authLoading, user, isOwner, isAdmin, loadPayments]);

  const handleSaveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettlement(true);
    setErrorMsg(null);
    setNoticeMsg(null);

    try {
      const res = await authFetch('/api/owner/settlement', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settlementMode: formMode,
          bankName,
          bankBranch,
          bankAccountName,
          bankAccountNumber,
          payhereMerchantId,
          payhereMerchantSecret,
          payhereSandbox
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save Direct Bank Settlement details');
      }
      setSettlement(data.settlement);
      setPayhereMerchantSecret('');
      if (data.settlement?.maskedAccountNumber) {
        setBankAccountNumber(data.settlement.maskedAccountNumber);
      }
      setNoticeMsg(data.message || 'Settlement configuration saved successfully.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save Direct Bank Settlement settings');
    } finally {
      setSavingSettlement(false);
    }
  };

  if (authLoading || loading) {
    return (
      <OwnerShell title="Payments & Earnings" subtitle="Track your 95% bus operator earnings and Direct Bank Settlement settings">
        <div className="p-16 flex flex-col items-center justify-center bg-white rounded-3xl border border-slate-200">
          <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm font-semibold text-slate-600">Loading your payment details...</p>
        </div>
      </OwnerShell>
    );
  }

  if (!user || (!isOwner && !isAdmin)) {
    return (
      <OwnerShell title="Payments & Earnings" subtitle="Operator access required">
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-4">
          <p className="text-sm text-slate-600 font-semibold">
            Sign in with an approved Bus Owner account to inspect your earnings and Direct Bank Settlement settings.
          </p>
          <Link
            href="/owner/buses"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#0f1b2d] text-white text-xs font-bold"
          >
            Go to Operator Studio
          </Link>
        </div>
      </OwnerShell>
    );
  }

  const isDirectActive =
    settlement?.settlementMode === 'direct_merchant' &&
    settlement?.directSettlementStatus === 'verified';

  return (
    <OwnerShell
      title="Payments & Earnings"
      subtitle="95% Bus Owner share vs 5% Platform Super Admin fee — with Direct Bank Settlement support"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('settlement')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0f1b2d] hover:bg-[#182942] text-white text-xs font-bold cursor-pointer shadow-2xs"
          >
            <Landmark className="w-3.5 h-3.5 text-[#cf6030]" />
            <span>Direct Bank Setup</span>
          </button>
          <button
            type="button"
            onClick={() => void loadPayments()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer shadow-2xs"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#cf6030]" />
            <span>Refresh</span>
          </button>
        </div>
      }
    >
      {errorMsg && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Active Settlement Mode Status Banner */}
      {settlement && (
        <div
          className={`mb-6 p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
            isDirectActive
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
              : settlement.directSettlementStatus === 'pending_verification'
              ? 'bg-amber-50/80 border-amber-200 text-amber-900'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDirectActive
                  ? 'bg-emerald-600 text-white'
                  : settlement.directSettlementStatus === 'pending_verification'
                  ? 'bg-amber-500 text-white'
                  : 'bg-[#0f1b2d] text-white'
              }`}
            >
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-black flex items-center gap-2">
                {isDirectActive
                  ? 'Direct Bank Settlement Active (Client Merchant)'
                  : settlement.directSettlementStatus === 'pending_verification'
                  ? 'Direct Bank Settlement Pending Super Admin Verification'
                  : 'Platform Agency Escrow Mode (95% Payout)'}
              </div>
              <p className="text-xs opacity-85 mt-0.5">
                {isDirectActive
                  ? `Ticket payments settle straight to PayHere Merchant ${settlement.payhereMerchantId} (${settlement.bankName} ${settlement.maskedAccountNumber}) without holding in the agency account.`
                  : settlement.directSettlementStatus === 'pending_verification'
                  ? `PayHere Merchant ${settlement.payhereMerchantId} submitted for verification. Bookings route via Agency until Super Admin approves.`
                  : 'Connect your own PayHere Client Merchant Account so 100% of passenger fares settle directly to your bank.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('settlement')}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-black text-[#0f1b2d] cursor-pointer"
          >
            {isDirectActive ? 'Manage Bank & Merchant' : 'Configure Direct Settlement'}
          </button>
        </div>
      )}

      {summary && (
        <div className="space-y-6 mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0f1b2d] text-white p-5 rounded-2xl shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Your Net Share (95%)</span>
                <Banknote className="w-4 h-4 text-[#cf6030]" />
              </div>
              <div className="text-2xl font-black tabular-nums text-white">
                Rs. {summary.ownerNetRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                From {summary.confirmedBookings} paid bookings ({summary.boardedPassengers} boarded)
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Settled Direct to Your Bank</span>
                <Landmark className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 tabular-nums">
                Rs. {summary.directGrossRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Agency Escrow Due (95%): Rs. {summary.agencyOwnerPayoutDue.toLocaleString('en-LK')}
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Platform Commission (5%)</span>
                <Percent className="w-4 h-4 text-[#cf6030]" />
              </div>
              <div className="text-2xl font-black text-slate-800 tabular-nums">
                Rs. {summary.platformFees.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                5% Super Admin due on direct: Rs. {summary.directCommissionOwed.toLocaleString('en-LK')}
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Gross Sales & Pending</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-[#0f1b2d] tabular-nums">
                Rs. {summary.grossTicketRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {summary.pendingBookings} awaiting (Rs. {summary.pendingGrossAmount.toLocaleString('en-LK')})
                {summary.disputedBookings > 0 ? ` • ${summary.disputedBookings} disputed` : ''}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold mb-2.5">
              <span className="text-[#0f1b2d]">Revenue Split Agreement</span>
              <span className="text-slate-600">
                <span className="text-emerald-700 font-black">95% Bus Owner</span>
                {' / '}
                <span className="text-[#cf6030] font-black">5% Super Admin</span>
              </span>
            </div>
            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
              <div className="h-full bg-emerald-600 w-[95%]" />
              <div className="h-full bg-[#cf6030] w-[5%]" />
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 mb-5">
        <button
          type="button"
          onClick={() => setTab('ledger')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer inline-flex items-center gap-2 ${
            tab === 'ledger'
              ? 'bg-[#0f1b2d] text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Ticket className="w-3.5 h-3.5" />
          <span>Booking Payments ({recentBookings.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('trips')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer inline-flex items-center gap-2 ${
            tab === 'trips'
              ? 'bg-[#0f1b2d] text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Earnings by Trip ({tripBreakdown.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('settlement')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer inline-flex items-center gap-2 ${
            tab === 'settlement'
              ? 'bg-[#0f1b2d] text-white'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          <span>Direct Bank Settlement</span>
        </button>
      </div>

      {tab === 'ledger' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          {recentBookings.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No passenger bookings recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Booking Ref</th>
                    <th className="px-5 py-3.5">Passenger</th>
                    <th className="px-5 py-3.5">Route & Seats</th>
                    <th className="px-5 py-3.5">Gross (100%)</th>
                    <th className="px-5 py-3.5">Admin Fee (5%)</th>
                    <th className="px-5 py-3.5">Your Net (95%)</th>
                    <th className="px-5 py-3.5">Settlement</th>
                    <th className="px-5 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentBookings.map((row) => {
                    const isPaid = row.status === 'confirmed' || row.status === 'boarded';
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-4 text-xs">
                          <div className="font-mono font-black text-[#0f1b2d]">{row.bookingReference}</div>
                          <div className="text-slate-400">
                            {new Date(row.createdAt).toLocaleDateString('en-LK')}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-bold text-slate-800">{row.passengerName}</div>
                          <div className="text-xs font-mono text-slate-500">{row.passengerPhone}</div>
                        </td>
                        <td className="px-5 py-4 text-xs">
                          <div className="font-bold text-slate-700">{row.routeLabel}</div>
                          <div className="text-slate-500">
                            {row.departureDate ? `${row.departureDate} • ` : ''}
                            Seats: {row.seats.join(', ')}
                          </div>
                        </td>
                        <td className="px-5 py-4 font-bold text-slate-800 tabular-nums">
                          Rs. {row.totalAmount.toLocaleString('en-LK')}
                        </td>
                        <td className="px-5 py-4 text-xs font-bold text-[#cf6030] tabular-nums">
                          {isPaid ? (
                            <div>
                              <span>Rs. {row.platformCommission.toLocaleString('en-LK')}</span>
                              {row.isLastMinuteDeal && (
                                <span className="block text-[10px] font-black text-amber-700">
                                  2% Last-Minute
                                </span>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-5 py-4 font-black text-emerald-700 tabular-nums">
                          {isPaid ? `Rs. ${row.ownerNetAmount.toLocaleString('en-LK')}` : '—'}
                        </td>
                        <td className="px-5 py-4">
                          {isPaid ? (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                row.settlementMode === 'direct_merchant'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {row.settlementMode === 'direct_merchant'
                                ? 'Direct Bank'
                                : row.isLastMinuteDeal
                                  ? 'Agency 98%'
                                  : 'Agency 95%'}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize ${
                              isPaid
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : row.status === 'disputed'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {row.status.replace('_', ' ')}
                          </span>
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

      {tab === 'trips' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          {tripBreakdown.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No confirmed ticket earnings on scheduled trips yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-black uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Route & Schedule</th>
                    <th className="px-5 py-3.5">Paid Bookings</th>
                    <th className="px-5 py-3.5">Gross (100%)</th>
                    <th className="px-5 py-3.5">Admin Fee (5%)</th>
                    <th className="px-5 py-3.5">Your Net (95%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tripBreakdown.map((t) => (
                    <tr key={t.tripId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="font-black text-[#0f1b2d]">{t.routeLabel}</div>
                        <div className="text-xs text-slate-500">
                          {t.departureDate} {t.departureTime ? `at ${t.departureTime}` : ''}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs font-bold text-slate-700">
                        {t.bookingsCount} bookings ({t.bookedSeatsCount} seats)
                      </td>
                      <td className="px-5 py-4 font-bold text-slate-800 tabular-nums">
                        Rs. {t.grossRevenue.toLocaleString('en-LK')}
                      </td>
                      <td className="px-5 py-4 text-xs font-bold text-[#cf6030] tabular-nums">
                        Rs. {t.platformCommission.toLocaleString('en-LK')}
                      </td>
                      <td className="px-5 py-4 font-black text-emerald-700 tabular-nums">
                        Rs. {t.ownerNetRevenue.toLocaleString('en-LK')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'settlement' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettlement}
            className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6"
          >
            <div>
              <h2 className="text-lg font-black text-[#0f1b2d]">
                Direct Bank Settlement & Client Merchant Account
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Connect your Sri Lankan bank details and PayHere Merchant credentials so ticket payments go straight to your bank account instead of holding in the agency account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormMode('direct_merchant')}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                  formMode === 'direct_merchant'
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-black text-sm text-[#0f1b2d] flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-emerald-600" />
                  <span>Direct to My Bank (PayHere Merchant)</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  100% of passenger fare settles straight into your own PayHere Client Merchant Account; 5% Super Admin fee reconciled periodically.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormMode('platform_agency')}
                className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
                  formMode === 'platform_agency'
                    ? 'border-[#cf6030] bg-orange-50/70 ring-2 ring-[#cf6030]/20'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="font-black text-sm text-[#0f1b2d] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#cf6030]" />
                  <span>Platform Agency Settlement (95%)</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Uses the LankaBus gateway; platform deducts 5% automatically and settles your 95% net earnings to your bank.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. Commercial Bank of Ceylon"
                  required={formMode === 'direct_merchant'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  Branch Name
                </label>
                <input
                  type="text"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  placeholder="e.g. Pettah / Batticaloa"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  placeholder="Exact name on bank passbook"
                  required={formMode === 'direct_merchant'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  Bank Account Number
                </label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="e.g. 8001234567"
                  required={formMode === 'direct_merchant'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:border-[#cf6030]"
                />
              </div>
            </div>

            {formMode === 'direct_merchant' && (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex items-center gap-2 text-xs font-black uppercase text-[#0f1b2d]">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Client PayHere Merchant Credentials (AES-256 Encrypted)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                      PayHere Merchant ID
                    </label>
                    <input
                      type="text"
                      value={payhereMerchantId}
                      onChange={(e) => setPayhereMerchantId(e.target.value)}
                      placeholder="e.g. 122XXXX"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono outline-none focus:border-[#cf6030]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                      PayHere Merchant Secret
                    </label>
                    <input
                      type="password"
                      value={payhereMerchantSecret}
                      onChange={(e) => setPayhereMerchantSecret(e.target.value)}
                      placeholder={
                        settlement?.hasMerchantSecret
                          ? 'Saved securely (leave blank to keep existing)'
                          : 'Paste PayHere domain secret'
                      }
                      required={!settlement?.hasMerchantSecret}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono outline-none focus:border-[#cf6030]"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payhereSandbox}
                    onChange={(e) => setPayhereSandbox(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Use PayHere Sandbox mode for this Merchant ID</span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={savingSettlement}
              className="px-6 py-3 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white font-black text-sm cursor-pointer disabled:opacity-50"
            >
              {savingSettlement ? 'Saving Encrypted Details...' : 'Save Settlement Configuration'}
            </button>
          </form>

          <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4 h-fit">
            <h3 className="text-sm font-black text-[#0f1b2d]">How Direct Bank Settlement Works</h3>
            <ol className="text-xs text-slate-600 space-y-3 list-decimal list-inside leading-relaxed">
              <li>
                Register a <strong>PayHere Merchant Account</strong> linked directly to your Sri Lankan business bank account and allow this domain inside PayHere Domain Settings.
              </li>
              <li>
                Enter your <strong>Merchant ID</strong>, <strong>Merchant Secret</strong>, and bank details on the left. Your secret is encrypted at rest using AES-256-GCM and never exposed to browsers.
              </li>
              <li>
                Super Admin verifies your Merchant ID once. After approval, every passenger checkout routes directly to <strong>your PayHere account</strong> so ticket funds settle straight into your bank without waiting on agency payouts.
              </li>
              <li>
                The <strong>5% Super Admin commission</strong> continues to be tracked transparently in both dashboards.
              </li>
            </ol>
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
