'use client';

import { useState, useRef, useEffect } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useTranslations, useLocale } from 'next-intl';
import { useAuth } from '@/hooks/useAuth';
import {
  Bus,
  Ticket,
  User,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Globe,
  Shield,
  QrCode,
  Radio,
  Search,
  LayoutDashboard
} from 'lucide-react';

const LOCALES = [
  { code: 'en', label: 'EN', full: 'English' },
  { code: 'ta', label: 'தமிழ்', full: 'தமிழ்' },
  { code: 'si', label: 'සිං', full: 'සිංහල' }
] as const;

export default function Header() {
  const t = useTranslations('nav');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, isAdmin, isOwner, isStaff, signOut } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);

  const userDropdownRef = useRef<HTMLDivElement>(null);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
      if (langDropdownRef.current && !langDropdownRef.current.contains(event.target as Node)) {
        setLangDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleLanguageChange = (newLocale: 'en' | 'ta' | 'si') => {
    setLangDropdownOpen(false);
    setMobileMenuOpen(false);
    router.replace(pathname, { locale: newLocale });
  };

  const handleSignOut = async () => {
    setUserDropdownOpen(false);
    setMobileMenuOpen(false);
    await signOut();
    router.push('/');
  };

  const isFindBuses = pathname === '/' || pathname.startsWith('/search') || pathname.startsWith('/book');
  const isBookings = pathname.startsWith('/bookings') || pathname.startsWith('/ticket');
  const isOwnerArea = pathname.startsWith('/owner');
  const isAdminArea = pathname.startsWith('/admin');
  const isStaffArea = pathname.startsWith('/scan') || pathname.startsWith('/gps') || pathname.startsWith('/driver');

  const currentLocaleObj = LOCALES.find((l) => l.code === locale) || LOCALES[0];

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/90 print:hidden">
      <div className="h-[3px] w-full bg-gradient-to-r from-[#0f1b2d] via-[#cf6030] to-[#0f1b2d]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="w-9 h-9 rounded-xl bg-[#0f1b2d] flex items-center justify-center shadow-sm group-hover:bg-[#182942] transition-colors">
              <Bus className="w-5 h-5 text-[#cf6030]" />
            </div>
            <div className="leading-none">
              <span className="text-lg font-black tracking-tight text-[#0f1b2d]">
                Lanka<span className="text-[#cf6030]">Bus</span>
              </span>
              <span className="hidden sm:block text-[9px] font-extrabold uppercase tracking-[0.18em] text-slate-400 mt-0.5">
                Express Booking
              </span>
            </div>
          </Link>

          {/* Primary Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5">
            <div className="flex items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/70">
              <Link
                href="/"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isFindBuses
                    ? 'bg-white text-[#0f1b2d] shadow-xs'
                    : 'text-slate-600 hover:text-[#0f1b2d]'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#cf6030]" />
                {t('findBuses')}
              </Link>
              <Link
                href="/bookings"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isBookings
                    ? 'bg-white text-[#0f1b2d] shadow-xs'
                    : 'text-slate-600 hover:text-[#0f1b2d]'
                }`}
              >
                <Ticket className="w-3.5 h-3.5 text-[#cf6030]" />
                {user ? t('myBookings') : t('findTicket')}
              </Link>
            </div>

            {!loading && isOwner && (
              <Link
                href="/owner/buses"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  isOwnerArea
                    ? 'bg-[#0f1b2d] text-white border-[#0f1b2d]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-[#cf6030]" />
                {t('operatorStudio')}
              </Link>
            )}

            {!loading && isStaff && !isOwner && (
              <>
                <Link
                  href="/scan"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    isStaffArea && pathname.startsWith('/scan')
                      ? 'bg-[#0f1b2d] text-white border-[#0f1b2d]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5 text-[#cf6030]" />
                  {t('conductorTerminal')}
                </Link>
                <Link
                  href="/gps"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    pathname.startsWith('/gps')
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  {t('tripGps')}
                </Link>
              </>
            )}

            {!loading && isAdmin && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  isAdminArea
                    ? 'bg-[#cf6030] text-white border-[#cf6030]'
                    : 'bg-orange-50 text-[#ad4825] border-orange-200 hover:bg-orange-100'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                {t('adminDashboard')}
              </Link>
            )}
          </nav>

          {/* Right Controls */}
          <div className="hidden lg:flex items-center gap-2.5">
            {/* Language Switcher */}
            <div className="relative" ref={langDropdownRef}>
              <button
                type="button"
                onClick={() => setLangDropdownOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                aria-label="Switch language"
              >
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                <span>{currentLocaleObj.label}</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {langDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-36 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50">
                  {LOCALES.map((loc) => (
                    <button
                      key={loc.code}
                      type="button"
                      onClick={() => handleLanguageChange(loc.code)}
                      className={`w-full text-left px-3.5 py-2 text-xs font-bold flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                        locale === loc.code ? 'text-[#cf6030] bg-orange-50/50' : 'text-slate-700'
                      }`}
                    >
                      <span>{loc.full}</span>
                      <span className="text-[10px] text-slate-400 uppercase">{loc.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!loading && user ? (
              <div className="relative" ref={userDropdownRef}>
                <button
                  type="button"
                  onClick={() => setUserDropdownOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl bg-[#0f1b2d] text-white hover:bg-[#182942] transition-colors cursor-pointer"
                >
                  <span className="w-6 h-6 rounded-lg bg-[#cf6030] text-white text-xs font-black flex items-center justify-center">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span className="text-xs font-bold max-w-[110px] truncate">
                    {user.displayName || user.email?.split('@')[0]}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {userDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 py-2 z-50">
                    <div className="px-4 py-2 border-b border-slate-100">
                      <p className="text-xs font-black text-slate-900 truncate">{user.displayName || 'Traveler'}</p>
                      <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                    </div>

                    <Link
                      href="/bookings"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Ticket className="w-3.5 h-3.5 text-slate-400" />
                      {t('myBookings')}
                    </Link>

                    {isOwner && (
                      <Link
                        href="/owner/buses"
                        onClick={() => setUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 text-[#cf6030]" />
                        {t('operatorStudio')}
                      </Link>
                    )}

                    {(isStaff || isOwner) && (
                      <Link
                        href="/scan"
                        onClick={() => setUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <QrCode className="w-3.5 h-3.5 text-slate-400" />
                        {t('conductorTerminal')}
                      </Link>
                    )}

                    {isAdmin && (
                      <Link
                        href="/admin"
                        onClick={() => setUserDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-[#cf6030] hover:bg-orange-50/60"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        {t('adminDashboard')}
                      </Link>
                    )}

                    <Link
                      href="/profile"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      {t('accountSettings')}
                    </Link>

                    <div className="border-t border-slate-100 mt-1 pt-1">
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        {t('logOut')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              !loading && (
                <div className="flex items-center gap-2">
                  <Link
                    href="/login"
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    {t('logIn')}
                  </Link>
                  <Link
                    href="/register"
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#0f1b2d] hover:bg-[#182942] shadow-xs transition-colors"
                  >
                    {t('signUp')}
                  </Link>
                </div>
              )
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex lg:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const idx = LOCALES.findIndex((l) => l.code === locale);
                const next = LOCALES[(idx + 1) % LOCALES.length];
                handleLanguageChange(next.code);
              }}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200"
            >
              {currentLocaleObj.label}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-2 rounded-xl text-slate-700 hover:bg-slate-100 border border-slate-200"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-2 shadow-xl">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50"
          >
            <Search className="w-4 h-4 text-[#cf6030]" />
            {t('findBuses')}
          </Link>
          <Link
            href="/bookings"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-800 hover:bg-slate-50"
          >
            <Ticket className="w-4 h-4 text-[#cf6030]" />
            {user ? t('myBookings') : t('findTicket')}
          </Link>

          {isOwner && (
            <>
              <Link
                href="/owner/buses"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-[#0f1b2d] bg-slate-50"
              >
                <LayoutDashboard className="w-4 h-4 text-[#cf6030]" />
                {t('operatorStudio')}
              </Link>
              <Link
                href="/owner/tracking"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                <Radio className="w-4 h-4 text-emerald-600" />
                {t('liveFleet')}
              </Link>
            </>
          )}

          {(isStaff || isOwner) && (
            <Link
              href="/scan"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="w-4 h-4 text-[#cf6030]" />
              {t('conductorTerminal')}
            </Link>
          )}

          {isStaff && !isOwner && (
            <Link
              href="/gps"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-emerald-700 bg-emerald-50"
            >
              <Radio className="w-4 h-4" />
              {t('tripGps')}
            </Link>
          )}

          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-[#ad4825] bg-orange-50"
            >
              <Shield className="w-4 h-4" />
              {t('adminDashboard')}
            </Link>
          )}

          <div className="pt-2 border-t border-slate-100">
            {user ? (
              <div className="space-y-1">
                <Link
                  href="/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <User className="w-4 h-4 text-slate-400" />
                  {t('accountSettings')}
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-bold text-red-600 hover:bg-red-50"
                >
                  <LogOut className="w-4 h-4" />
                  {t('logOut')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-center py-2.5 rounded-xl text-sm font-bold text-slate-700 bg-slate-100"
                >
                  {t('logIn')}
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-center py-2.5 rounded-xl text-sm font-bold text-white bg-[#0f1b2d]"
                >
                  {t('signUp')}
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
