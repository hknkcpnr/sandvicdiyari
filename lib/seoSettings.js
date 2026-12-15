export const DEFAULT_SEO_SETTINGS = {
  seoSiteUrl: 'https://sandvicdiyarı.com.tr',
  seoSiteName: 'Sandviç Diyarı Torbalı',
  seoTitle: 'Sandviç Diyarı Torbalı | Maxi Karışık, Kasap Köfte & Gece 03:00 Paket Servis',
  seoTitleTemplate: '%s | Sandviç Diyarı Torbalı',
  seoDescription:
    "İzmir Torbalı'da gece 03:00'e kadar kapınıza sıcak paket servis! Özel ekmekli Maxi Karışık, Kasap Köfte, Megzi Dürüm, Ayvalık Tostu ve avantajlı menüler.",
  seoKeywords:
    'sandviç diyarı, torbalı sandviç, torbalı paket servis, gece açık yemek torbalı, maxi karışık, kasap köfte, ayvalık tostu, izmir torbalı yemek siparişi',
  seoOgTitle: 'Sandviç Diyarı Torbalı | Gece 03:00 Sıcak Paket Servis',
  seoOgDescription:
    "İzmir Torbalı içi kapıya sıcak teslimat. Maxi Karışık, Kasap Köfte, Megzi Dürüm, Ayvalık Tostu ve avantajlı menüler.",
  seoOgImage: '/images/hero_banner.jpg',
  seoTwitterHandle: '',
  seoAllowIndexing: true,
  seoGoogleVerification: 'P2rtptUT73X6BW6EGWm9VlB2ubAXP7uNEmKScZ-wGF8',
  seoYandexVerification: '',
  seoBusinessType: 'FastFoodRestaurant',
  seoPriceRange: '₺₺',
  seoServesCuisine: 'Türk Mutfağı, Sandviç, Burger, Tost, Fast Food',
  seoOpeningHours: 'Mo-Su 10:00-03:00',
  seoSameAs: '',
};

export const SEO_SETTING_KEYS = Object.keys(DEFAULT_SEO_SETTINGS);

function cleanStr(value, fallback, maxLen = 300) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[<>]/g, '').trim();
  return trimmed.slice(0, maxLen);
}

export function normalizeSeoSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};

  let seoSiteUrl = cleanStr(src.seoSiteUrl, DEFAULT_SEO_SETTINGS.seoSiteUrl, 200);
  if (!seoSiteUrl) {
    seoSiteUrl = DEFAULT_SEO_SETTINGS.seoSiteUrl;
  } else if (!/^https?:\/\//i.test(seoSiteUrl)) {
    seoSiteUrl = `https://${seoSiteUrl}`;
  }
  seoSiteUrl = seoSiteUrl.replace(/\/+$/, '');

  const rawBusinessType = cleanStr(
    src.seoBusinessType,
    DEFAULT_SEO_SETTINGS.seoBusinessType,
    40
  );
  const allowedBusinessTypes = ['FastFoodRestaurant', 'Restaurant', 'FoodEstablishment'];
  const seoBusinessType = allowedBusinessTypes.includes(rawBusinessType)
    ? rawBusinessType
    : DEFAULT_SEO_SETTINGS.seoBusinessType;

  const rawPriceRange = cleanStr(src.seoPriceRange, DEFAULT_SEO_SETTINGS.seoPriceRange, 10);
  const seoPriceRange = ['₺', '₺₺', '₺₺₺'].includes(rawPriceRange)
    ? rawPriceRange
    : DEFAULT_SEO_SETTINGS.seoPriceRange;

  let seoOgImage = cleanStr(src.seoOgImage, DEFAULT_SEO_SETTINGS.seoOgImage, 300);
  if (!seoOgImage || !/^(\/|https?:\/\/)/i.test(seoOgImage)) {
    seoOgImage = DEFAULT_SEO_SETTINGS.seoOgImage;
  }

  return {
    seoSiteUrl,
    seoSiteName: cleanStr(src.seoSiteName, DEFAULT_SEO_SETTINGS.seoSiteName, 120) || DEFAULT_SEO_SETTINGS.seoSiteName,
    seoTitle: cleanStr(src.seoTitle, DEFAULT_SEO_SETTINGS.seoTitle, 140) || DEFAULT_SEO_SETTINGS.seoTitle,
    seoTitleTemplate:
      cleanStr(src.seoTitleTemplate, DEFAULT_SEO_SETTINGS.seoTitleTemplate, 100) ||
      DEFAULT_SEO_SETTINGS.seoTitleTemplate,
    seoDescription:
      cleanStr(src.seoDescription, DEFAULT_SEO_SETTINGS.seoDescription, 320) ||
      DEFAULT_SEO_SETTINGS.seoDescription,
    seoKeywords: cleanStr(src.seoKeywords, DEFAULT_SEO_SETTINGS.seoKeywords, 500),
    seoOgTitle: cleanStr(src.seoOgTitle, '', 140),
    seoOgDescription: cleanStr(src.seoOgDescription, '', 320),
    seoOgImage,
    seoTwitterHandle: cleanStr(src.seoTwitterHandle, '', 60),
    seoAllowIndexing:
      typeof src.seoAllowIndexing === 'boolean'
        ? src.seoAllowIndexing
        : DEFAULT_SEO_SETTINGS.seoAllowIndexing,
    seoGoogleVerification:
      cleanStr(src.seoGoogleVerification, DEFAULT_SEO_SETTINGS.seoGoogleVerification, 120) ||
      DEFAULT_SEO_SETTINGS.seoGoogleVerification,
    seoYandexVerification: cleanStr(src.seoYandexVerification, '', 120),
    seoBusinessType,
    seoPriceRange,
    seoServesCuisine:
      cleanStr(src.seoServesCuisine, DEFAULT_SEO_SETTINGS.seoServesCuisine, 200) ||
      DEFAULT_SEO_SETTINGS.seoServesCuisine,
    seoOpeningHours:
      cleanStr(src.seoOpeningHours, DEFAULT_SEO_SETTINGS.seoOpeningHours, 100) ||
      DEFAULT_SEO_SETTINGS.seoOpeningHours,
    seoSameAs: cleanStr(src.seoSameAs, '', 600),
  };
}

export function toSafeMetadataBaseUrl(rawUrl) {
  try {
    return new URL(rawUrl || DEFAULT_SEO_SETTINGS.seoSiteUrl);
  } catch {
    return new URL('https://xn--sandvicdiyar-d5b.com.tr');
  }
}

export function buildRestaurantJsonLd(seoInput = {}, storeSettings = {}) {
  const seo = normalizeSeoSettings(seoInput);
  const baseUrl = toSafeMetadataBaseUrl(seo.seoSiteUrl).origin;
  const imageUrl = /^https?:\/\//i.test(seo.seoOgImage)
    ? seo.seoOgImage
    : `${baseUrl}${seo.seoOgImage.startsWith('/') ? '' : '/'}${seo.seoOgImage}`;

  const storeName = String(storeSettings?.storeName || seo.seoSiteName || 'Sandviç Diyarı').trim();
  const storeAddress = String(
    storeSettings?.storeAddress || 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR'
  ).trim();
  const storePhone = String(
    storeSettings?.storePhone || '0232 856 81 21'
  ).trim();

  const sameAsList = String(seo.seoSameAs || '')
    .split(/[\n,]+/)
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));

  const cuisineList = String(seo.seoServesCuisine || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  const lat = Number(storeSettings?.storeLat);
  const lng = Number(storeSettings?.storeLng);

  return {
    '@context': 'https://schema.org',
    '@type': seo.seoBusinessType || 'FastFoodRestaurant',
    '@id': `${baseUrl}/#restaurant`,
    name: storeName,
    description: seo.seoDescription,
    url: baseUrl,
    image: imageUrl,
    telephone: storePhone,
    priceRange: seo.seoPriceRange || '₺₺',
    servesCuisine: cuisineList.length > 0 ? cuisineList : ['Sandviç', 'Fast Food'],
    address: {
      '@type': 'PostalAddress',
      streetAddress: storeAddress,
      addressLocality: 'Torbalı',
      addressRegion: 'İzmir',
      addressCountry: 'TR',
    },
    ...(Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: lat,
            longitude: lng,
          },
        }
      : {}),
    openingHours: seo.seoOpeningHours || 'Mo-Su 10:00-03:00',
    areaServed: {
      '@type': 'City',
      name: 'Torbalı, İzmir',
    },
    acceptsReservations: false,
    ...(sameAsList.length > 0 ? { sameAs: sameAsList } : {}),
  };
}
