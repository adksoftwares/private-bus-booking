-- Allow both legacy ('pending_payout', 'no_refund') and phase3 ('pending', 'completed') refund statuses
ALTER TABLE public.refunds DROP CONSTRAINT IF EXISTS refunds_status_check;
ALTER TABLE public.refunds ADD CONSTRAINT refunds_status_check
  CHECK (status IN ('pending', 'pending_payout', 'completed', 'no_refund', 'failed'));
