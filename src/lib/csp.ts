function getSupabaseOrigins(): { httpsOrigin: string; wssOrigin: string } {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || 'https://yeixbbhqckysjugtelix.supabase.co';
  try {
    const parsed = new URL(raw);
    return {
      httpsOrigin: ` https://${parsed.host}`,
      wssOrigin: ` wss://${parsed.host}`
    };
  } catch {
    return { httpsOrigin: '', wssOrigin: '' };
  }
}

/**
 * Builds strict Content-Security-Policy without wildcard hosts or 'unsafe-inline'.
 * When nonce is supplied (App Router SSR requests), per-request nonces authorize Next.js scripts & styles.
 */
export function buildCspHeader(options: { nonce?: string; isDev?: boolean } = {}): string {
  const { nonce, isDev = false } = options;
  const { httpsOrigin, wssOrigin } = getSupabaseOrigins();

  const scriptSrc = nonce
    ? `'self' 'nonce-${nonce}' 'strict-dynamic' https://www.payhere.lk https://sandbox.payhere.lk${isDev ? " 'unsafe-eval'" : ''}`
    : "'self' https://www.payhere.lk https://sandbox.payhere.lk";

  const styleSrc = nonce
    ? `'self' 'nonce-${nonce}' https://fonts.googleapis.com`
    : "'self' https://fonts.googleapis.com";

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org https://www.payhere.lk https://sandbox.payhere.lk${httpsOrigin}`,
    `connect-src 'self'${httpsOrigin}${wssOrigin} https://www.payhere.lk https://sandbox.payhere.lk https://nominatim.openstreetmap.org`,
    "frame-src 'self' https://www.payhere.lk https://sandbox.payhere.lk",
    "form-action 'self' https://www.payhere.lk https://sandbox.payhere.lk",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "object-src 'none'"
  ];

  if (!isDev) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}
