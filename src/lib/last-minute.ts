export const DEFAULT_LAST_MINUTE_WINDOW_MINUTES = 180; // 3 hours before departure
export const MIN_LAST_MINUTE_WINDOW_MINUTES = 60;
export const MAX_LAST_MINUTE_WINDOW_MINUTES = 240;
export const DEFAULT_LAST_MINUTE_DISCOUNT_PCT = 15;
export const LAST_MINUTE_PLATFORM_COMMISSION_RATE = 0.04; // Reduced 4% fee (96% owner share) vs standard 5%
export const STANDARD_PLATFORM_COMMISSION_RATE = 0.05;

export interface LastMinuteEvaluationInput {
  departureDate: string;
  departureTime: string;
  baseFare: number;
  farePerSeat?: number | null;
  status?: string;
  lastMinuteEnabled?: boolean;
  lastMinuteDiscountPct?: number;
  lastMinuteWindowMinutes?: number;
  lastMinuteCommissionRate?: number;
  seatsRemaining?: number;
}

export interface LastMinuteDealStatus {
  isEnabled: boolean;
  isActive: boolean;
  minutesToDeparture: number | null;
  windowMinutes: number;
  originalFarePerSeat: number;
  discountPct: number;
  effectiveFarePerSeat: number;
  savingsPerSeat: number;
  commissionRate: number;
  ownerShareRate: number;
  countdownLabel: string;
}

/**
 * Parses a trip's scheduled departure into epoch milliseconds using Asia/Colombo (+05:30).
 */
export function parseColomboDepartureMs(departureDate: string, departureTime: string): number | null {
  if (!departureDate || !/^\d{4}-\d{2}-\d{2}$/.test(departureDate)) return null;
  const cleanTime = (departureTime || '').trim().slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(cleanTime)) return null;
  const parsed = Date.parse(`${departureDate}T${cleanTime}:00+05:30`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatDepartureCountdown(minutesToDeparture: number): string {
  const safeMins = Math.max(0, Math.floor(minutesToDeparture));
  const hours = Math.floor(safeMins / 60);
  const mins = safeMins % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m left`;
  if (hours > 0) return `${hours}h left`;
  return `${mins}m left`;
}

/**
 * Authoritatively evaluates whether a scheduled trip currently qualifies for
 * Last-Minute Seat Filling (unsold seats within the 2-3 hour pre-departure window
 * sold with reduced platform commission and optional passenger discount).
 */
export function evaluateLastMinuteDeal(
  input: LastMinuteEvaluationInput,
  nowMs: number = Date.now()
): LastMinuteDealStatus {
  const originalFarePerSeat = Math.max(0, Number(input.farePerSeat ?? input.baseFare ?? 0));
  const isEnabled = input.lastMinuteEnabled !== false;
  const rawWindow = Number(input.lastMinuteWindowMinutes ?? DEFAULT_LAST_MINUTE_WINDOW_MINUTES);
  const windowMinutes = Number.isFinite(rawWindow)
    ? Math.min(MAX_LAST_MINUTE_WINDOW_MINUTES, Math.max(MIN_LAST_MINUTE_WINDOW_MINUTES, Math.round(rawWindow)))
    : DEFAULT_LAST_MINUTE_WINDOW_MINUTES;

  const rawDiscount = Number(input.lastMinuteDiscountPct ?? DEFAULT_LAST_MINUTE_DISCOUNT_PCT);
  const configuredDiscountPct = Number.isFinite(rawDiscount)
    ? Math.min(50, Math.max(0, Math.round(rawDiscount * 100) / 100))
    : DEFAULT_LAST_MINUTE_DISCOUNT_PCT;

  const rawCommission = Number(input.lastMinuteCommissionRate ?? LAST_MINUTE_PLATFORM_COMMISSION_RATE);
  const configuredCommissionRate = Number.isFinite(rawCommission)
    ? Math.min(STANDARD_PLATFORM_COMMISSION_RATE, Math.max(0, rawCommission))
    : LAST_MINUTE_PLATFORM_COMMISSION_RATE;

  const depMs = parseColomboDepartureMs(input.departureDate, input.departureTime);
  const minutesToDeparture = depMs !== null ? Math.floor((depMs - nowMs) / 60000) : null;

  const hasUnsoldSeats = input.seatsRemaining === undefined || input.seatsRemaining > 0;
  const isScheduled = !input.status || input.status === 'scheduled';

  const isActive = Boolean(
    isEnabled &&
      isScheduled &&
      hasUnsoldSeats &&
      minutesToDeparture !== null &&
      minutesToDeparture > 0 &&
      minutesToDeparture <= windowMinutes &&
      originalFarePerSeat > 0
  );

  const discountPct = isActive ? configuredDiscountPct : 0;
  const effectiveFarePerSeat = isActive
    ? Math.max(1, Math.round(originalFarePerSeat * ((100 - discountPct) / 100) * 100) / 100)
    : originalFarePerSeat;
  const savingsPerSeat = Math.max(0, Math.round((originalFarePerSeat - effectiveFarePerSeat) * 100) / 100);
  const commissionRate = isActive ? configuredCommissionRate : STANDARD_PLATFORM_COMMISSION_RATE;
  const ownerShareRate = Math.round((1 - commissionRate) * 10000) / 10000;
  const countdownLabel =
    isActive && minutesToDeparture !== null ? formatDepartureCountdown(minutesToDeparture) : '';

  return {
    isEnabled,
    isActive,
    minutesToDeparture,
    windowMinutes,
    originalFarePerSeat,
    discountPct,
    effectiveFarePerSeat,
    savingsPerSeat,
    commissionRate,
    ownerShareRate,
    countdownLabel
  };
}
