import { rawPrisma } from '@/lib/prisma';
import { getCachedAdminSettings, setCachedAdminSettings } from '@/lib/productCache';
import { DEFAULT_SEO_SETTINGS, normalizeSeoSettings } from '@/lib/seoSettings';

const SETTING_KEY = 'admin_system_settings';

/**
 * Sunucu tarafında (generateMetadata, robots.js, sitemap.js, layout JSON-LD)
 * güncel SEO ve işletme ayarlarını önbellekli olarak okur.
 */
export async function getServerSiteSettings() {
  try {
    const cached = getCachedAdminSettings();
    if (cached && typeof cached === 'object') {
      return {
        ...cached,
        ...normalizeSeoSettings(cached),
      };
    }

    if (rawPrisma && rawPrisma.systemSetting) {
      const rec = await rawPrisma.systemSetting.findUnique({
        where: { key: SETTING_KEY },
      });
      if (rec?.value && typeof rec.value === 'object') {
        const merged = {
          ...DEFAULT_SEO_SETTINGS,
          ...rec.value,
          ...normalizeSeoSettings(rec.value),
        };
        setCachedAdminSettings(merged);
        return merged;
      }
    }
  } catch {
    // Veritabanı erişilemezse güvenli varsayılan SEO değerleriyle devam et
  }

  return {
    ...DEFAULT_SEO_SETTINGS,
    storeName: 'Sandviç Diyarı',
    storeAddress: 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR',
    storePhone: '0232 856 81 21 / 0552 104 55 35',
    legalBusinessTitle: 'Sandviç Diyarı',
    legalTaxOffice: 'Torbalı Vergi Dairesi',
    legalTaxNumber: '',
    legalMersisNumber: '',
    legalEmail: 'aykuttkanal@gmail.com',
  };
}
