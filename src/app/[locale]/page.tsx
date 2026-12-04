'use client';

import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import SearchForm from '@/components/shared/SearchForm';
import LiveHomeFeed from '@/components/home/LiveHomeFeed';
import { Link } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import {
  Bus,
  QrCode,
  ShieldCheck,
  Armchair,
  ArrowRight,
  Compass
} from 'lucide-react';

export default function HomePage() {
  const tHero = useTranslations('hero');

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-slate-900">
      <Header />

      <main className="flex-1">
        {/* Commercial Transport Hero */}
        <section className="relative bg-[#0f1b2d] text-white pt-10 pb-24 sm:pt-14 sm:pb-28 overflow-visible">
          {/* Subtle Transport Route Line Backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle at 80% 20%, rgba(207, 96, 48, 0.45), transparent 45%), radial-gradient(circle at 15% 80%, rgba(56, 189, 248, 0.2), transparent 40%)'
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-extrabold uppercase tracking-wider text-orange-200">
                <Compass className="w-3.5 h-3.5 text-[#cf6030]" />
                <span>{tHero('badge')}</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.12] text-white">
                {tHero('title')}
              </h1>

              <p className="text-sm sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                {tHero('subtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm font-semibold text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <Armchair className="w-4 h-4 text-[#cf6030]" />
                  {tHero('featSeatsTitle')}
                </span>
                <span className="inline-flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-emerald-400" />
                  {tHero('featTicketsTitle')}
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-400" />
                  {tHero('featPaymentsTitle')}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Overlapping Floating Search Bar */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-14 sm:-mt-16 relative z-30">
          <SearchForm />
        </section>

        {/* Main Content Container */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-16">
          {/* Live Upcoming Departures + Active Real Corridors */}
          <LiveHomeFeed />

          {/* Value Pillars */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs">
              <div className="w-11 h-11 rounded-xl bg-orange-50 text-[#cf6030] flex items-center justify-center mb-4">
                <Armchair className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[#0f1b2d] mb-2">{tHero('featSeatsTitle')}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{tHero('featSeatsDesc')}</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[#0f1b2d] mb-2">{tHero('featTicketsTitle')}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{tHero('featTicketsDesc')}</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs">
              <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-4">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-[#0f1b2d] mb-2">{tHero('featPaymentsTitle')}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{tHero('featPaymentsDesc')}</p>
            </div>
          </section>

          {/* Operator Partner Banner */}
          <section className="rounded-3xl bg-[#0f1b2d] text-white p-8 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-lg">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#cf6030]">
                <Bus className="w-4 h-4" />
                Operator Studio
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">{tHero('partnerTitle')}</h2>
              <p className="text-sm text-slate-300 leading-relaxed">{tHero('partnerDesc')}</p>
            </div>
            <Link
              href="/register?role=owner"
              className="px-6 py-3.5 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white text-sm font-black inline-flex items-center gap-2 shrink-0 shadow-lg shadow-[#cf6030]/25 transition-colors"
            >
              <span>{tHero('partnerBtn')}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
