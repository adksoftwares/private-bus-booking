import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://private-bus-booking.vercel.app').replace(/\/$/, '');
  const lastMod = new Date().toISOString();
  const locales = ['en', 'ta', 'si'];

  const urls = locales
    .flatMap((locale) => [
      `  <url>\n    <loc>${baseUrl}/${locale}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>${locale === 'en' ? '1.0' : '0.9'}</priority>\n  </url>`,
      `  <url>\n    <loc>${baseUrl}/${locale}/search</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>hourly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    ])
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  });
}
