export const SRI_LANKA_TIMEZONE = 'Asia/Colombo';

/**
 * Returns YYYY-MM-DD in Sri Lanka Standard Time (UTC+05:30).
 */
export function getColomboDateString(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SRI_LANKA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(target);
}

/**
 * Returns current date (YYYY-MM-DD) and 24h time (HH:MM) in Asia/Colombo.
 */
export function getColomboNowParts(): { date: string; time: string } {
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: SRI_LANKA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);

  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: SRI_LANKA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(now);

  return { date, time };
}

/**
 * Formats YYYY-MM-DD safely in Sri Lanka time without UTC midnight drift.
 */
export function formatDisplayDate(dateStr: string, options?: Intl.DateTimeFormatOptions): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const parsed = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-LK', {
    timeZone: SRI_LANKA_TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...options
  });
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays safely.
 */
export function shiftDateString(dateStr: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const parsed = new Date(`${dateStr}T12:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  parsed.setDate(parsed.getDate() + deltaDays);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SRI_LANKA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(parsed);
}
