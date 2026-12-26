import { getServerSiteSettings } from '@/lib/seoServer';
import { toSafeMetadataBaseUrl } from '@/lib/seoSettings';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const settings = await getServerSiteSettings();
  const origin = toSafeMetadataBaseUrl(settings.seoSiteUrl).origin;

  if (settings.seoAllowIndexing === false) {
    return [];
  }

  const now = new Date();

  return [
    {
      url: `${origin}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${origin}/menu`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${origin}/menuler`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${origin}/kampanyalar`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${origin}/hikayemiz`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${origin}/iletisim`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${origin}/kvkk`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.4,
    },
  ];
}
