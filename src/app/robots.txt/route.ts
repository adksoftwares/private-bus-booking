import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://private-bus-booking.vercel.app').replace(/\/$/, '');
  const body = [
    'User-Agent: *',
    'Allow: /',
    'Allow: /en',
    'Allow: /ta',
    'Allow: /si',
    'Allow: /en/search',
    'Allow: /ta/search',
    'Allow: /si/search',
    'Disallow: /api/',
    'Disallow: /*/admin',
    'Disallow: /*/owner-onboarding',
    'Disallow: /*/owner/',
    'Disallow: /*/driver/',
    'Disallow: /*/scan',
    'Disallow: /*/gps',
    'Disallow: /*/payment',
    'Disallow: /*/ticket/',
    'Disallow: /*/bookings',
    'Disallow: /*/profile',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    ''
  ].join('\n');

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  });
}
