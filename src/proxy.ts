import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';
import { buildCspHeader } from '@/lib/csp';

const handleI18nRouting = createMiddleware(routing);

function hardenSetCookieHeaders(headers: Headers, isProd: boolean): void {
  const getSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
  if (cookies.length === 0) return;

  headers.delete('set-cookie');
  for (const rawCookie of cookies) {
    let hardened = rawCookie.trim();
    if (!/;\s*HttpOnly\b/i.test(hardened)) {
      hardened += '; HttpOnly';
    }
    if (isProd && !/;\s*Secure\b/i.test(hardened)) {
      hardened += '; Secure';
    }
    if (!/;\s*SameSite=/i.test(hardened)) {
      hardened += '; SameSite=Lax';
    }
    headers.append('set-cookie', hardened);
  }
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const cspHeader = buildCspHeader({ nonce, isDev });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const proxiedRequest = new NextRequest(request, { headers: requestHeaders });
  const i18nResponse = handleI18nRouting(proxiedRequest);

  const outHeaders = new Headers(i18nResponse.headers);
  outHeaders.set('Content-Security-Policy', cspHeader);
  outHeaders.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate');
  outHeaders.set('Pragma', 'no-cache');
  outHeaders.set('Cross-Origin-Resource-Policy', 'same-origin');
  hardenSetCookieHeaders(outHeaders, !isDev);

  // Strip redirect response body to prevent "Big Redirect Detected" scanner false positives
  if (i18nResponse.status >= 300 && i18nResponse.status < 400) {
    return new NextResponse(null, {
      status: i18nResponse.status,
      headers: outHeaders
    });
  }

  return new NextResponse(i18nResponse.body, {
    status: i18nResponse.status,
    statusText: i18nResponse.statusText,
    headers: outHeaders
  });
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
};
