import { BookingFares } from '@/types/booking';

export const OWNER_SHARE_RATE = 0.95;
export const PLATFORM_COMMISSION_RATE = 0.05;

export interface BookingRevenueSplit {
  grossAmount: number;
  ownerNetAmount: number;
  platformCommission: number;
}

/**
 * Computes the Bus Owner (95%) and Super Admin (5%) share for a booking record.
 * Uses authoritative stored `fares` when present; otherwise applies the platform 95/5 split.
 */
export function computeBookingRevenueSplit(
  totalAmount: number,
  fares?: BookingFares | null
): BookingRevenueSplit {
  const grossAmount = Math.max(0, Number(fares?.ticketAmount ?? totalAmount ?? 0));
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
    return { grossAmount, ownerNetAmount, platformCommission };
  }

  const platformCommission = Math.round(grossAmount * PLATFORM_COMMISSION_RATE * 100) / 100;
  const ownerNetAmount = Math.round((grossAmount - platformCommission) * 100) / 100;
  return { grossAmount, ownerNetAmount, platformCommission };
}
