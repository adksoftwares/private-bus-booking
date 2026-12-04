'use client';

import { Bus, ShieldCheck, PhoneCall, MapPin } from 'lucide-react';
import { Link } from '@/i18n/routing';
import { useTranslations } from 'next-intl';

export default function Footer() {
  const t = useTranslations('nav');

  return (
    <footer className="bg-[#0f1b2d] text-slate-300 border-t border-slate-800 print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-800/80">
          <div className="md:col-span-5 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-10 h-10 rounded-xl bg-[#cf6030] flex items-center justify-center shadow-sm">
                <Bus className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="text-xl font-black tracking-tight text-white">
                  Lanka<span className="text-[#cf6030]">Bus</span>
                </span>
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Sri Lanka Express Network
                </p>
              </div>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              Islandwide online seat reservations, verified private coach schedules, instant QR e-tickets, and live highway bus tracking across Sri Lanka.
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/70 text-xs font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>PayHere PCI-DSS Secured Checkout</span>
            </div>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">Passenger Services</h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link href="/search" className="text-slate-400 hover:text-white transition-colors">
                  {t('findBuses')}
                </Link>
              </li>
              <li>
                <Link href="/bookings" className="text-slate-400 hover:text-white transition-colors">
                  {t('findTicket')}
                </Link>
              </li>
              <li>
                <Link href="/register" className="text-slate-400 hover:text-white transition-colors">
                  {t('signUp')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">Operators & Crew</h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link href="/register?role=owner" className="text-slate-400 hover:text-white transition-colors">
                  Partner Your Bus Fleet
                </Link>
              </li>
              <li>
                <Link href="/owner/buses" className="text-slate-400 hover:text-white transition-colors">
                  {t('operatorStudio')}
                </Link>
              </li>
              <li>
                <Link href="/scan" className="text-slate-400 hover:text-white transition-colors">
                  {t('conductorTerminal')}
                </Link>
              </li>
            </ul>
            <div className="pt-2 flex flex-wrap gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#cf6030]" />
                Colombo • Kandy • Jaffna • Galle
              </span>
              <span className="inline-flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-[#cf6030]" />
                LKR Instant Confirmation
              </span>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} LankaBus Express Booking Network. All rights reserved.</p>
          <p>Built for Sri Lankan intercity & expressway private coaches.</p>
        </div>
      </div>
    </footer>
  );
}
