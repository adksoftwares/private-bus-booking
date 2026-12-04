'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import { MapPin, CalendarDays, ArrowLeftRight, Search, Navigation, X } from 'lucide-react';
import { searchBusStands, MAJOR_TRANSPORT_HUBS } from '@/data/sriLankaBusStands';
import { BusStand } from '@/types/location';
import { getColomboDateString } from '@/lib/date-utils';

interface SearchFormProps {
  initialFrom?: string;
  initialTo?: string;
  initialDate?: string;
  onSearch?: (from: string, to: string, date: string) => void;
}

export default function SearchForm({
  initialFrom = '',
  initialTo = '',
  initialDate = '',
  onSearch
}: SearchFormProps) {
  const t = useTranslations('search');
  const router = useRouter();

  const todayDate = getColomboDateString(0);
  const tomorrowDate = getColomboDateString(1);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [date, setDate] = useState(initialDate || todayDate);
  const [syncedProps, setSyncedProps] = useState({ initialFrom, initialTo, initialDate });

  if (
    syncedProps.initialFrom !== initialFrom ||
    syncedProps.initialTo !== initialTo ||
    syncedProps.initialDate !== initialDate
  ) {
    setSyncedProps({ initialFrom, initialTo, initialDate });
    setFrom(initialFrom);
    setTo(initialTo);
    if (initialDate) setDate(initialDate);
  }

  const [showFrom, setShowFrom] = useState(false);
  const [showTo, setShowTo] = useState(false);
  const [fromSuggestions, setFromSuggestions] = useState<BusStand[]>([]);
  const [toSuggestions, setToSuggestions] = useState<BusStand[]>([]);

  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (fromRef.current && !fromRef.current.contains(e.target as Node)) {
        setShowFrom(false);
      }
      if (toRef.current && !toRef.current.contains(e.target as Node)) {
        setShowTo(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleFromChange = (val: string) => {
    setFrom(val);
    setFromSuggestions(val.trim() ? searchBusStands(val, 12) : MAJOR_TRANSPORT_HUBS.slice(0, 8));
    setShowFrom(true);
    setShowTo(false);
  };

  const handleToChange = (val: string) => {
    setTo(val);
    setToSuggestions(val.trim() ? searchBusStands(val, 12) : MAJOR_TRANSPORT_HUBS.slice(0, 8));
    setShowTo(true);
    setShowFrom(false);
  };

  const handleSwap = () => {
    const prevFrom = from;
    setFrom(to);
    setTo(prevFrom);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetDate = date || todayDate || getColomboDateString(0);
    setShowFrom(false);
    setShowTo(false);

    if (onSearch) {
      onSearch(from.trim(), to.trim(), targetDate);
    } else {
      const qs = new URLSearchParams();
      if (from.trim()) qs.set('from', from.trim());
      if (to.trim()) qs.set('to', to.trim());
      if (targetDate) qs.set('date', targetDate);
      router.push(`/search?${qs.toString()}`);
    }
  };

  const openDatePicker = () => {
    const el = dateInputRef.current;
    if (!el) return;
    if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
      try {
        (el as HTMLInputElement & { showPicker: () => void }).showPicker();
      } catch {
        el.focus();
      }
    } else {
      el.focus();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full bg-white rounded-2xl md:rounded-3xl shadow-xl shadow-slate-900/10 border border-slate-200/90 p-3 md:p-4 relative"
    >
      <div className="flex flex-col lg:flex-row items-stretch gap-2.5 relative">
        {/* Origin */}
        <div
          ref={fromRef}
          className={`flex-1 relative rounded-2xl border transition-all px-3.5 py-2.5 bg-slate-50/70 hover:bg-white focus-within:bg-white focus-within:border-[#cf6030] focus-within:ring-2 focus-within:ring-[#cf6030]/15 ${
            showFrom ? 'z-50 border-[#cf6030] bg-white' : 'z-20 border-slate-200'
          }`}
        >
          <label
            htmlFor="search-origin"
            className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5 mb-1"
          >
            <MapPin className="w-3.5 h-3.5 text-[#cf6030]" />
            <span>{t('from')}</span>
          </label>
          <div className="flex items-center gap-1">
            <input
              id="search-origin"
              type="text"
              value={from}
              autoComplete="off"
              onFocus={() => {
                setFromSuggestions(from.trim() ? searchBusStands(from, 12) : MAJOR_TRANSPORT_HUBS.slice(0, 8));
                setShowFrom(true);
                setShowTo(false);
              }}
              onChange={(e) => handleFromChange(e.target.value)}
              placeholder="e.g. Colombo, Kandy, Batticaloa"
              className="w-full bg-transparent text-sm sm:text-base font-bold text-[#0f1b2d] placeholder:text-slate-400 placeholder:font-medium focus:outline-none"
            />
            {from && (
              <button
                type="button"
                onClick={() => setFrom('')}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Clear origin"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showFrom && fromSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-72 overflow-y-auto z-50 divide-y divide-slate-100">
              {fromSuggestions.map((stand) => (
                <button
                  key={stand.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setFrom(stand.name);
                    setShowFrom(false);
                  }}
                  className="w-full text-left px-4 py-2.5 hover:bg-orange-50/70 transition-colors flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-bold text-[#0f1b2d] flex items-center gap-2">
                      <span>{stand.name}</span>
                      {stand.isMajorHub && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-orange-100 text-[#ad4825]">
                          Major Hub
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {stand.district} • {stand.province}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Swap Button */}
        <div className="flex items-center justify-center -my-1 lg:my-0 z-10">
          <button
            type="button"
            onClick={handleSwap}
            title={t('swap')}
            aria-label={t('swap')}
            className="w-9 h-9 rounded-full bg-white border border-slate-200 hover:border-[#cf6030] text-slate-500 hover:text-[#cf6030] shadow-xs flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 rotate-90 lg:rotate-0" />
          </button>
        </div>

        {/* Destination */}
        <div
          ref={toRef}
          className={`flex-1 relative rounded-2xl border transition-all px-3.5 py-2.5 bg-slate-50/70 hover:bg-white focus-within:bg-white focus-within:border-[#cf6030] focus-within:ring-2 focus-within:ring-[#cf6030]/15 ${
            showTo ? 'z-50 border-[#cf6030] bg-white' : 'z-10 border-slate-200'
          }`}
        >
          <label
            htmlFor="search-destination"
            className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5 mb-1"
          >
            <Navigation className="w-3.5 h-3.5 text-[#cf6030]" />
            <span>{t('to')}</span>
          </label>
          <div className="flex items-center gap-1">
            <input
              id="search-destination"
              type="text"
              value={to}
              autoComplete="off"
              onFocus={() => {
                setToSuggestions(to.trim() ? searchBusStands(to, 12) : MAJOR_TRANSPORT_HUBS.slice(0, 8));
                setShowTo(true);
                setShowFrom(false);
              }}
              onChange={(e) => handleToChange(e.target.value)}
              placeholder="e.g. Jaffna, Galle, Kandy"
              className="w-full bg-transparent text-sm sm:text-base font-bold text-[#0f1b2d] placeholder:text-slate-400 placeholder:font-medium focus:outline-none"
            />
            {to && (
              <button
                type="button"
                onClick={() => setTo('')}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Clear destination"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showTo && toSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-72 overflow-y-auto z-50 divide-y divide-slate-100">
              {toSuggestions.map((stand) => (
                <button
                  key={stand.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setTo(stand.name);
                    setShowTo(false);
                  }}
                  className="w-full text-left px-4 py-2.5 hover:bg-orange-50/70 transition-colors flex items-start justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-bold text-[#0f1b2d] flex items-center gap-2">
                      <span>{stand.name}</span>
                      {stand.isMajorHub && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-orange-100 text-[#ad4825]">
                          Major Hub
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      {stand.district} • {stand.province}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Travel Date + Today / Tomorrow Chips */}
        <div className="lg:w-64 relative z-0 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white focus-within:bg-white focus-within:border-[#cf6030] focus-within:ring-2 focus-within:ring-[#cf6030]/15 px-3.5 py-2.5 transition-all">
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="search-date"
              className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5"
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#cf6030]" />
              <span>{t('date')}</span>
            </label>
            <div className="flex items-center gap-1">
              {todayDate && (
                <button
                  type="button"
                  onClick={() => setDate(todayDate)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                    date === todayDate
                      ? 'bg-[#cf6030] text-white'
                      : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Today
                </button>
              )}
              {tomorrowDate && (
                <button
                  type="button"
                  onClick={() => setDate(tomorrowDate)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                    date === tomorrowDate
                      ? 'bg-[#cf6030] text-white'
                      : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tomorrow
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={dateInputRef}
              id="search-date"
              type="date"
              min={todayDate || undefined}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-transparent text-sm sm:text-base font-bold text-[#0f1b2d] focus:outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={openDatePicker}
              className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
              aria-label="Open calendar"
            >
              <CalendarDays className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search CTA */}
        <button
          type="submit"
          className="min-h-14 lg:px-8 bg-[#cf6030] hover:bg-[#ad4825] active:scale-[0.99] text-white font-black text-sm sm:text-base rounded-2xl shadow-lg shadow-[#cf6030]/25 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>{t('searchBuses')}</span>
        </button>
      </div>
    </form>
  );
}
