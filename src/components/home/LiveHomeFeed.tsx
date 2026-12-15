'use client';

import { useEffect, useState } from 'react';
import { Link } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  Bus,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import { formatDisplayDate } from '@/lib/date-utils';
import { evaluateLastMinuteDeal } from '@/lib/last-minute';
import { Trip } from '@/types/trip';

interface UpcomingTripItem extends Trip {
  seatsRemaining: number;
}

interface PopularRouteItem {
  startCity: string;
  endCity: string;
  minFare: number;
  tripCount: number;
  nextDepartureDate: string;
  nextDepartureTime: string;
  busTypes: string[];
}

export default function LiveHomeFeed() {
  const tHero = useTranslations('hero');
  const tSearch = useTranslations('search');

  const [loading, setLoading] = useState(true);
  const [upcomingTrips, setUpcomingTrips] = useState<UpcomingTripItem[]>([]);
  const [lastMinuteDeals, setLastMinuteDeals] = useState<UpcomingTripItem[]>([]);
  const [popularRoutes, setPopularRoutes] = useState<PopularRouteItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/trips/upcoming?limit=6');
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setUpcomingTrips(data.upcomingTrips || []);
          setLastMinuteDeals(data.lastMinuteDeals || []);
          setPopularRoutes(data.popularRoutes || []);
        }
      } catch {
        // non-blocking fallback UI
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-16">
      {/* Last-Minute Seat Filling Showcase (2-3 hrs before departure) */}
      {!loading && lastMinuteDeals.length > 0 && (
        <section className="rounded-3xl bg-gradient-to-br from-[#0f1b2d] via-slate-900 to-[#1e1210] p-6 sm:p-8 text-white shadow-xl border border-orange-500/20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-extrabold uppercase tracking-wider mb-2">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Last-Minute Seat Filling (2–3 hrs Left)
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Flash Unsold Seats Departing Soon
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Unsold seats released automatically before departure with instant discounts and reduced 4% platform commission.
              </p>
            </div>
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 hover:text-amber-200 transition-colors shrink-0"
            >
              <span>Browse All Departures</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {lastMinuteDeals.map((deal) => {
              const lm = deal.lastMinute || evaluateLastMinuteDeal({ ...deal, seatsRemaining: deal.seatsRemaining });
              return (
                <div
                  key={`lm-${deal.id}`}
                  className="bg-white/5 hover:bg-white/10 border border-white/15 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950">
                        <Clock className="w-3 h-3" />
                        {lm.countdownLabel || 'Departing Soon'}
                      </span>
                      {lm.discountPct > 0 ? (
                        <span className="text-[11px] font-black px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                          -{lm.discountPct}% OFF
                        </span>
                      ) : (
                        <span className="text-[11px] font-black px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30">
                          4% Low Fee Deal
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="text-xs font-bold text-orange-300 truncate">
                        {deal.operatorName || deal.busSnapshot?.name || 'Verified Coach'} &bull; {deal.busSnapshot?.regNumber}
                      </p>
                      <div className="flex items-center gap-2 text-base font-black text-white mt-1">
                        <span className="truncate">{deal.routeSnapshot?.startCity}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#cf6030] shrink-0" />
                        <span className="truncate">{deal.routeSnapshot?.endCity}</span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1 font-mono">
                        Departs {deal.departureTime} &bull; {deal.seatsRemaining} unsold seats left
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                    <div>
                      {lm.savingsPerSeat > 0 && (
                        <span className="text-xs text-slate-400 line-through block tabular-nums">
                          Rs. {lm.originalFarePerSeat.toLocaleString('en-LK')}
                        </span>
                      )}
                      <span className="text-xl font-black text-amber-300 tabular-nums">
                        Rs. {lm.effectiveFarePerSeat.toLocaleString('en-LK')}
                      </span>
                    </div>
                    <Link
                      href={`/book/${deal.id}`}
                      className="px-4 py-2.5 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white text-xs font-black transition-colors inline-flex items-center gap-1.5"
                    >
                      <span>Grab Seat</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Upcoming Departures Board */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold uppercase tracking-wider mb-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Schedule Board
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#0f1b2d] tracking-tight">
              {tHero('upcomingDepartures')}
            </h2>
            <p className="text-sm text-slate-600 mt-1">{tHero('upcomingDesc')}</p>
          </div>

          <Link
            href="/search"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#cf6030] hover:text-[#ad4825] transition-colors shrink-0"
          >
            <span>{tSearch('exploreBuses')}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-56 rounded-2xl bg-white border border-slate-200 p-5 animate-pulse flex flex-col justify-between"
              >
                <div className="h-4 w-1/2 bg-slate-200 rounded" />
                <div className="h-8 w-3/4 bg-slate-100 rounded" />
                <div className="h-10 w-full bg-slate-200 rounded-xl" />
              </div>
            ))}
          </div>
        ) : upcomingTrips.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <Bus className="w-6 h-6" />
            </div>
            <p className="text-base font-bold text-[#0f1b2d]">{tSearch('noBusesFound')}</p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{tHero('noUpcomingNotice')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {upcomingTrips.map((trip) => {
              const seatsLeft = trip.seatsRemaining;
              const lowSeats = seatsLeft <= 8;
              const lm = trip.lastMinute || evaluateLastMinuteDeal({ ...trip, seatsRemaining: seatsLeft });
              const fare = lm.effectiveFarePerSeat;

              return (
                <div
                  key={trip.id}
                  className="bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-lg hover:border-[#cf6030]/40 transition-all flex flex-col justify-between overflow-hidden group"
                >
                  <div className="p-5 space-y-4">
                    {/* Header: Date & Bus Type */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f1b2d] bg-slate-100 px-2.5 py-1 rounded-lg">
                        <Calendar className="w-3.5 h-3.5 text-[#cf6030]" />
                        {formatDisplayDate(trip.departureDate)}
                      </span>
                      <span className="text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-1 rounded-lg bg-orange-50 text-[#ad4825] border border-orange-200/60">
                        {trip.busSnapshot?.type || 'Express'}
                      </span>
                    </div>

                    {/* Operator & Coach */}
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 mb-0.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{trip.operatorName || trip.busSnapshot?.name || 'Verified Coach'}</span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono">
                        {trip.busSnapshot?.regNumber || ''}
                      </p>
                    </div>

                    {/* Departure -> Arrival Timeline */}
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="min-w-0">
                        <p className="text-lg font-black text-[#0f1b2d] tabular-nums leading-tight">
                          {trip.departureTime}
                        </p>
                        <p className="text-xs font-bold text-slate-600 truncate mt-0.5">
                          {trip.routeSnapshot?.startCity}
                        </p>
                      </div>

                      <div className="flex-1 flex flex-col items-center px-1">
                        {trip.duration && (
                          <span className="text-[10px] font-bold text-slate-400 flex items-center gap-0.5 mb-1">
                            <Clock className="w-2.5 h-2.5" />
                            {trip.duration}
                          </span>
                        )}
                        <div className="w-full h-[2px] bg-slate-200 relative flex items-center justify-between">
                          <span className="w-2 h-2 rounded-full bg-[#0f1b2d]" />
                          <span className="w-2 h-2 rounded-full bg-[#cf6030]" />
                        </div>
                      </div>

                      <div className="min-w-0 text-right">
                        <p className="text-lg font-black text-[#0f1b2d] tabular-nums leading-tight">
                          {trip.arrivalTime || '--:--'}
                        </p>
                        <p className="text-xs font-bold text-slate-600 truncate mt-0.5">
                          {trip.routeSnapshot?.endCity}
                        </p>
                      </div>
                    </div>
                  </div>

                    {/* Footer: Fare + Seats + Select CTA */}
                  <div className="px-5 py-3.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-lg font-black text-[#0f1b2d] tabular-nums">
                          Rs. {fare.toLocaleString('en-LK')}
                        </span>
                        {lm.isActive && lm.savingsPerSeat > 0 && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            Rs. {lm.originalFarePerSeat.toLocaleString('en-LK')}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] font-bold tabular-nums flex items-center gap-1.5 ${
                          lm.isActive ? 'text-[#cf6030]' : lowSeats ? 'text-amber-600' : 'text-emerald-700'
                        }`}
                      >
                        <span>{seatsLeft} {tHero('seatsLeft')}</span>
                        {lm.isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-orange-100 text-[#ad4825] text-[10px] font-black">
                            {lm.discountPct > 0 ? `-${lm.discountPct}% Flash` : lm.countdownLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      href={`/book/${trip.id}`}
                      className="px-4 py-2.5 rounded-xl bg-[#0f1b2d] group-hover:bg-[#cf6030] text-white text-xs font-black transition-colors inline-flex items-center gap-1.5"
                    >
                      <span>{tSearch('viewSeats')}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Real Bus Corridors */}
      {popularRoutes.length > 0 && (
        <section>
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#cf6030] mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Islandwide Network
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#0f1b2d] tracking-tight">
              {tHero('liveCorridors')}
            </h2>
            <p className="text-sm text-slate-600 mt-1">{tHero('liveCorridorsDesc')}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {popularRoutes.map((route) => (
              <Link
                key={`${route.startCity}-${route.endCity}`}
                href={`/search?from=${encodeURIComponent(route.startCity)}&to=${encodeURIComponent(
                  route.endCity
                )}&date=${route.nextDepartureDate}`}
                className="bg-white rounded-2xl border border-slate-200 hover:border-[#cf6030] hover:shadow-md p-5 transition-all flex flex-col justify-between gap-4 group"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-2">
                    <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                      {route.tripCount} {tSearch('busesCount')}
                    </span>
                    <span>{formatDisplayDate(route.nextDepartureDate)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-base font-black text-[#0f1b2d] group-hover:text-[#cf6030] transition-colors">
                    <MapPin className="w-4 h-4 text-[#cf6030] shrink-0" />
                    <span className="truncate">{route.startCity}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{route.endCity}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <span className="text-xs text-slate-500 font-semibold">{tSearch('faresFrom')}</span>
                  <span className="text-sm font-black text-[#0f1b2d] tabular-nums">
                    Rs. {route.minFare.toLocaleString('en-LK')}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
