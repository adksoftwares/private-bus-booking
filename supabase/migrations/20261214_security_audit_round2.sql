-- ==============================================================================
-- SECURITY AUDIT ROUND 2 HARDENING MIGRATION (2026-12-14)
-- Fixes:
--   1. cancel_booking_atomic: Block refund payouts for unpaid (pending/payment_failed) bookings
--   2. board_passenger_atomic: Require active staff.status = 'active' on assignments
--   3. staff_invites: Explicit invite & consent workflow for existing accounts
-- ==============================================================================

-- 1. Hardened cancel_booking_atomic (rejects refund payout unless paid & confirmed)
CREATE OR REPLACE FUNCTION public.cancel_booking_atomic(
    p_booking_id TEXT,
    p_caller_id TEXT,
    p_access_token_hash TEXT,
    p_is_admin BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_booking RECORD;
    v_departure_date TEXT;
    v_departure_time TEXT;
    v_departure_dt TIMESTAMPTZ;
    v_diff_hours NUMERIC;
    v_refund_percentage INTEGER := 0;
    v_original_amount NUMERIC(10,2);
    v_refund_amount NUMERIC(10,2);
    v_refund_id TEXT;
    v_is_authorized BOOLEAN := FALSE;
    v_is_paid_confirmed BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'not_found', 'message', 'Booking not found');
    END IF;

    IF v_booking.status = 'cancelled' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'already_cancelled', 'message', 'This booking has already been cancelled.');
    END IF;

    IF v_booking.status = 'boarded' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'already_boarded', 'message', 'Cannot cancel a journey after passenger has boarded.');
    END IF;

    -- Strict Authorization Check
    IF p_is_admin = TRUE THEN
        v_is_authorized := TRUE;
    ELSIF v_booking.user_id IS NOT NULL AND p_caller_id IS NOT NULL AND v_booking.user_id::text = p_caller_id THEN
        v_is_authorized := TRUE;
    ELSIF p_access_token_hash IS NOT NULL AND (
        (v_booking.access_token_hash IS NOT NULL AND v_booking.access_token_hash = p_access_token_hash) OR
        (v_booking.access_token_hash IS NOT NULL AND v_booking.access_token_hash = encode(extensions.digest(p_access_token_hash::bytea, 'sha256'::text), 'hex')) OR
        (v_booking.access_token IS NOT NULL AND v_booking.access_token = p_access_token_hash)
    ) THEN
        v_is_authorized := TRUE;
    END IF;

    IF NOT v_is_authorized THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'unauthorized',
            'message', 'Unauthorized: You are not authorized to cancel this booking.'
        );
    END IF;

    -- Only payment-verified 'confirmed' bookings with a real payment_id qualify for refunds!
    v_is_paid_confirmed := (v_booking.status = 'confirmed' AND COALESCE(v_booking.payment_id, '') <> '');
    v_original_amount := v_booking.total_amount;

    IF v_is_paid_confirmed THEN
        v_departure_date := v_booking.trip_snapshot->>'departureDate';
        v_departure_time := v_booking.trip_snapshot->>'departureTime';

        IF v_departure_date IS NOT NULL AND v_departure_time IS NOT NULL THEN
            BEGIN
                v_departure_dt := (v_departure_date || ' ' || v_departure_time || '+05:30')::TIMESTAMPTZ;
                v_diff_hours := EXTRACT(EPOCH FROM (v_departure_dt - NOW())) / 3600.0;

                IF v_diff_hours > 24.0 THEN
                    v_refund_percentage := 100;
                ELSIF v_diff_hours >= 12.0 THEN
                    v_refund_percentage := 50;
                ELSE
                    v_refund_percentage := 0;
                END IF;
            EXCEPTION
                WHEN OTHERS THEN
                    v_refund_percentage := 0;
            END;
        END IF;

        v_refund_amount := ROUND(((v_original_amount * v_refund_percentage) / 100.0), 2);
    ELSE
        -- Unpaid pending or payment_failed reservation: 0 refund
        v_refund_percentage := 0;
        v_refund_amount := 0;
    END IF;

    v_refund_id := 'RF-' || gen_random_uuid();

    -- Update Booking
    UPDATE public.bookings
    SET status = 'cancelled',
        refund_id = v_refund_id,
        cancelled_at = NOW(),
        updated_at = NOW()
    WHERE id = p_booking_id;

    -- Insert Refund audit record
    INSERT INTO public.refunds (id, booking_id, user_id, original_amount, refund_amount, refund_percentage, status, reason, created_at)
    VALUES (
        v_refund_id,
        p_booking_id,
        v_booking.user_id::text,
        v_original_amount,
        v_refund_amount,
        v_refund_percentage,
        CASE WHEN v_refund_amount > 0 THEN 'pending_payout' ELSE 'no_refund' END,
        CASE WHEN v_is_paid_confirmed THEN 'Passenger cancellation refund calculation' ELSE 'Unpaid reservation cancelled (0 LKR refund)' END,
        NOW()
    );

    -- Free seat locks
    DELETE FROM public.seat_locks
    WHERE trip_id = v_booking.trip_id
      AND booking_id = p_booking_id;

    -- Audit Log
    INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
    VALUES (
        COALESCE(p_caller_id, 'guest'),
        CASE WHEN p_is_admin THEN 'admin' WHEN p_caller_id IS NOT NULL THEN 'passenger' ELSE 'guest' END,
        'BOOKING_CANCELLED',
        'booking',
        p_booking_id,
        jsonb_build_object(
            'paid_confirmed', v_is_paid_confirmed,
            'prior_status', v_booking.status,
            'refund_percentage', v_refund_percentage,
            'refund_amount', v_refund_amount,
            'hours_before_departure', v_diff_hours,
            'refund_id', v_refund_id
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'status', 'cancelled',
        'refund_percentage', v_refund_percentage,
        'refund_amount', v_refund_amount,
        'refund_id', v_refund_id,
        'message', CASE
            WHEN NOT v_is_paid_confirmed THEN 'Unpaid reservation cancelled (no refund applicable).'
            WHEN v_refund_amount > 0 THEN 'Booking cancelled successfully. Eligible for refund.'
            ELSE 'Booking cancelled. No refund available within 12 hours of departure.'
        END
    );
END;
$$;

-- 2. Hardened board_passenger_atomic (require staff.status = 'active' on assignments)
CREATE OR REPLACE FUNCTION public.board_passenger_atomic(
    p_booking_id TEXT,
    p_conductor_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_booking RECORD;
    v_profile RECORD;
    v_assignment RECORD;
    v_owner RECORD;
    v_is_authorized BOOLEAN := FALSE;
BEGIN
    SELECT * INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'reason', 'not_found', 'message', 'Booking not found');
    END IF;

    IF p_conductor_id IS NOT NULL AND p_conductor_id <> '' THEN
        IF v_booking.owner_id::text = p_conductor_id THEN
            SELECT status INTO v_owner FROM public.owners WHERE id = v_booking.owner_id;
            IF FOUND AND v_owner.status = 'active' THEN
                v_is_authorized := TRUE;
            END IF;
        ELSE
            SELECT * INTO v_profile FROM public.profiles WHERE id::text = p_conductor_id;
            IF FOUND AND v_profile.role = 'Admin' THEN
                v_is_authorized := TRUE;
            ELSE
                SELECT sta.id INTO v_assignment
                FROM public.staff_trip_assignments sta
                JOIN public.staff s ON s.id = sta.staff_id
                WHERE sta.trip_id = v_booking.trip_id
                  AND sta.staff_id::text = p_conductor_id
                  AND s.status = 'active';

                IF FOUND THEN
                    v_is_authorized := TRUE;
                END IF;
            END IF;
        END IF;
    END IF;

    IF NOT v_is_authorized THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'unauthorized_staff',
            'message', 'Active staff assignment is required for this trip schedule.'
        );
    END IF;

    IF v_booking.status = 'cancelled' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'cancelled', 'message', 'Ticket was cancelled and refunded.');
    END IF;

    IF v_booking.status <> 'confirmed' AND v_booking.status <> 'boarded' THEN
        RETURN jsonb_build_object('success', false, 'reason', 'unconfirmed', 'message', 'Ticket is unpaid or pending confirmation.');
    END IF;

    IF v_booking.boarded = TRUE THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'already_boarded',
            'message', 'Passenger has already boarded this bus.',
            'boarded_at', v_booking.boarded_at,
            'boarded_by', v_booking.boarded_by
        );
    END IF;

    UPDATE public.bookings
    SET boarded = TRUE,
        boarded_at = NOW(),
        boarded_by = p_conductor_id,
        status = 'boarded',
        updated_at = NOW()
    WHERE id = p_booking_id;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, resource_type, resource_id, metadata)
    VALUES (
        p_conductor_id,
        'conductor',
        'PASSENGER_BOARDED',
        'booking',
        p_booking_id,
        jsonb_build_object('trip_id', v_booking.trip_id, 'seats', v_booking.seats)
    );

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Passenger successfully boarded',
        'boarded_at', NOW()
    );
END;
$$;

-- Re-enforce strict service_role EXECUTE privileges on updated functions
DO $$
DECLARE
    fn_record RECORD;
BEGIN
    FOR fn_record IN
        SELECT p.oid::regprocedure AS sig
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN ('cancel_booking_atomic', 'board_passenger_atomic')
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', fn_record.sig);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_record.sig);
    END LOOP;
END $$;

-- 3. Staff Invitations table (explicit consent required before existing user becomes Conductor/Driver)
CREATE TABLE IF NOT EXISTS public.staff_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.owners(id) ON DELETE CASCADE,
    target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    role TEXT NOT NULL CHECK (role IN ('Conductor', 'Driver')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ,
    CONSTRAINT uq_staff_invite_owner_user UNIQUE (owner_id, target_user_id)
);

ALTER TABLE public.staff_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own staff invites" ON public.staff_invites;
CREATE POLICY "Users view own staff invites" ON public.staff_invites
    FOR SELECT TO authenticated
    USING (target_user_id = auth.uid() OR owner_id = auth.uid());

REVOKE ALL ON TABLE public.staff_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_invites TO authenticated;
GRANT ALL ON TABLE public.staff_invites TO service_role;
