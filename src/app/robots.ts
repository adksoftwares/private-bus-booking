import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://private-bus-booking.vercel.app';

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/en', '/ta', '/si', '/en/search', '/ta/search', '/si/search'],
        disallow: [
          '/api/',
          '/*/admin',
          '/*/owner/',
          '/*/driver/',
          '/*/scan',
          '/*/gps',
          '/*/payment',
          '/*/ticket/',
          '/*/bookings',
          '/*/profile'
        ]
      }
    ],
    sitemap: `${baseUrl.replace(/\/$/, '')}/sitemap.xml`
  };
}
