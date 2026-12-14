import crypto from 'crypto';
import { HttpError } from '@/lib/auth-server';

const TICKET_COOKIE_PREFIX = 'lb_ticket_';
const TOKEN_TTL_SECONDS = 86400; // 24 hours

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

function getTicketSigningKey(): Buffer {
  const rawSecret = process.env.GUEST_SESSION_SECRET || process.env.PAYHERE_SECRET || '';
  if (!rawSecret || rawSecret.includes('placeholder')) {
    if (process.env.NODE_ENV === 'production') {
      throw new HttpError(500, 'Server security configuration error: ticket token secret is unavailable.');
    }
    return crypto.createHash('sha256').update('dev-only-lankabus-ticket-cookie-key').digest();
  }
  return crypto.createHmac('sha256', rawSecret).update('lankabus_ticket_cookie_v1').digest();
}

function cookieNameForOrder(orderId: string): string {
  const digest = crypto.createHash('sha256').update(orderId).digest('hex').slice(0, 16);
  return `${TICKET_COOKIE_PREFIX}${digest}`;
}

function signPayload(orderId: string, accessToken: string): string {
  return crypto
    .createHmac('sha256', getTicketSigningKey())
    .update(`${orderId}:${accessToken}`)
    .digest('hex');
}

export function buildTicketTokenCookieHeader(orderId: string, accessToken: string): string {
  const name = cookieNameForOrder(orderId);
  const sig = signPayload(orderId, accessToken);
  const val = `${accessToken}.${sig}`;
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${name}=${encodeURIComponent(val)}`,
    'Path=/',
    `Max-Age=${TOKEN_TTL_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function getVerifiedTicketTokenFromRequest(req: Request, orderId: string): string | null {
  if (!orderId) return null;
  const cookies = parseCookies(req.headers.get('cookie'));
  const raw = cookies[cookieNameForOrder(orderId)];
  if (!raw) return null;
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx === -1) return null;
  const token = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!token || !/^[a-f0-9]{64}$/i.test(sig)) return null;

  const expected = signPayload(orderId, token);
  const providedBuf = Buffer.from(sig.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }
  return token;
}
