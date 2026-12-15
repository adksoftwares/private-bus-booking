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
  Ticket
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
  ownerShareRate: number;
  commissionRate: number;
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
  paymentId: string | null;
  status: string;
  boarded: boolean;
  createdAt: string;
}

export default function OwnerPaymentsPage() {
  const { user, isOwner, isAdmin, loading: authLoading, authFetch } = useAuth();

  const [tab, setTab] = useState<'ledger' | 'trips'>('ledger');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<OwnerPaymentSummary | null>(null);
  const [tripBreakdown, setTripBreakdown] = useState<TripBreakdownRow[]>([]);
  const [recentBookings, setRecentBookings] = useState<BookingPaymentRow[]>([]);

  const loadPayments = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/owner/overview');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load payment details');
      }
      setSummary(data.summary || null);
      setTripBreakdown(data.tripBreakdown || []);
      setRecentBookings(data.recentBookings || []);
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

  if (authLoading || loading) {
    return (
      <OwnerShell title="Payments & Earnings" subtitle="Track your 95% bus operator earnings and booking settlement ledger">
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
            Sign in with an approved Bus Owner account to inspect your earnings and payouts.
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

  return (
    <OwnerShell
      title="Payments & Earnings"
      subtitle="95% Bus Owner share vs 5% Platform Super Admin fee across confirmed & boarded tickets"
      actions={
        <button
          type="button"
          onClick={() => void loadPayments()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer shadow-2xs"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#cf6030]" />
          <span>Refresh Earnings</span>
        </button>
      }
    >
      {errorMsg && (
        <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {summary && (
        <div className="space-y-6 mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0f1b2d] text-white p-5 rounded-2xl shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Your Net Earnings (95%)</span>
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
                <span>Gross Ticket Sales (100%)</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-[#0f1b2d] tabular-nums">
                Rs. {summary.grossTicketRevenue.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Total paid passenger fares</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Platform Commission (5%)</span>
                <Percent className="w-4 h-4 text-[#cf6030]" />
              </div>
              <div className="text-2xl font-black text-slate-800 tabular-nums">
                Rs. {summary.platformFees.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Super Admin platform fee (5%)</p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                <span>Awaiting Payment</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-black text-amber-600 tabular-nums">
                Rs. {summary.pendingGrossAmount.toLocaleString('en-LK')}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {summary.pendingBookings} pending &bull; {summary.cancelledBookings} cancelled
                {summary.disputedBookings > 0 ? ` • ${summary.disputedBookings} disputed` : ''}
              </p>
            </div>
          </div>

          {/* 95/5 Revenue Split Indicator */}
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
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 mb-5">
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
                          {isPaid ? `Rs. ${row.platformCommission.toLocaleString('en-LK')}` : '—'}
                        </td>
                        <td className="px-5 py-4 font-black text-emerald-700 tabular-nums">
                          {isPaid ? `Rs. ${row.ownerNetAmount.toLocaleString('en-LK')}` : '—'}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-xs font-black capitalize ${
                              row.status === 'confirmed' || row.status === 'boarded'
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
    </OwnerShell>
  );
}
