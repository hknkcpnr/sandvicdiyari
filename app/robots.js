import { getServerSiteSettings } from '@/lib/seoServer';
import { toSafeMetadataBaseUrl } from '@/lib/seoSettings';

export const dynamic = 'force-dynamic';

export default async function robots() {
  const settings = await getServerSiteSettings();
  const origin = toSafeMetadataBaseUrl(settings.seoSiteUrl).origin;
  const allowIndex = settings.seoAllowIndexing !== false;

  if (!allowIndex) {
    return {
      rules: [
        {
          userAgent: '*',
          disallow: '/',
        },
      ],
      host: origin,
    };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/panel', '/yonetici', '/kurye', '/api/'],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
