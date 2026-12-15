-- ==============================================================================
-- LAST-MINUTE SEAT FILLING (2-3 HOURS BEFORE DEPARTURE)
-- Automatically sells unsold seats within the pre-departure window at a lower
-- platform commission (2% vs standard 5%) and optional passenger discount.
-- ==============================================================================

ALTER TABLE public.trips
    ADD COLUMN IF NOT EXISTS last_minute_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS last_minute_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 15.00,
    ADD COLUMN IF NOT EXISTS last_minute_window_minutes INTEGER NOT NULL DEFAULT 180,
    ADD COLUMN IF NOT EXISTS last_minute_commission_rate NUMERIC(5,4) NOT NULL DEFAULT 0.0200;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'trips_last_minute_discount_pct_check'
    ) THEN
        ALTER TABLE public.trips
            ADD CONSTRAINT trips_last_minute_discount_pct_check
            CHECK (last_minute_discount_pct >= 0 AND last_minute_discount_pct <= 50);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'trips_last_minute_window_minutes_check'
    ) THEN
        ALTER TABLE public.trips
            ADD CONSTRAINT trips_last_minute_window_minutes_check
            CHECK (last_minute_window_minutes >= 60 AND last_minute_window_minutes <= 240);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'trips_last_minute_commission_rate_check'
    ) THEN
        ALTER TABLE public.trips
            ADD CONSTRAINT trips_last_minute_commission_rate_check
            CHECK (last_minute_commission_rate >= 0 AND last_minute_commission_rate <= 0.05);
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_pending_booking_atomic(
    p_order_id TEXT,
    p_booking_reference TEXT,
    p_access_token_hash TEXT,
    p_booking_type TEXT,
    p_trip_id TEXT,
    p_user_id TEXT DEFAULT NULL,
    p_passenger_name TEXT DEFAULT NULL,
    p_passenger_phone TEXT DEFAULT NULL,
    p_passenger_email TEXT DEFAULT NULL,
    p_passenger_details JSONB DEFAULT '{}'::jsonb,
    p_seat_ids TEXT[] DEFAULT '{}',
    p_duration_seconds INTEGER DEFAULT 600,
    p_guest_session_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_trip RECORD;
    v_seat TEXT;
    v_seat_count INTEGER;
    v_base_unit_fare NUMERIC(10,2);
    v_unit_fare NUMERIC(10,2);
    v_original_ticket_amount NUMERIC(10,2);
    v_ticket_amount NUMERIC(10,2);
    v_commission NUMERIC(10,2);
    v_gateway_fee NUMERIC(10,2);
    v_owner_net NUMERIC(10,2);
    v_commission_rate NUMERIC(5,4) := 0.0500;
    v_owner_share_rate NUMERIC(5,4) := 0.9500;
    v_discount_pct NUMERIC(5,2) := 0.00;
    v_is_last_minute BOOLEAN := FALSE;
    v_window_minutes INTEGER := 180;
    v_dep_ts TIMESTAMPTZ := NULL;
    v_minutes_to_dep DOUBLE PRECISION := NULL;
    v_existing_lock RECORD;
    v_now TIMESTAMPTZ := NOW();
    v_expires_at TIMESTAMPTZ := NOW() + (p_duration_seconds || ' seconds')::INTERVAL;
    v_user_uuid UUID := NULL;
    v_effective_user_id TEXT;
    v_sorted_seats TEXT[];
    v_c_code TEXT;
BEGIN
    IF p_user_id IS NOT NULL AND p_user_id <> '' AND p_user_id <> 'null' THEN
        BEGIN
            v_user_uuid := p_user_id::UUID;
        EXCEPTION WHEN OTHERS THEN
            v_user_uuid := NULL;
        END;
    END IF;

    v_seat_count := array_length(p_seat_ids, 1);
    IF v_seat_count IS NULL OR v_seat_count = 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'no_seats_specified', 'message', 'Please select at least one seat.');
    END IF;

    IF v_seat_count > 6 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'max_seats_exceeded', 'message', 'Maximum 6 seats per booking allowed.');
    END IF;

    -- Sort and deduplicate seats for deterministic deadlock-free locking
    SELECT ARRAY_AGG(DISTINCT s ORDER BY s) INTO v_sorted_seats FROM UNNEST(p_seat_ids) AS s;
    IF array_length(v_sorted_seats, 1) <> v_seat_count THEN
        RETURN jsonb_build_object('success', false, 'reason', 'duplicate_seats', 'message', 'Duplicate seat IDs in selection.');
    END IF;

    -- Lock and validate trip
    SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id FOR SHARE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'trip_not_found', 'message', 'Trip schedule not found.');
    END IF;

    IF v_trip.status <> 'scheduled' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'trip_not_bookable', 'message', 'Trip is not available for reservations.');
    END IF;

    v_base_unit_fare := COALESCE(v_trip.fare_per_seat, v_trip.base_fare);
    IF v_base_unit_fare IS NULL OR v_base_unit_fare <= 0 THEN
        RETURN jsonb_build_object('success', false, 'reason', 'invalid_fare', 'message', 'Trip fare is invalid.');
    END IF;

    -- Authoritative Last-Minute Seat Filling Evaluation (Asia/Colombo UTC+05:30)
    IF COALESCE(v_trip.last_minute_enabled, TRUE)
       AND v_trip.departure_date IS NOT NULL
       AND v_trip.departure_time IS NOT NULL
       AND v_trip.departure_time::TEXT ~ '^\d{2}:\d{2}' THEN
        BEGIN
            v_dep_ts := (v_trip.departure_date::TEXT || ' ' || LEFT(v_trip.departure_time::TEXT, 5) || ':00+05:30')::TIMESTAMPTZ;
            v_minutes_to_dep := EXTRACT(EPOCH FROM (v_dep_ts - v_now)) / 60.0;
            v_window_minutes := LEAST(240, GREATEST(60, COALESCE(v_trip.last_minute_window_minutes, 180)));

            IF v_minutes_to_dep > 0 AND v_minutes_to_dep <= v_window_minutes THEN
                v_is_last_minute := TRUE;
                v_discount_pct := LEAST(50.00, GREATEST(0.00, COALESCE(v_trip.last_minute_discount_pct, 15.00)));
                v_commission_rate := LEAST(0.0500, GREATEST(0.0000, COALESCE(v_trip.last_minute_commission_rate, 0.0200)));
                v_owner_share_rate := ROUND((1.0000 - v_commission_rate), 4);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_is_last_minute := FALSE;
        END;
    END IF;

    IF v_is_last_minute THEN
        v_unit_fare := GREATEST(1.00, ROUND((v_base_unit_fare * (100.0 - v_discount_pct) / 100.0), 2));
    ELSE
        v_unit_fare := v_base_unit_fare;
        v_discount_pct := 0.00;
        v_commission_rate := 0.0500;
        v_owner_share_rate := 0.9500;
    END IF;

    v_original_ticket_amount := ROUND((v_seat_count * v_base_unit_fare), 2);
    v_ticket_amount := ROUND((v_seat_count * v_unit_fare), 2);
    v_commission := ROUND((v_ticket_amount * v_commission_rate), 2);
    v_gateway_fee := 0.00;
    v_owner_net := ROUND((v_ticket_amount - v_commission), 2);

    -- Sweep expired locks
    DELETE FROM public.seat_locks
    WHERE trip_id = p_trip_id
      AND status = 'locked'
      AND expires_at < v_now;

    v_effective_user_id := COALESCE(
        v_user_uuid::text,
        NULLIF(p_guest_session_id, ''),
        'gst_' || SUBSTRING(p_access_token_hash, 1, 12)
    );

    -- Verify candidate seats in sorted order
    FOREACH v_seat IN ARRAY v_sorted_seats
    LOOP
        SELECT * INTO v_existing_lock
        FROM public.seat_locks
        WHERE trip_id = p_trip_id AND seat_id = v_seat
        FOR UPDATE;

        IF FOUND THEN
            IF v_existing_lock.status = 'booked' THEN
                RETURN jsonb_build_object('success', false, 'conflicting_seat', v_seat, 'reason', 'already_booked', 'message', 'Seat ' || v_seat || ' is already booked.');
            END IF;

            IF v_existing_lock.status = 'locked'
               AND v_existing_lock.expires_at > v_now
               AND (
                 (v_existing_lock.booking_id IS NOT NULL AND v_existing_lock.booking_id <> p_order_id)
                 OR (v_existing_lock.booking_id IS NULL AND v_existing_lock.user_id <> v_effective_user_id AND (p_guest_session_id IS NULL OR v_existing_lock.user_id <> p_guest_session_id))
               ) THEN
                RETURN jsonb_build_object('success', false, 'conflicting_seat', v_seat, 'reason', 'currently_held', 'message', 'Seat ' || v_seat || ' is currently held by another passenger.');
            END IF;
        END IF;
    END LOOP;

    -- Generate unique 6-digit C-code
    v_c_code := LPAD((nextval('public.booking_c_code_seq'))::TEXT, 6, '0');

    -- Insert Booking Record FIRST so foreign key seat_locks_booking_id_fkey is satisfied
    INSERT INTO public.bookings (
        id,
        booking_reference,
        c_code,
        access_token,
        access_token_hash,
        booking_type,
        trip_id,
        user_id,
        owner_id,
        passenger_name,
        passenger_phone,
        passenger_email,
        passenger_details,
        seats,
        total_amount,
        fares,
        status,
        boarded,
        trip_snapshot,
        created_at,
        updated_at
    ) VALUES (
        p_order_id,
        p_booking_reference,
        v_c_code,
        '',
        p_access_token_hash,
        p_booking_type::booking_type,
        p_trip_id,
        v_user_uuid,
        v_trip.owner_id,
        TRIM(p_passenger_name),
        TRIM(p_passenger_phone),
        NULLIF(TRIM(COALESCE(p_passenger_email, '')), ''),
        p_passenger_details,
        v_sorted_seats,
        v_ticket_amount,
        jsonb_build_object(
            'ticketAmount', v_ticket_amount,
            'originalTicketAmount', v_original_ticket_amount,
            'platformCommission', v_commission,
            'gatewayFee', v_gateway_fee,
            'ownerNetAmount', v_owner_net,
            'commissionRate', v_commission_rate,
            'ownerShareRate', v_owner_share_rate,
            'isLastMinuteDeal', v_is_last_minute,
            'lastMinuteDiscountPct', v_discount_pct
        ),
        'pending',
        FALSE,
        jsonb_build_object(
            'departureDate', v_trip.departure_date,
            'departureTime', v_trip.departure_time,
            'arrivalTime', v_trip.arrival_time,
            'duration', v_trip.duration,
            'routeSnapshot', v_trip.route_snapshot,
            'busSnapshot', v_trip.bus_snapshot,
            'baseFare', v_base_unit_fare,
            'originalFarePerSeat', v_base_unit_fare,
            'farePerSeat', v_unit_fare,
            'ownerId', v_trip.owner_id,
            'operatorName', v_trip.operator_name,
            'isLastMinuteDeal', v_is_last_minute,
            'lastMinuteDiscountPct', v_discount_pct
        ),
        v_now,
        v_now
    );

    -- Acquire or update locks in seat_locks with booking_id = p_order_id
    FOREACH v_seat IN ARRAY v_sorted_seats
    LOOP
        INSERT INTO public.seat_locks (trip_id, seat_id, user_id, booking_id, status, locked_at, expires_at)
        VALUES (p_trip_id, v_seat, v_effective_user_id, p_order_id, 'locked', v_now, v_expires_at)
        ON CONFLICT (trip_id, seat_id)
        DO UPDATE SET
            user_id = v_effective_user_id,
            booking_id = p_order_id,
            status = 'locked',
            locked_at = v_now,
            expires_at = v_expires_at;
    END LOOP;

    -- Audit Log
    INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
    VALUES (
        COALESCE(v_user_uuid::text, 'guest'),
        CASE WHEN v_user_uuid IS NOT NULL THEN 'passenger' ELSE 'guest' END,
        'PENDING_BOOKING_CREATED',
        'booking',
        p_order_id,
        jsonb_build_object(
            'seats', v_sorted_seats,
            'amount', v_ticket_amount,
            'original_amount', v_original_ticket_amount,
            'owner_net', v_owner_net,
            'platform_commission', v_commission,
            'commission_rate', v_commission_rate,
            'is_last_minute', v_is_last_minute,
            'last_minute_discount_pct', v_discount_pct,
            'c_code', v_c_code,
            'expires_at', v_expires_at
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'booking_reference', p_booking_reference,
        'c_code', v_c_code,
        'total_amount', v_ticket_amount,
        'original_total_amount', v_original_ticket_amount,
        'is_last_minute', v_is_last_minute,
        'discount_pct', v_discount_pct,
        'commission_rate', v_commission_rate,
        'seats', v_sorted_seats,
        'expires_at', v_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_pending_booking_atomic FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_pending_booking_atomic TO service_role;
