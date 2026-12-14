import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://private-bus-booking.vercel.app').replace(/\/$/, '');
  const locales = ['en', 'ta', 'si'];
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [];
  for (const locale of locales) {
    entries.push(
      {
        url: `${baseUrl}/${locale}`,
        lastModified: now,
        changeFrequency: 'daily',
        priority: locale === 'en' ? 1.0 : 0.9
      },
      {
        url: `${baseUrl}/${locale}/search`,
        lastModified: now,
        changeFrequency: 'hourly',
        priority: 0.8
      }
    );
  }

  return entries;
}
