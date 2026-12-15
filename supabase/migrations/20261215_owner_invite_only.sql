-- ==============================================================================
-- INVITE-ONLY BUS OWNER REGISTRATION (SUPER ADMIN PRIVATE ONBOARDING LINKS)
-- Public passengers cannot self-register as Bus Owners without a cryptographic
-- single-use invitation created by the Super Admin.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.owner_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash TEXT NOT NULL UNIQUE,
    operator_name TEXT,
    invited_email TEXT,
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'claimed', 'revoked')),
    claimed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    claimed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owner_invites_status ON public.owner_invites (status, expires_at);

ALTER TABLE public.owner_invites ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.owner_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.owner_invites TO service_role;
