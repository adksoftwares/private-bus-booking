/**
 * Validates post-authentication redirect query targets so callers can only redirect
 * to same-origin relative routes (prevents phishing/open-redirect via https://, //, or /\).
 */
export function sanitizeRedirectPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  if (trimmed.includes('\\') || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost.invalid');
    if (parsed.origin !== 'http://localhost.invalid') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
