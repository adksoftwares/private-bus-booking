'use client';

import { useEffect, useState } from 'react';
import { Link, useRouter } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import { ArrowRight, Bus, Calendar, Clock, Sparkles } from 'lucide-react';
import { formatDisplayDate } from '@/lib/date-utils';
import { Trip } from '@/types/trip';

interface NextDateOption {
  date: string;
  tripCount: number;
  minFare: number;
}

interface UpcomingTripItem extends Trip {
  seatsRemaining: number;
}

interface NoTripsSuggestionsProps {
  from: string;
  to: string;
  date: string;
  mode: 'empty' | 'browse';
  onNextDay?: () => void;
}

export default function NoTripsSuggestions({
  from,
  to,
  date,
  mode,
  onNextDay
}: NoTripsSuggestionsProps) {
  const tSearch = useTranslations('search');
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [nextDates, setNextDates] = useState<NextDateOption[]>([]);
  const [upcomingTrips, setUpcomingTrips] = useState<UpcomingTripItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ limit: '8' });
        if (from.trim()) qs.set('from', from.trim());
        if (to.trim()) qs.set('to', to.trim());
        if (date.trim() && mode === 'empty') qs.set('excludeDate', date.trim());

        const res = await fetch(`/api/trips/upcoming?${qs.toString()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setNextDates(data.nextAvailableDates || []);
          setUpcomingTrips(data.upcomingTrips || []);
        }
      } catch {
        // silent fallback
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [from, to, date, mode]);

  const jumpToDate = (targetDate: string) => {
    const qs = new URLSearchParams();
    if (from.trim()) qs.set('from', from.trim());
    if (to.trim()) qs.set('to', to.trim());
    qs.set('date', targetDate);
    router.push(`/search?${qs.toString()}`);
  };

  return (
    <div className="space-y-6 my-4">
      {/* Status Banner */}
      {mode === 'empty' && (
        <div className="bg-white p-8 sm:p-10 rounded-3xl border border-slate-200 shadow-xs text-center">
          <div className="w-12 h-12 bg-orange-50 text-[#cf6030] rounded-2xl flex items-center justify-center mx-auto mb-3">
            <Bus className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-black text-[#0f1b2d] mb-2">{tSearch('noBusesFound')}</h2>
          <p className="text-sm text-slate-500 max-w-lg mx-auto mb-5">
            No scheduled coaches found between{' '}
            <strong className="text-slate-800">{from}</strong> and{' '}
            <strong className="text-slate-800">{to}</strong> on {date}.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {onNextDay && (
              <button
                type="button"
                onClick={onNextDay}
                className="px-5 py-2.5 bg-[#cf6030] hover:bg-[#ad4825] text-white text-xs font-black rounded-xl transition cursor-pointer"
              >
                Check Next Day &rarr;
              </button>
            )}
            <Link
              href="/"
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition"
            >
              {tSearch('modifySearch')}
            </Link>
          </div>
        </div>
      )}

      {/* Next Available Dates Pills */}
      {!loading && nextDates.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#cf6030] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{tSearch('nextAvailableTitle')}</span>
          </div>
          <p className="text-sm text-slate-600 mb-4">{tSearch('nextAvailableDesc')}</p>

          <div className="flex flex-wrap gap-3">
            {nextDates.map((d) => (
              <button
                key={d.date}
                type="button"
                onClick={() => jumpToDate(d.date)}
                className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-slate-200 hover:border-[#cf6030] bg-slate-50/70 hover:bg-orange-50/50 transition-all text-left cursor-pointer group"
              >
                <Calendar className="w-4 h-4 text-[#cf6030]" />
                <div>
                  <div className="text-sm font-black text-[#0f1b2d] group-hover:text-[#cf6030]">
                    {formatDisplayDate(d.date)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500">
                    {d.tripCount} {d.tripCount === 1 ? 'bus' : tSearch('busesCount')} &bull; From Rs. {d.minFare.toLocaleString('en-LK')}
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#cf6030]" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming Departures Feed (especially useful in browse mode) */}
      {!loading && upcomingTrips.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-lg font-black text-[#0f1b2d] flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#cf6030]" />
            <span>
              {from || to
                ? `Upcoming Schedules (${from || 'Any'} -> ${to || 'Any'})`
                : 'All Live Upcoming Departures'}
            </span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingTrips.map((trip) => (
              <div
                key={trip.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4 hover:border-[#cf6030]/50 transition-all"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                    <span className="text-[#0f1b2d] bg-slate-100 px-2 py-0.5 rounded">
                      {formatDisplayDate(trip.departureDate)}
                    </span>
                    <span className="text-[#cf6030]">{trip.departureTime}</span>
                    <span>&bull;</span>
                    <span>{trip.busSnapshot?.type}</span>
                  </div>
                  <div className="text-base font-black text-[#0f1b2d] truncate">
                    {trip.routeSnapshot?.startCity} &rarr; {trip.routeSnapshot?.endCity}
                  </div>
                  <div className="text-xs text-slate-500">
                    {trip.operatorName || trip.busSnapshot?.name} &bull;{' '}
                    <span className="font-bold text-emerald-700">{trip.seatsRemaining} seats left</span>
                  </div>
                </div>

                <div className="text-right shrink-0 space-y-2">
                  <div className="text-lg font-black text-[#0f1b2d] tabular-nums">
                    Rs. {Number(trip.farePerSeat || trip.baseFare || 0).toLocaleString('en-LK')}
                  </div>
                  <Link
                    href={`/book/${trip.id}`}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#0f1b2d] hover:bg-[#cf6030] text-white text-xs font-black transition-colors"
                  >
                    <span>{tSearch('viewSeats')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
