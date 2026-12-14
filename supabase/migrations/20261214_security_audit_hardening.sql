-- ==============================================================================
-- SECURITY AUDIT HARDENING MIGRATION (2026-12-14)
-- Fixes:
--   1. Revoke public/anon/authenticated EXECUTE on sensitive SECURITY DEFINER RPCs
--   2. Restrict seat_locks column-level SELECT (hide user_id & booking_id)
--   3. Restrict routes INSERT/UPDATE RLS strictly to Owner/Admin (revoke anon writes)
--   4. Enforce phone-only PII masking inside lookup_booking_atomic
-- ==============================================================================

-- 1. Update lookup_booking_atomic with strict PII masking for phone-only lookups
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
        RETURN jsonb_build_object('success', false, 'reason', 'not_found', 'message', 'Booking #' || v_clean_ref || ' was not found.');
    END IF;

    -- Strong authorization: cryptographic accessToken or authenticated booking owner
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

    -- Secondary authorization: matching passenger mobile phone (limited / masked view only)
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
            'message', 'Access verification required. Please verify with passenger phone number or access token.'
        );
    END IF;

    -- Mask sensitive PII on phone-only lookup without strong account/token proof
    IF v_is_strongly_auth THEN
        v_out_phone := v_booking.passenger_phone;
        v_out_email := v_booking.passenger_email;
        v_out_details := COALESCE(v_booking.passenger_details, '{}'::jsonb);
    ELSE
        IF COALESCE(v_booking.passenger_phone, '') <> '' AND length(v_booking.passenger_phone) >= 6 THEN
            v_out_phone := SUBSTRING(v_booking.passenger_phone FROM 1 FOR 3) || '****' || RIGHT(v_booking.passenger_phone, 3);
        ELSE
            v_out_phone := '***';
        END IF;

        IF COALESCE(v_booking.passenger_email, '') LIKE '%@%' THEN
            v_out_email := SUBSTRING(split_part(v_booking.passenger_email, '@', 1) FROM 1 FOR 1) || '***@' || split_part(v_booking.passenger_email, '@', 2);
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
            'boardedBy', CASE WHEN v_is_strongly_auth THEN v_booking.boarded_by ELSE NULL END,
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

-- 2. Revoke PUBLIC, anon, and authenticated EXECUTE across ALL overloads of the 8 sensitive RPCs
DO $$
DECLARE
    fn_record RECORD;
BEGIN
    FOR fn_record IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN (
              'lock_seats_atomic',
              'unlock_seat_atomic',
              'board_passenger_atomic',
              'create_pending_booking_atomic',
              'confirm_booking_seats_atomic',
              'process_payment_webhook_atomic',
              'cancel_booking_atomic',
              'lookup_booking_atomic'
          )
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn_record.sig);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_record.sig);
    END LOOP;
END $$;

-- Keep safe masked seat availability helper callable publicly
DO $$
DECLARE
    fn_record RECORD;
BEGIN
    FOR fn_record IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'get_trip_seat_availability'
    LOOP
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role;', fn_record.sig);
    END LOOP;
END $$;

-- 3. Restrict direct seat_locks access so user_id & booking_id are NEVER exposed to anon/authenticated
REVOKE ALL ON TABLE public.seat_locks FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, trip_id, seat_id, status, locked_at, expires_at) ON public.seat_locks TO anon, authenticated;
GRANT ALL ON TABLE public.seat_locks TO service_role;

-- 4. Tighten public.routes RLS: only Owners and Admins can insert/update routes
ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read routes" ON public.routes;
DROP POLICY IF EXISTS "Authenticated users insert routes" ON public.routes;
DROP POLICY IF EXISTS "Authenticated users update routes" ON public.routes;
DROP POLICY IF EXISTS "Authenticated users manage routes" ON public.routes;
DROP POLICY IF EXISTS "Owners and Admins insert routes" ON public.routes;
DROP POLICY IF EXISTS "Owners and Admins update routes" ON public.routes;

CREATE POLICY "Public read routes" ON public.routes
    FOR SELECT USING (true);

CREATE POLICY "Owners and Admins insert routes" ON public.routes
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('Owner', 'Admin')
        )
    );

CREATE POLICY "Owners and Admins update routes" ON public.routes
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('Owner', 'Admin')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('Owner', 'Admin')
        )
    );

REVOKE ALL ON TABLE public.routes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.routes TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.routes TO authenticated;
GRANT ALL ON TABLE public.routes TO service_role;
