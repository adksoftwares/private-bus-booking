import crypto from 'crypto';
import { HttpError } from '@/lib/auth-server';

export const GUEST_SESSION_COOKIE = 'lb_guest_sid';
const GUEST_ID_REGEX = /^gst_[a-f0-9]{24,64}$/;
const GUEST_TTL_SECONDS = 86400; // 24 hours

function getHmacKey(): Buffer {
  const rawSecret =
    process.env.GUEST_SESSION_SECRET ||
    process.env.PAYHERE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!rawSecret || rawSecret.includes('placeholder')) {
    if (process.env.NODE_ENV === 'production') {
      throw new HttpError(500, 'Server security configuration error: guest session secret is unavailable.');
    }
    return crypto.createHash('sha256').update('dev-only-lankabus-guest-session-key').digest();
  }

  return crypto.createHmac('sha256', rawSecret).update('lankabus_guest_session_v1').digest();
}

function signGuestId(guestId: string): string {
  return crypto.createHmac('sha256', getHmacKey()).update(guestId).digest('hex');
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

/**
 * Verifies an incoming HMAC-signed HttpOnly guest session cookie.
 * Never trusts client body/query parameters for seat lock ownership.
 */
export function getVerifiedGuestSessionId(req: Request): string | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const rawToken = cookies[GUEST_SESSION_COOKIE];
  if (!rawToken) return null;

  const dotIdx = rawToken.indexOf('.');
  if (dotIdx === -1) return null;

  const guestId = rawToken.slice(0, dotIdx);
  const sigHex = rawToken.slice(dotIdx + 1);

  if (!GUEST_ID_REGEX.test(guestId) || !/^[a-f0-9]{64}$/i.test(sigHex)) {
    return null;
  }

  const expectedSig = signGuestId(guestId);
  const providedBuf = Buffer.from(sigHex.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return guestId;
}

/**
 * Reads the verified HttpOnly guest cookie or mints a fresh HMAC-signed guest ID server-side.
 */
export function getOrCreateGuestSession(req: Request): { guestId: string; setCookieHeader: string | null } {
  const existing = getVerifiedGuestSessionId(req);
  if (existing) {
    return { guestId: existing, setCookieHeader: null };
  }

  const guestId = `gst_${crypto.randomBytes(16).toString('hex')}`;
  const sig = signGuestId(guestId);
  const value = `${guestId}.${sig}`;
  const isProd = process.env.NODE_ENV === 'production';

  const cookieParts = [
    `${GUEST_SESSION_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${GUEST_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (isProd) {
    cookieParts.push('Secure');
  }

  return {
    guestId,
    setCookieHeader: cookieParts.join('; ')
  };
}
