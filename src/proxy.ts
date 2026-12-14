import { NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

const handleI18nRouting = createMiddleware(routing);

function buildCspHeader(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://www.payhere.lk https://sandbox.payhere.lk${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://*.openstreetmap.org https://www.payhere.lk https://sandbox.payhere.lk https://*.supabase.co",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.payhere.lk https://sandbox.payhere.lk https://nominatim.openstreetmap.org",
    "frame-src 'self' https://www.payhere.lk https://sandbox.payhere.lk",
    "form-action 'self' https://www.payhere.lk https://sandbox.payhere.lk",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "object-src 'none'"
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const cspHeader = buildCspHeader(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const proxiedRequest = new NextRequest(request, { headers: requestHeaders });
  const response = handleI18nRouting(proxiedRequest);
  response.headers.set('Content-Security-Policy', cspHeader);

  return response;
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']
};
