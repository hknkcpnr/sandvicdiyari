import { getServerSiteSettings } from '@/lib/seoServer';
import { toSafeMetadataBaseUrl } from '@/lib/seoSettings';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const settings = await getServerSiteSettings();
  const origin = toSafeMetadataBaseUrl(settings.seoSiteUrl).origin;

  if (settings.seoAllowIndexing === false) {
    return [];
  }

  return [
    {
      url: `${origin}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
    },
  ];
}
