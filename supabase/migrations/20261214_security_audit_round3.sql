-- ==============================================================================
-- SECURITY AUDIT ROUND 3 HARDENING MIGRATION (2026-12-14)
-- Fixes:
--   1. check_booking_state_transition: Allow confirmed/boarded -> disputed (chargeback)
--   2. process_payment_webhook_atomic: Handle chargeback ('-3') on confirmed/boarded bookings
--      and pending authorization ('0') without failing/releasing seat locks
--   3. lookup_booking_atomic: Eliminate booking reference existence oracle (uniform auth_required)
--   4. handle_new_user: Codify auth.users -> public.profiles trigger with hardened search_path
-- ==============================================================================

-- 1. Allow 'chargeback' in public.payments status check & update booking state machine trigger
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments
    ADD CONSTRAINT payments_status_check
    CHECK (status IN ('pending', 'completed', 'failed', 'refunded', 'chargeback'));

CREATE OR REPLACE FUNCTION public.check_booking_state_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
    IF OLD.status = NEW.status THEN
        RETURN NEW;
    END IF;

    -- Valid transitions:
    -- pending -> confirmed, payment_failed, cancelled
    -- confirmed -> boarded, cancelled, disputed
    -- boarded -> disputed
    -- Terminal states: payment_failed, cancelled, disputed (admin can still resolve disputed -> cancelled)
    IF OLD.status = 'pending' AND NEW.status IN ('confirmed', 'payment_failed', 'cancelled') THEN
        RETURN NEW;
    ELSIF OLD.status = 'confirmed' AND NEW.status IN ('boarded', 'cancelled', 'disputed') THEN
        RETURN NEW;
    ELSIF OLD.status = 'boarded' AND NEW.status = 'disputed' THEN
        RETURN NEW;
    ELSIF OLD.status = 'disputed' AND NEW.status = 'cancelled' THEN
        RETURN NEW;
    ELSE
        RAISE EXCEPTION 'Illegal booking status transition from "%" to "%"', OLD.status, NEW.status
            USING ERRCODE = '23514';
    END IF;
END;
$function$;

-- 2. Hardened process_payment_webhook_atomic (Chargeback '-3' & Pending Auth '0')
CREATE OR REPLACE FUNCTION public.process_payment_webhook_atomic(
    p_order_id TEXT,
    p_payment_id TEXT,
    p_amount NUMERIC(10,2),
    p_currency TEXT,
    p_status_code TEXT,
    p_raw_payload JSONB DEFAULT '{}'::jsonb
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
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'booking_not_found');
    END IF;

    -- Currency check
    IF p_currency <> 'LKR' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'currency_mismatch', 'expected', 'LKR', 'received', p_currency);
    END IF;

    -- Amount check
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

    -- Chargeback ('-3'): Must be processed EVEN if booking is already confirmed or boarded
    IF p_status_code = '-3' THEN
        IF v_booking.status = 'disputed' THEN
            RETURN jsonb_build_object('success', true, 'status', 'already_disputed', 'message', 'Chargeback dispute already recorded');
        END IF;

        IF v_booking.status IN ('confirmed', 'boarded') THEN
            UPDATE public.bookings
            SET status = 'disputed',
                updated_at = NOW()
            WHERE id = p_order_id;

            -- Release un-departed future seat reservations when confirmed ticket is charged back
            IF v_prior_status = 'confirmed' THEN
                DELETE FROM public.seat_locks
                WHERE trip_id = v_booking.trip_id
                  AND booking_id = p_order_id;
            END IF;
        END IF;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'chargeback', 'payhere', p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'chargeback',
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
                'alert_owner', true
            )
        );

        RETURN jsonb_build_object(
            'success', true,
            'status', 'disputed',
            'message', 'Payment chargeback recorded; booking flagged as disputed.'
        );
    END IF;

    -- Idempotency check: Already confirmed (for non-chargeback notifications)
    IF v_booking.status = 'confirmed' THEN
        RETURN jsonb_build_object('success', true, 'status', 'already_confirmed', 'message', 'Booking already confirmed previously');
    END IF;

    -- Already disputed terminal guard
    IF v_booking.status = 'disputed' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'already_disputed', 'status', 'disputed', 'message', 'Booking is currently frozen due to a payment chargeback dispute.');
    END IF;

    -- Terminal state guard: Already cancelled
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

    -- Terminal state guard: Already boarded
    IF v_booking.status = 'boarded' THEN
        RETURN jsonb_build_object('success', true, 'status', 'already_boarded', 'message', 'Booking already boarded');
    END IF;

    -- Status code 2 = Payment Success
    IF p_status_code = '2' THEN
        IF v_booking.seats IS NOT NULL AND array_length(v_booking.seats, 1) > 0 THEN
            v_seat_confirm_res := public.confirm_booking_seats_atomic(
                v_booking.trip_id,
                v_booking.seats,
                p_order_id,
                COALESCE(v_booking.user_id::text, 'guest')
            );

            IF NOT (v_seat_confirm_res->>'success')::BOOLEAN THEN
                RETURN jsonb_build_object(
                    'success', false,
                    'reason', 'seat_confirmation_failed',
                    'details', v_seat_confirm_res
                );
            END IF;
        END IF;

        UPDATE public.bookings
        SET status = 'confirmed',
            payment_id = v_effective_payment_id,
            updated_at = NOW()
        WHERE id = p_order_id;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'completed', 'payhere', p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'completed',
            amount = p_amount,
            currency = p_currency,
            updated_at = NOW(),
            raw_payload = p_raw_payload;

        INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
        VALUES (
            'payhere_webhook',
            'system',
            'PAYMENT_CONFIRMED',
            'booking',
            p_order_id,
            jsonb_build_object('amount', p_amount, 'payment_id', v_effective_payment_id)
        );

        RETURN jsonb_build_object('success', true, 'status', 'confirmed', 'message', 'Payment confirmed and seats allocated permanently');

    -- Status code 0 = Pending Authorization (keep booking pending and preserve held seat_locks)
    ELSIF p_status_code = '0' THEN
        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'pending', 'payhere', p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'pending',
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

    -- Negative failure status codes (-1 cancelled, -2 failed)
    ELSE
        IF v_booking.status = 'pending' THEN
            UPDATE public.bookings
            SET status = 'payment_failed',
                updated_at = NOW()
            WHERE id = p_order_id;
        END IF;

        INSERT INTO public.payments (id, booking_id, order_id, amount, currency, status, provider, raw_payload, created_at, updated_at)
        VALUES (v_effective_payment_id, p_order_id, p_order_id, p_amount, p_currency, 'failed', 'payhere', p_raw_payload, NOW(), NOW())
        ON CONFLICT (order_id)
        DO UPDATE SET
            status = 'failed',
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

-- 3. Uniform response for missing vs unauthorized lookup to eliminate booking reference existence oracle
CREATE OR REPLACE FUNCTION public.lookup_booking_atomic(
    p_reference TEXT,
    p_access_token TEXT DEFAULT NULL,
    p_caller_user_id TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_clean_ref TEXT := TRIM(p_reference);
    v_booking RECORD;
    v_trip RECORD;
    v_is_strongly_auth BOOLEAN := FALSE;
    v_is_phone_auth BOOLEAN := FALSE;
    v_token_hash TEXT;
    v_norm_phone TEXT;
    v_norm_passenger_phone TEXT;
    v_out_phone TEXT;
    v_out_email TEXT;
    v_out_details JSONB;
BEGIN
    IF v_clean_ref IS NULL OR v_clean_ref = '' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'missing_reference', 'message', 'Booking reference or Order ID is required.');
    END IF;

    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = v_clean_ref OR booking_reference = v_clean_ref;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'auth_required',
            'message', 'Booking not found or access verification required. Please check the reference and passenger phone number or access token.'
        );
    END IF;

    IF p_access_token IS NOT NULL AND p_access_token <> '' THEN
        v_token_hash := encode(extensions.digest(p_access_token::bytea, 'sha256'::text), 'hex');
        IF (v_booking.access_token_hash IS NOT NULL AND (v_booking.access_token_hash = v_token_hash OR v_booking.access_token_hash = p_access_token))
           OR (v_booking.access_token IS NOT NULL AND (v_booking.access_token = p_access_token OR v_booking.access_token = v_token_hash)) THEN
            v_is_strongly_auth := TRUE;
        END IF;
    END IF;

    IF NOT v_is_strongly_auth AND p_caller_user_id IS NOT NULL AND v_booking.user_id IS NOT NULL AND p_caller_user_id = v_booking.user_id::text THEN
        v_is_strongly_auth := TRUE;
    END IF;

    IF NOT v_is_strongly_auth AND p_phone IS NOT NULL AND p_phone <> '' THEN
        v_norm_phone := regexp_replace(p_phone, '[^0-9]', '', 'g');
        v_norm_passenger_phone := regexp_replace(COALESCE(v_booking.passenger_phone, ''), '[^0-9]', '', 'g');
        IF v_norm_phone LIKE '94%' AND length(v_norm_phone) >= 11 THEN
            v_norm_phone := '0' || SUBSTRING(v_norm_phone FROM 3);
        ELSIF length(v_norm_phone) = 9 AND NOT v_norm_phone LIKE '0%' THEN
            v_norm_phone := '0' || v_norm_phone;
        END IF;
        IF v_norm_passenger_phone LIKE '94%' AND length(v_norm_passenger_phone) >= 11 THEN
            v_norm_passenger_phone := '0' || SUBSTRING(v_norm_passenger_phone FROM 3);
        ELSIF length(v_norm_passenger_phone) = 9 AND NOT v_norm_passenger_phone LIKE '0%' THEN
            v_norm_passenger_phone := '0' || v_norm_passenger_phone;
        END IF;

        IF v_norm_phone = v_norm_passenger_phone AND length(v_norm_phone) >= 9 THEN
            v_is_phone_auth := TRUE;
        END IF;
    END IF;

    IF NOT v_is_strongly_auth AND NOT v_is_phone_auth THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'auth_required',
            'message', 'Booking not found or access verification required. Please check the reference and passenger phone number or access token.'
        );
    END IF;

    IF v_is_strongly_auth THEN
        v_out_phone := v_booking.passenger_phone;
        v_out_email := v_booking.passenger_email;
        v_out_details := COALESCE(v_booking.passenger_details, '{}'::jsonb);
    ELSE
        IF COALESCE(v_booking.passenger_phone, '') <> '' AND length(v_booking.passenger_phone) >= 6 THEN
            v_out_phone := SUBSTRING(v_booking.passenger_phone FROM 1 FOR 3) || '****' || RIGHT(v_booking.passenger_phone, 3);
        ELSE
            v_out_phone := '****';
        END IF;

        IF COALESCE(v_booking.passenger_email, '') <> '' AND POSITION('@' IN v_booking.passenger_email) > 1 THEN
            v_out_email := SUBSTRING(v_booking.passenger_email FROM 1 FOR 1) || '***@' || SPLIT_PART(v_booking.passenger_email, '@', 2);
        ELSE
            v_out_email := NULL;
        END IF;

        v_out_details := jsonb_build_object(
            'name', v_booking.passenger_name,
            'phone', v_out_phone,
            'email', COALESCE(v_out_email, '')
        );
    END IF;

    SELECT * INTO v_trip FROM public.trips WHERE id = v_booking.trip_id;

    RETURN jsonb_build_object(
        'success', true,
        'authMethod', CASE WHEN v_is_strongly_auth THEN 'strong' ELSE 'phone_only' END,
        'booking', jsonb_build_object(
            'id', v_booking.id,
            'bookingReference', v_booking.booking_reference,
            'cCode', CASE WHEN v_is_strongly_auth THEN v_booking.c_code ELSE NULL END,
            'accessToken', '',
            'bookingType', v_booking.booking_type,
            'tripId', v_booking.trip_id,
            'userId', CASE WHEN v_is_strongly_auth THEN v_booking.user_id ELSE NULL END,
            'ownerId', v_booking.owner_id,
            'passengerName', v_booking.passenger_name,
            'passengerPhone', v_out_phone,
            'passengerEmail', v_out_email,
            'passengerDetails', v_out_details,
            'seats', to_jsonb(v_booking.seats),
            'totalAmount', v_booking.total_amount,
            'fares', v_booking.fares,
            'status', v_booking.status,
            'boarded', v_booking.boarded,
            'boardedAt', CASE WHEN v_booking.boarded_at IS NOT NULL THEN EXTRACT(EPOCH FROM v_booking.boarded_at) * 1000 ELSE NULL END,
            'boardedBy', v_booking.boarded_by,
            'paymentId', CASE WHEN v_is_strongly_auth THEN v_booking.payment_id ELSE NULL END,
            'refundId', v_booking.refund_id,
            'tripSnapshot', COALESCE(to_jsonb(v_booking.trip_snapshot), '{}'::jsonb),
            'createdAt', EXTRACT(EPOCH FROM v_booking.created_at) * 1000
        ),
        'trip', CASE WHEN v_trip.id IS NOT NULL THEN jsonb_build_object(
            'id', v_trip.id,
            'busId', v_trip.bus_id,
            'ownerId', v_trip.owner_id,
            'routeId', v_trip.route_id,
            'routeSnapshot', v_trip.route_snapshot,
            'busSnapshot', v_trip.bus_snapshot,
            'departureDate', v_trip.departure_date,
            'departureTime', v_trip.departure_time,
            'arrivalTime', v_trip.arrival_time,
            'duration', v_trip.duration,
            'baseFare', v_trip.base_fare,
            'farePerSeat', v_trip.fare_per_seat,
            'operatorName', v_trip.operator_name,
            'status', v_trip.status
        ) ELSE COALESCE(to_jsonb(v_booking.trip_snapshot), '{}'::jsonb) END
    );
END;
$$;

-- 4. Codify auth.users -> public.profiles trigger safely in migrations
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.profiles (id, name, email, role)
    VALUES (
        new.id,
        COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Passenger'),
        new.email,
        'Passenger'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- Re-enforce strict service_role EXECUTE privileges on updated SECURITY DEFINER RPCs
DO $$
DECLARE
    fn_record RECORD;
BEGIN
    FOR fn_record IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN ('process_payment_webhook_atomic', 'lookup_booking_atomic')
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn_record.sig);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_record.sig);
    END LOOP;
END $$;
