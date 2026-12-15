import { BookingFares } from '@/types/booking';

export const OWNER_SHARE_RATE = 0.95;
export const PLATFORM_COMMISSION_RATE = 0.05;
export const LAST_MINUTE_OWNER_SHARE_RATE = 0.96;
export const LAST_MINUTE_COMMISSION_RATE = 0.04;

export interface BookingRevenueSplit {
  grossAmount: number;
  ownerNetAmount: number;
  platformCommission: number;
  commissionRate: number;
  isLastMinuteDeal: boolean;
}

/**
 * Computes the Bus Owner (95% standard / 96% last-minute) and Super Admin (5% standard / 4% last-minute) share.
 * Uses authoritative stored `fares` when present; otherwise applies the standard platform 95/5 split.
 */
export function computeBookingRevenueSplit(
  totalAmount: number,
  fares?: BookingFares | null
): BookingRevenueSplit {
  const grossAmount = Math.max(0, Number(fares?.ticketAmount ?? totalAmount ?? 0));
  const isLastMinuteDeal = Boolean(fares?.isLastMinuteDeal);
  const storedRate =
    typeof fares?.commissionRate === 'number'
      ? Number(fares.commissionRate)
      : isLastMinuteDeal
        ? LAST_MINUTE_COMMISSION_RATE
        : PLATFORM_COMMISSION_RATE;
  const hasStoredSplit =
    fares &&
    typeof fares.platformCommission === 'number' &&
    typeof fares.ownerNetAmount === 'number';

  if (hasStoredSplit) {
    const platformCommission = Math.max(
      0,
      Number((fares.platformCommission ?? 0) + (fares.serviceFee ?? 0))
    );
    const ownerNetAmount = Math.max(0, Number(fares.ownerNetAmount ?? grossAmount - platformCommission));
    return {
      grossAmount,
      ownerNetAmount,
      platformCommission,
      commissionRate: storedRate,
      isLastMinuteDeal
    };
  }

  const platformCommission = Math.round(grossAmount * PLATFORM_COMMISSION_RATE * 100) / 100;
  const ownerNetAmount = Math.round((grossAmount - platformCommission) * 100) / 100;
  return {
    grossAmount,
    ownerNetAmount,
    platformCommission,
    commissionRate: PLATFORM_COMMISSION_RATE,
    isLastMinuteDeal
  };
}
