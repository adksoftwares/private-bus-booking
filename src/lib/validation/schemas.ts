import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '@/lib/constants';

// Sri Lankan phone number regex: supports 077..., 9477..., +9477..., 77...
export const sriLankanPhoneRegex = /^(?:\+?94|0)?[1-9]\d{8}$/;

// Sri Lankan NIC regex: 9 digits + V/X or 12 digits
export const sriLankanNicRegex = /^(?:[0-9]{9}[vVxX]|[0-9]{12})$/;

export const createPendingBookingSchema = z.object({
  tripId: z.string().min(1, 'Trip ID is required'),
  selectedSeats: z
    .array(z.string().min(1, 'Invalid seat identifier'))
    .min(1, 'Please select at least one seat')
    .max(MAX_SEATS_PER_BOOKING, `Maximum ${MAX_SEATS_PER_BOOKING} seats per reservation`),
  passengerDetails: z.object({
    name: z.string().trim().min(2, 'Full Name must be at least 2 characters').max(100),
    phone: z
      .string()
      .trim()
      .refine(
        val => sriLankanPhoneRegex.test(val.replace(/[\s-]/g, '')),
        'Please enter a valid Sri Lankan mobile phone number (e.g. 0771234567)'
      ),
    email: z
      .string()
      .trim()
      .email('Invalid email address format')
      .optional()
      .or(z.literal(''))
  }),
  guestSessionId: z.string().optional()
});

export const cancelBookingSchema = z.object({
  bookingId: z.string().min(1, 'Booking ID is required'),
  accessToken: z.string().optional(),
  phone: z.string().optional()
});

export const lookupBookingSchema = z.object({
  reference: z.string().trim().optional(),
  bookingId: z.string().trim().optional(),
  accessToken: z.string().optional(),
  phone: z.string().optional()
}).refine(data => Boolean((data.reference && data.reference.length > 0) || (data.bookingId && data.bookingId.length > 0)), {
  message: 'Booking reference or Order ID is required',
  path: ['reference']
});

export const linkAccountSchema = z.object({
  reference: z.string().trim().min(1, 'Booking reference or Order ID is required'),
  phone: z.string().optional(),
  accessToken: z.string().optional()
});

export const verifyTicketSchema = z.object({
  bookingId: z.string().trim().min(1, 'Booking ID or QR reference is required'),
  action: z.enum(['lookup', 'board']).default('lookup')
});

export const createTripSchema = z.object({
  busId: z.string().min(1, 'Valid bus must be selected'),
  startCity: z.string().trim().min(2, 'Origin city is required'),
  endCity: z.string().trim().min(2, 'Destination city is required'),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid travel date (YYYY-MM-DD) is required').optional(),
  departureDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid travel date (YYYY-MM-DD) is required')).optional(),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/, 'Valid departure time (HH:MM) is required'),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/, 'Valid arrival time (HH:MM) is required').optional().or(z.literal('')),
  duration: z.string().optional(),
  farePerSeat: z.coerce.number().min(1, 'Fare must be greater than 0').max(50000, 'Fare cannot exceed 50,000 LKR'),
  lastMinuteEnabled: z.boolean().optional().default(true),
  lastMinuteDiscountPct: z.coerce.number().min(0, 'Discount cannot be negative').max(50, 'Maximum discount is 50%').optional().default(15),
  lastMinuteWindowMinutes: z.coerce.number().int().min(60, 'Minimum window is 60 minutes').max(240, 'Maximum window is 240 minutes').optional().default(180),
  stops: z.array(z.any()).optional()
}).refine(data => Boolean(data.departureDate || (data.departureDates && data.departureDates.length > 0)), {
  message: 'At least one travel date is required',
  path: ['departureDate']
}).refine(data => data.startCity.toLowerCase() !== data.endCity.toLowerCase(), {
  message: 'Origin and Destination cannot be the same city',
  path: ['endCity']
});

export const updateTripSchema = z.object({
  status: z.enum(['scheduled', 'cancelled', 'departed', 'completed']).optional(),
  farePerSeat: z.coerce.number().min(1, 'Fare must be greater than 0').max(50000, 'Fare cannot exceed 50,000 LKR').optional(),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/, 'Valid departure time (HH:MM) is required').optional(),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/, 'Valid arrival time (HH:MM) is required').optional(),
  lastMinuteEnabled: z.boolean().optional(),
  lastMinuteDiscountPct: z.coerce.number().min(0).max(50).optional(),
  lastMinuteWindowMinutes: z.coerce.number().int().min(60).max(240).optional()
});

export const createBusSchema = z.object({
  name: z.string().trim().min(2, 'Bus/Operator name must be at least 2 characters').max(100),
  regNumber: z
    .string()
    .trim()
    .min(3, 'Registration number is too short')
    .max(20, 'Registration number is too long')
    .regex(/^[A-Za-z0-9\s-]+$/, 'Registration number contains invalid characters'),
  type: z.string().trim().min(2, 'Bus type must be specified').max(50),
  totalSeats: z.coerce.number().int().min(10, 'Bus must have at least 10 seats').max(80, 'Bus cannot exceed 80 seats'),
  seatLayout: z.record(z.string(), z.any()).optional().default({}),
  amenities: z.array(z.string()).optional().default([]),
  imageUrl: z.string().trim().optional().or(z.literal(''))
});

export const updateBusSchema = z.object({
  status: z.enum(['active', 'maintenance', 'inactive'])
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  phone: z
    .string()
    .trim()
    .refine(
      val => !val || sriLankanPhoneRegex.test(val.replace(/[\s-]/g, '')),
      'Please enter a valid Sri Lankan mobile phone number'
    )
    .optional()
    .nullable()
});

export const ownerRegisterSchema = z.object({
  inviteToken: z.string().trim().min(16, 'Valid Super Admin invitation token is required').optional(),
  name: z.string().trim().min(2, 'Full or company name must be at least 2 characters').max(100),
  phone: z
    .string()
    .trim()
    .refine(
      val => sriLankanPhoneRegex.test(val.replace(/[\s-]/g, '')),
      'Please enter a valid Sri Lankan mobile phone number'
    ),
  nic: z
    .string()
    .trim()
    .refine(
      val => sriLankanNicRegex.test(val.replace(/[\s-]/g, '')),
      'Please enter a valid Sri Lankan NIC number (9 digits + V/X or 12 digits)'
    ),
  address: z.string().trim().min(5, 'Address must be at least 5 characters').max(200)
});

export const submitBusRatingSchema = z.object({
  busId: z.string().min(1, 'Bus ID is required'),
  bookingId: z.string().min(1, 'Booking ID is required'),
  rating: z.number().int().min(1, 'Rating must be at least 1').max(5, 'Rating cannot exceed 5'),
  review: z.string().max(500, 'Review cannot exceed 500 characters').optional(),
  accessToken: z.string().optional()
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Staff name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required'),
  phone: z
    .string()
    .trim()
    .refine(
      val => sriLankanPhoneRegex.test(val.replace(/[\s-]/g, '')),
      'Please enter a valid Sri Lankan mobile number (e.g. 0771234567)'
    ),
  role: z.enum(['Conductor', 'Driver']).default('Conductor'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72).optional().or(z.literal('')),
  ownerId: z.string().uuid().optional()
});

export const updateStaffSchema = z.object({
  id: z.string().uuid('Valid staff ID is required'),
  name: z.string().trim().min(2, 'Staff name must be at least 2 characters').max(100).optional(),
  phone: z
    .string()
    .trim()
    .refine(
      val => sriLankanPhoneRegex.test(val.replace(/[\s-]/g, '')),
      'Please enter a valid Sri Lankan mobile number'
    )
    .optional(),
  role: z.enum(['Conductor', 'Driver']).optional(),
  status: z.enum(['active', 'inactive']).optional()
});

export const assignTripStaffSchema = z.object({
  staffId: z.string().uuid('Valid staff member ID is required'),
  assignedRole: z.enum(['Conductor', 'Driver']).default('Conductor')
});

export const adminActionSchema = z.object({
  action: z.enum([
    'update_owner_status',
    'complete_refund',
    'verify_direct_settlement',
    'reject_direct_settlement'
  ]),
  targetId: z.string().trim().min(1, 'Target ID is required'),
  status: z.enum(['pending', 'active', 'suspended']).optional()
});

export const ownerSettlementSchema = z.object({
  settlementMode: z.enum(['platform_agency', 'direct_merchant']),
  bankName: z.string().trim().max(100).optional().default(''),
  bankBranch: z.string().trim().max(100).optional().default(''),
  bankAccountName: z.string().trim().max(120).optional().default(''),
  bankAccountNumber: z.string().trim().max(40).optional().default(''),
  payhereMerchantId: z.string().trim().max(40).optional().default(''),
  payhereMerchantSecret: z.string().trim().max(128).optional().default(''),
  payhereSandbox: z.boolean().optional().default(false)
});

export const createOwnerInviteSchema = z.object({
  operatorName: z.string().trim().max(120).optional().default(''),
  invitedEmail: z
    .string()
    .trim()
    .email('Valid email address is required')
    .optional()
    .or(z.literal('')),
  expiresInDays: z.coerce.number().int().min(1).max(30).optional().default(7)
});

export function formatZodError(error: z.ZodError): string {
  if (error && error.issues && error.issues.length > 0) {
    return error.issues[0].message;
  }
  return 'Invalid input data';
}
