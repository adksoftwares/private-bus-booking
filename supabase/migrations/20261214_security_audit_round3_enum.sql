-- Step 1 of Round-3 Hardening: add 'disputed' status to public.booking_status enum
-- Kept in its own file/statement so PostgreSQL commits the new enum label before functions reference it.
ALTER TYPE public.booking_status ADD VALUE IF NOT EXISTS 'disputed';
