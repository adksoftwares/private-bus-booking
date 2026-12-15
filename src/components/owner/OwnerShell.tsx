'use client';

import { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/routing';
import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import { Bus, Calendar, Users, Radio, QrCode, Plus, Banknote } from 'lucide-react';

interface OwnerShellProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}

const OWNER_NAV_ITEMS = [
  { href: '/owner/buses', label: 'Fleet & Overview', icon: Bus, matchPrefix: '/owner/buses' },
  { href: '/owner/trips', label: 'Trips & Manifests', icon: Calendar, matchPrefix: '/owner/trips' },
  { href: '/owner/payments', label: 'Payments & Earnings', icon: Banknote, matchPrefix: '/owner/payments' },
  { href: '/owner/contacts', label: 'Crew & Contacts', icon: Users, matchPrefix: '/owner/contacts' },
  { href: '/owner/tracking', label: 'Live GPS Map', icon: Radio, matchPrefix: '/owner/tracking' },
  { href: '/scan', label: 'Ticket Scanner', icon: QrCode, matchPrefix: '/scan' }
] as const;

export default function OwnerShell({ children, title, subtitle, actions }: OwnerShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-slate-900">
      <Header />

      {/* Operator Studio Navigation Strip */}
      <div className="bg-[#0f1b2d] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between py-3 gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 md:pb-0">
              {OWNER_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.matchPrefix);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                      active
                        ? 'bg-[#cf6030] text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="hidden md:flex items-center gap-2 shrink-0">
              <Link
                href="/owner/trips/new"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[#cf6030]" />
                <span>Schedule Trip</span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {(title || actions) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-7 border-b border-slate-200">
            <div>
              {title && (
                <h1 className="text-2xl sm:text-3xl font-black text-[#0f1b2d] tracking-tight">
                  {title}
                </h1>
              )}
              {subtitle && <p className="text-sm text-slate-600 mt-1">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
          </div>
        )}

        {children}
      </main>

      <Footer />
    </div>
  );
}
