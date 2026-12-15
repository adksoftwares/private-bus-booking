-- ==============================================================================
-- DIRECT BANK SETTLEMENT (CLIENT PAYHERE MERCHANT + ENCRYPTED SECRET + RLS)
-- Allows approved Bus Owners to receive 100% ticket payments directly into
-- their own PayHere Merchant -> Bank Account, while tracking 5% Super Admin fee.
-- ==============================================================================

-- 1. Add Direct Bank Settlement & Client Merchant columns to public.owners
ALTER TABLE public.owners
    ADD COLUMN IF NOT EXISTS settlement_mode TEXT NOT NULL DEFAULT 'platform_agency',
    ADD COLUMN IF NOT EXISTS direct_settlement_status TEXT NOT NULL DEFAULT 'not_configured',
    ADD COLUMN IF NOT EXISTS payhere_merchant_id TEXT,
    ADD COLUMN IF NOT EXISTS payhere_merchant_secret_enc TEXT,
    ADD COLUMN IF NOT EXISTS payhere_sandbox BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS bank_name TEXT,
    ADD COLUMN IF NOT EXISTS bank_branch TEXT,
    ADD COLUMN IF NOT EXISTS bank_account_name TEXT,
    ADD COLUMN IF NOT EXISTS bank_account_number TEXT,
    ADD COLUMN IF NOT EXISTS settlement_verified_at TIMESTAMPTZ;

ALTER TABLE public.owners DROP CONSTRAINT IF EXISTS chk_owners_settlement_mode;
ALTER TABLE public.owners
    ADD CONSTRAINT chk_owners_settlement_mode
    CHECK (settlement_mode IN ('platform_agency', 'direct_merchant'));

ALTER TABLE public.owners DROP CONSTRAINT IF EXISTS chk_owners_direct_settlement_status;
ALTER TABLE public.owners
    ADD CONSTRAINT chk_owners_direct_settlement_status
    CHECK (direct_settlement_status IN ('not_configured', 'pending_verification', 'verified', 'rejected'));

-- 2. Track settlement mode & merchant ID per payment record
ALTER TABLE public.payments
    ADD COLUMN IF NOT EXISTS settlement_mode TEXT NOT NULL DEFAULT 'platform_agency',
    ADD COLUMN IF NOT EXISTS merchant_id TEXT;

-- 3. Lock down public.owners RLS & column privileges so bank/merchant secrets never leak via anon/client keys
ALTER TABLE public.owners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner views own operator profile" ON public.owners;
CREATE POLICY "Owner views own operator profile" ON public.owners
    FOR SELECT TO authenticated
    USING (auth.uid() = id);

REVOKE ALL ON TABLE public.owners FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, name, status, registered_at, settlement_mode, direct_settlement_status)
    ON TABLE public.owners TO authenticated;
GRANT ALL ON TABLE public.owners TO service_role;

-- 4. Update process_payment_webhook_atomic to persist settlement_mode & merchant_id
CREATE OR REPLACE FUNCTION public.process_payment_webhook_atomic(
    p_order_id TEXT,
    p_payment_id TEXT,
    p_amount NUMERIC(10,2),
    p_currency TEXT,
    p_status_code TEXT,
    p_raw_payload JSONB DEFAULT '{}'::jsonb,
    p_settlement_mode TEXT DEFAULT 'platform_agency',
    p_merchant_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_booking RECORD;
    v_effective_payment_id TEXT;
    v_seat_confirm_res JSONB;
    v_prior_status public.booking_status;
    v_safe_settlement TEXT := CASE WHEN p_settlement_mode = 'direct_merchant' THEN 'direct_merchant' ELSE 'platform_agency' END;
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'booking_not_found');
    END IF;

    IF p_currency <> 'LKR' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'currency_mismatch', 'expected', 'LKR', 'received', p_currency);
    END IF;

    IF ABS(v_booking.total_amount - p_amount) >= 0.01 THEN
        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_AMOUNT_MISMATCH',
            'booking',
            p_order_id,
            jsonb_build_object('expected_amount', v_booking.total_amount, 'paid_amount', p_amount, 'payment_id', p_payment_id, 'status_code', p_status_code)
        );
        RETURN jsonb_build_object('success', false, 'reason', 'amount_mismatch', 'expected', v_booking.total_amount, 'received', p_amount);
    END IF;

    v_effective_payment_id := COALESCE(NULLIF(p_payment_id, ''), NULLIF(v_booking.payment_id, ''), 'PAY-' || p_order_id);
    v_prior_status := v_booking.status;

    IF p_status_code = '-3' THEN
        IF v_booking.status = 'disputed' THEN
            RETURN jsonb_build_object('success', true, 'status', 'already_disputed', 'message', 'Chargeback dispute already recorded');
        END IF;

        IF v_booking.status IN ('confirmed', 'boarded') THEN
            UPDATE public.bookings
            SET status = 'disputed',
                updated_at = NOW()
            WHERE id = p_order_id;

            IF v_prior_status = 'confirmed' THEN
                DELETE FROM public.seat_locks
                WHERE trip_id = v_booking.trip_id
                  AND booking_id = p_order_id;
            END IF;
        END IF;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, settlement_mode, merchant_id, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'chargeback', 'payhere', v_safe_settlement, p_merchant_id, p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'chargeback',
            settlement_mode = v_safe_settlement,
            merchant_id = COALESCE(p_merchant_id, public.payments.merchant_id),
            updated_at = NOW(),
            raw_payload = p_raw_payload;

        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_CHARGEBACK_DISPUTE',
            'booking',
            p_order_id,
            jsonb_build_object(
                'prior_status', v_prior_status,
                'owner_id', v_booking.owner_id,
                'trip_id', v_booking.trip_id,
                'amount', p_amount,
                'payment_id', v_effective_payment_id,
                'status_code', p_status_code,
                'settlement_mode', v_safe_settlement,
                'alert_owner', true
            )
        );

        RETURN jsonb_build_object('success', true, 'status', 'disputed', 'message', 'Payment chargeback recorded; booking flagged as disputed.');
    END IF;

    IF v_booking.status = 'confirmed' THEN
        RETURN jsonb_build_object('success', true, 'status', 'already_confirmed', 'message', 'Booking already confirmed previously');
    END IF;

    IF v_booking.status = 'disputed' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'already_disputed', 'status', 'disputed', 'message', 'Booking is currently frozen due to a payment chargeback dispute.');
    END IF;

    IF v_booking.status = 'cancelled' THEN
        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_RECEIVED_FOR_CANCELLED_BOOKING',
            'booking',
            p_order_id,
            jsonb_build_object('paid_amount', p_amount, 'payment_id', p_payment_id, 'status_code', p_status_code)
        );
        RETURN jsonb_build_object('success', false, 'reason', 'already_cancelled', 'message', 'Booking has already been cancelled. Payment noted for manual refund processing.');
    END IF;

    IF v_booking.status = 'boarded' THEN
        RETURN jsonb_build_object('success', true, 'status', 'already_boarded', 'message', 'Booking already boarded');
    END IF;

    IF p_status_code = '2' THEN
        IF v_booking.seats IS NOT NULL AND array_length(v_booking.seats, 1) > 0 THEN
            v_seat_confirm_res := public.confirm_booking_seats_atomic(
                v_booking.trip_id,
                v_booking.seats,
                p_order_id,
                COALESCE(v_booking.user_id::text, 'guest')
            );

            IF NOT (v_seat_confirm_res->>'success')::BOOLEAN THEN
                RETURN jsonb_build_object('success', false, 'reason', 'seat_confirmation_failed', 'details', v_seat_confirm_res);
            END IF;
        END IF;

        UPDATE public.bookings
        SET status = 'confirmed',
            payment_id = v_effective_payment_id,
            fares = COALESCE(fares, '{}'::jsonb) || jsonb_build_object('settlementMode', v_safe_settlement),
            updated_at = NOW()
        WHERE id = p_order_id;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, settlement_mode, merchant_id, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'completed', 'payhere', v_safe_settlement, p_merchant_id, p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'completed',
            amount = p_amount,
            currency = p_currency,
            settlement_mode = v_safe_settlement,
            merchant_id = COALESCE(p_merchant_id, public.payments.merchant_id),
            updated_at = NOW(),
            raw_payload = p_raw_payload;

        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_CONFIRMED',
            'booking',
            p_order_id,
            jsonb_build_object('amount', p_amount, 'payment_id', v_effective_payment_id, 'settlement_mode', v_safe_settlement, 'merchant_id', p_merchant_id)
        );

        RETURN jsonb_build_object('success', true, 'status', 'confirmed', 'message', 'Payment confirmed and seats allocated permanently');

    ELSIF p_status_code = '0' THEN
        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, settlement_mode, merchant_id, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'pending', 'payhere', v_safe_settlement, p_merchant_id, p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'pending',
            settlement_mode = v_safe_settlement,
            merchant_id = COALESCE(p_merchant_id, public.payments.merchant_id),
            updated_at = NOW(),
            raw_payload = p_raw_payload;

        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_PENDING_AUTHORIZATION',
            'booking',
            p_order_id,
            jsonb_build_object('status_code', p_status_code, 'amount', p_amount)
        );

        RETURN jsonb_build_object('success', true, 'status', 'pending', 'message', 'Payment authorization is pending confirmation.');

    ELSE
        IF v_booking.status = 'pending' THEN
            UPDATE public.bookings
            SET status = 'payment_failed',
                updated_at = NOW()
            WHERE id = p_order_id;
        END IF;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, settlement_mode, merchant_id, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'failed', 'payhere', v_safe_settlement, p_merchant_id, p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'failed',
            settlement_mode = v_safe_settlement,
            merchant_id = COALESCE(p_merchant_id, public.payments.merchant_id),
            updated_at = NOW(),
            raw_payload = p_raw_payload;

        DELETE FROM public.seat_locks
        WHERE trip_id = v_booking.trip_id
          AND booking_id = p_order_id
          AND status = 'locked';

        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_FAILED',
            'booking',
            p_order_id,
            jsonb_build_object('status_code', p_status_code, 'amount', p_amount)
        );

        RETURN jsonb_build_object('success', false, 'status', 'payment_failed', 'message', 'Payment failed or cancelled');
    END IF;
END;
$$;

DO $$
DECLARE
    fn_record RECORD;
BEGIN
    FOR fn_record IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'process_payment_webhook_atomic'
    LOOP
        -- Drop older 6-argument overload if present so PostgREST resolves uniquely to the 8-arg signature
        IF pg_get_function_identity_arguments(fn_record.sig) NOT LIKE '%p_settlement_mode%' THEN
            EXECUTE format('DROP FUNCTION %s;', fn_record.sig);
        ELSE
            EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn_record.sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_record.sig);
        END IF;
    END LOOP;
END $$;
