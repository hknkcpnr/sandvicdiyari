// Restaurant operating hours: 10:00 - 03:00 every day
export const MIN_ORDER_AMOUNT = 150;
export const DEFAULT_NEIGHBORHOOD_NAME = 'Torbalı';

export const CLOSED_MESSAGE =
  "Restoranımız saat 03:00 ile 10:00 arasında kapalıdır. Bu saatlerde WhatsApp mesajı ve telefon araması kabul edilmemektedir. Sabah 10:00'da hizmetinizdeyiz!";

// Torbalı'nın tüm mahalle/köyleri (Alfabetik) + varsayılan minimum harcama tutarları
// minAmount: 0 = Ücretsiz / Bölge alt limiti yok (paneldeki Teslimat & Mesafe ayarlarından dinamik değiştirilebilir)
// lat/lng: Bölgenin merkez koordinatı (dükkan sabit koordinatı ile aradaki mesafeyi arka planda ölçmek için)
// approxKm: Harita servisine ulaşılamadığında kullanılacak yedek yaklaşık araç yolu mesafesi (km)
export const TORBALI_NEIGHBORHOODS = [
  { name: '19 Mayıs', minAmount: 1800, estimate: '35-45 dk', approxKm: 8.5, lat: 38.2285, lng: 27.2795 },
  { name: 'Ahmetli', minAmount: 2000, estimate: '40-50 dk', approxKm: 9.5, lat: 38.1180, lng: 27.4310 },
  { name: 'Alpkent', minAmount: 0, estimate: '20-30 dk', approxKm: 2.5, lat: 38.1665, lng: 27.3595 },
  { name: 'Arslanlar', minAmount: 2500, estimate: '40-50 dk', approxKm: 11.5, lat: 38.1085, lng: 27.4480 },
  { name: 'Atalan', minAmount: 2500, estimate: '40-50 dk', approxKm: 13.0, lat: 38.0785, lng: 27.4290 },
  { name: 'Atatürk', minAmount: 0, estimate: '25-35 dk', approxKm: 3.0, lat: 38.1712, lng: 27.3485 },
  { name: 'Ayrancılar', minAmount: 1800, estimate: '35-45 dk', approxKm: 9.5, lat: 38.2345, lng: 27.2845 },
  { name: 'Bahçelievler', minAmount: 1600, estimate: '35-45 dk', approxKm: 8.0, lat: 38.2210, lng: 27.2880 },
  { name: 'Bozköy', minAmount: 5000, estimate: '50-65 dk', approxKm: 20.0, lat: 38.2580, lng: 27.4680 },
  { name: 'Bülbüldere', minAmount: 5000, estimate: '50-65 dk', approxKm: 19.5, lat: 38.0540, lng: 27.2950 },
  { name: 'Cumhuriyet', minAmount: 0, estimate: '25-35 dk', approxKm: 2.5, lat: 38.1492, lng: 27.3510 },
  { name: 'Çakırbeyli', minAmount: 2500, estimate: '40-50 dk', approxKm: 11.5, lat: 38.0820, lng: 27.3420 },
  { name: 'Çamlıca', minAmount: 2500, estimate: '40-50 dk', approxKm: 12.0, lat: 38.2410, lng: 27.4120 },
  { name: 'Çapak', minAmount: 1000, estimate: '30-40 dk', approxKm: 5.5, lat: 38.1320, lng: 27.3260 },
  { name: 'Çaybaşı', minAmount: 1000, estimate: '30-40 dk', approxKm: 6.0, lat: 38.1285, lng: 27.3928 },
  { name: 'Dağkızılca', minAmount: 2500, estimate: '45-55 dk', approxKm: 16.0, lat: 38.2480, lng: 27.4450 },
  { name: 'Dağteke', minAmount: 5000, estimate: '50-65 dk', approxKm: 21.0, lat: 38.2150, lng: 27.4750 },
  { name: 'Demirci', minAmount: 7000, estimate: '55-70 dk', approxKm: 25.0, lat: 38.0420, lng: 27.4820 },
  { name: 'Dirmil', minAmount: 7000, estimate: '55-70 dk', approxKm: 24.0, lat: 38.2680, lng: 27.4850 },
  { name: 'Düverlik', minAmount: 3000, estimate: '45-55 dk', approxKm: 15.0, lat: 38.0680, lng: 27.3180 },
  { name: 'Eğerci', minAmount: 1400, estimate: '35-45 dk', approxKm: 7.5, lat: 38.1140, lng: 27.3860 },
  { name: 'Ertuğrul', minAmount: 0, estimate: '20-30 dk', approxKm: 1.5, lat: 38.1538, lng: 27.3601 },
  { name: 'Fevzi Çakmak', minAmount: 1800, estimate: '35-45 dk', approxKm: 9.0, lat: 38.2320, lng: 27.2790 },
  { name: 'Gazi Mustafa Kemal', minAmount: 2500, estimate: '40-50 dk', approxKm: 11.0, lat: 38.1860, lng: 27.3920 },
  { name: 'Göllüce', minAmount: 2500, estimate: '40-50 dk', approxKm: 12.5, lat: 38.0890, lng: 27.4050 },
  { name: 'Helvacı', minAmount: 2500, estimate: '40-55 dk', approxKm: 14.0, lat: 38.0650, lng: 27.3580 },
  { name: 'İnönü', minAmount: 1800, estimate: '35-45 dk', approxKm: 9.0, lat: 38.2380, lng: 27.2760 },
  { name: 'İstiklal', minAmount: 1800, estimate: '35-45 dk', approxKm: 8.5, lat: 38.2020, lng: 27.3180 },
  { name: 'Kaplancık', minAmount: 3000, estimate: '45-55 dk', approxKm: 15.5, lat: 38.0610, lng: 27.4480 },
  { name: 'Karakızlar', minAmount: 3000, estimate: '45-55 dk', approxKm: 16.5, lat: 38.2620, lng: 27.3820 },
  { name: 'Karakuyu', minAmount: 2500, estimate: '40-50 dk', approxKm: 11.5, lat: 38.2050, lng: 27.4060 },
  { name: 'Karaot', minAmount: 2500, estimate: '45-55 dk', approxKm: 17.0, lat: 38.2380, lng: 27.4560 },
  { name: 'Karşıyaka', minAmount: 0, estimate: '25-35 dk', approxKm: 3.0, lat: 38.1460, lng: 27.3720 },
  { name: 'Kazım Karabekir', minAmount: 1800, estimate: '35-45 dk', approxKm: 9.0, lat: 38.2150, lng: 27.2920 },
  { name: 'Kırbaş', minAmount: 2000, estimate: '40-50 dk', approxKm: 10.0, lat: 38.0940, lng: 27.3780 },
  { name: 'Kuşçuburun', minAmount: 1200, estimate: '35-45 dk', approxKm: 8.0, lat: 38.2098, lng: 27.3145 },
  { name: 'Muratbey', minAmount: 0, estimate: '20-30 dk', approxKm: 2.0, lat: 38.1586, lng: 27.3526 },
  { name: 'Mustafa Kemal Atatürk', minAmount: 1100, estimate: '30-40 dk', approxKm: 6.5, lat: 38.1380, lng: 27.4040 },
  { name: 'Naime', minAmount: 2500, estimate: '40-50 dk', approxKm: 12.0, lat: 38.0810, lng: 27.4320 },
  { name: 'Ormanköy', minAmount: 4000, estimate: '45-60 dk', approxKm: 18.0, lat: 38.1880, lng: 27.4620 },
  { name: 'Ortaköy', minAmount: 1400, estimate: '35-45 dk', approxKm: 7.5, lat: 38.1840, lng: 27.4020 },
  { name: 'Özbey', minAmount: 1400, estimate: '35-45 dk', approxKm: 8.5, lat: 38.1080, lng: 27.3260 },
  { name: 'Pamukyazı', minAmount: 1400, estimate: '35-45 dk', approxKm: 8.0, lat: 38.1060, lng: 27.3980 },
  { name: 'Pancar', minAmount: 1800, estimate: '40-50 dk', approxKm: 10.5, lat: 38.2215, lng: 27.2725 },
  { name: 'Sağlık', minAmount: 4000, estimate: '45-60 dk', approxKm: 18.5, lat: 38.0460, lng: 27.4160 },
  { name: 'Saipler', minAmount: 2500, estimate: '40-50 dk', approxKm: 13.5, lat: 38.1720, lng: 27.4280 },
  { name: 'Subaşı', minAmount: 1600, estimate: '40-50 dk', approxKm: 12.0, lat: 38.1112, lng: 27.4368 },
  { name: 'Şehitler', minAmount: 1400, estimate: '35-45 dk', approxKm: 7.5, lat: 38.1320, lng: 27.4140 },
  { name: 'Taşkesik', minAmount: 2000, estimate: '40-50 dk', approxKm: 10.5, lat: 38.1650, lng: 27.4220 },
  { name: 'Tepeköy', minAmount: 0, estimate: '20-30 dk', approxKm: 2.0, lat: 38.1618, lng: 27.3665 },
  { name: 'Torbalı', minAmount: 0, estimate: '20-30 dk', approxKm: 1.0, lat: 38.1563, lng: 27.3624 },
  { name: 'Türkmenköy', minAmount: 2000, estimate: '40-50 dk', approxKm: 11.0, lat: 38.1480, lng: 27.4320 },
  { name: 'Yazıbaşı', minAmount: 1800, estimate: '35-45 dk', approxKm: 7.0, lat: 38.1985, lng: 27.3245 },
  { name: 'Yedi Eylül', minAmount: 0, estimate: '25-35 dk', approxKm: 3.0, lat: 38.1635, lng: 27.3455 },
  { name: 'Yemişlik', minAmount: 0, estimate: '25-35 dk', approxKm: 4.0, lat: 38.1455, lng: 27.3755 },
  { name: 'Yeni Mahalle', minAmount: 1000, estimate: '30-40 dk', approxKm: 6.5, lat: 38.1240, lng: 27.4020 },
  { name: 'Yeniköy', minAmount: 1800, estimate: '35-45 dk', approxKm: 9.0, lat: 38.1120, lng: 27.3160 },
  { name: 'Diğer / Açık Adres', minAmount: 150, estimate: '30-40 dk', approxKm: null, lat: null, lng: null }
];

export function normalizeTurkishText(value = '') {
  return String(value || '')
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractBracketNeighborhood(address = '') {
  const match = String(address || '').match(/^\s*\[([^\]]+)\]/);
  return match && match[1] ? match[1].trim() : '';
}

export function getNeighborhoodBaseSlug(name = '') {
  const norm = normalizeTurkishText(name)
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (norm === 'yeni mahalle') return 'yeni mahalle';
  return norm
    .replace(/\bmahallesi\b/g, '')
    .replace(/\bmah\b/g, '')
    .replace(/\bmh\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findNeighborhoodByName(name = '', customRegions = []) {
  const norm = normalizeTurkishText(name);
  if (!norm) return null;

  const customList = Array.isArray(customRegions) ? customRegions : [];
  if (customList.length > 0) {
    const exactCustom = customList.find((n) => n && normalizeTurkishText(n.name) === norm);
    if (exactCustom) return exactCustom;
  }

  const exact = TORBALI_NEIGHBORHOODS.find(
    (n) => normalizeTurkishText(n.name) === norm
  );
  if (exact) return exact;

  const baseInput = getNeighborhoodBaseSlug(name);
  if (!baseInput) return null;

  if (customList.length > 0) {
    const slugCustom = customList.find((n) => n && getNeighborhoodBaseSlug(n.name) === baseInput);
    if (slugCustom) return slugCustom;
  }

  return (
    TORBALI_NEIGHBORHOODS.find(
      (n) => n.approxKm !== null && getNeighborhoodBaseSlug(n.name) === baseInput
    ) || null
  );
}

/**
 * Yönetici ayarlarındaki özel eklenen (customRegions), kaldırılan (removedRegions)
 * ve dinamik minimum tutarları (regionMinAmounts) birleştirerek aktif bölge listesini döndürür.
 */
export function resolveActiveNeighborhoods(deliverySettings = null, { includeFallback = false } = {}) {
  const settings = deliverySettings && typeof deliverySettings === 'object' ? deliverySettings : {};
  const regionMinAmounts =
    settings.regionMinAmounts && typeof settings.regionMinAmounts === 'object'
      ? settings.regionMinAmounts
      : {};
  const regionEstimates =
    settings.regionEstimates && typeof settings.regionEstimates === 'object'
      ? settings.regionEstimates
      : {};
  const customRegions = Array.isArray(settings.customRegions) ? settings.customRegions : [];
  const removedSet = new Set(
    (Array.isArray(settings.removedRegions) ? settings.removedRegions : []).map((n) =>
      normalizeTurkishText(n)
    )
  );

  const fallbackEntry = TORBALI_NEIGHBORHOODS.find((nh) => nh.approxKm === null) || null;
  const active = [];
  const seen = new Set();

  for (const nh of TORBALI_NEIGHBORHOODS) {
    if (nh.approxKm === null) continue;
    const norm = normalizeTurkishText(nh.name);
    if (removedSet.has(norm) || seen.has(norm)) continue;
    seen.add(norm);

    const customVal = regionMinAmounts[nh.name];
    const hasOverride =
      customVal !== undefined && customVal !== null && customVal !== '' && Number.isFinite(Number(customVal));
    const effectiveMin = hasOverride ? Math.max(0, Number(customVal)) : nh.minAmount;
    const customEst = typeof regionEstimates[nh.name] === 'string' ? regionEstimates[nh.name].trim() : '';

    active.push({
      ...nh,
      defaultMinAmount: nh.minAmount,
      minAmount: effectiveMin,
      defaultEstimate: nh.estimate,
      estimate: customEst || nh.estimate,
      isCustom: false
    });
  }

  for (const cr of customRegions) {
    if (!cr || !cr.name) continue;
    const cleanName = String(cr.name).trim();
    if (!cleanName) continue;
    const norm = normalizeTurkishText(cleanName);
    if (seen.has(norm)) continue;
    seen.add(norm);

    const customVal = regionMinAmounts[cleanName];
    const hasOverride =
      customVal !== undefined && customVal !== null && customVal !== '' && Number.isFinite(Number(customVal));
    const baseMin = Number.isFinite(Number(cr.minAmount)) ? Math.max(0, Number(cr.minAmount)) : 0;
    const effectiveMin = hasOverride ? Math.max(0, Number(customVal)) : baseMin;

    const baseEst = String(cr.estimate || '30-40 dk').trim() || '30-40 dk';
    const customEst = typeof regionEstimates[cleanName] === 'string' ? regionEstimates[cleanName].trim() : '';

    active.push({
      name: cleanName,
      minAmount: effectiveMin,
      defaultMinAmount: baseMin,
      defaultEstimate: baseEst,
      estimate: customEst || baseEst,
      approxKm: Number.isFinite(Number(cr.approxKm)) ? Number(cr.approxKm) : null,
      lat: Number.isFinite(Number(cr.lat)) ? Number(cr.lat) : null,
      lng: Number.isFinite(Number(cr.lng)) ? Number(cr.lng) : null,
      isCustom: true
    });
  }

  active.sort((a, b) => a.name.localeCompare(b.name, 'tr-TR'));

  if (includeFallback && fallbackEntry) {
    active.push({
      ...fallbackEntry,
      defaultMinAmount: fallbackEntry.minAmount,
      isCustom: false
    });
  }

  return active;
}

// Cadde, bulvar, sokak veya genel kelimelerle kolayca karışabilen mahalle slug'ları:
// Bunlar açıkça "Mahallesi / Mah / Mh" (veya Merkez) ibaresiyle geçmedikçe otomatik eşleştirilmez.
const AMBIGUOUS_STREET_SLUGS = new Set([
  'torbali',
  'ataturk',
  'cumhuriyet',
  'inonu',
  'istiklal',
  'fevzi cakmak',
  'kazim karabekir',
  'gazi mustafa kemal',
  'mustafa kemal ataturk',
  '19 mayis',
  'karsiyaka',
  'bahcelievler',
  'sehitler',
  'saglik',
  'yedi eylul',
  'yeni mahalle'
]);

/**
 * Adresin başındaki [Bölge] etiketini çıkarıp kalan sokak/mahalle metninden
 * gerçek Torbalı bölgesini tespit eder. Uzun mahalle isimlerine ("Mustafa Kemal Atatürk"
 * vb.) ve "... Mahallesi / Mah / Mh" kalıplarına öncelik verir.
 */
export function detectNeighborhoodFromAddressText(address = '') {
  const streetOnly = String(address || '')
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .trim();
  if (!streetOnly) return null;

  const normText = normalizeTurkishText(streetOnly);
  if (!normText) return null;

  // Uzundan kısaya sırala (ör. "Mustafa Kemal Atatürk", "Atatürk"'ten önce denensin)
  const candidates = TORBALI_NEIGHBORHOODS
    .filter((n) => n.approxKm !== null)
    .slice()
    .sort((a, b) => getNeighborhoodBaseSlug(b.name).length - getNeighborhoodBaseSlug(a.name).length);

  // 1. Öncelik: Açıkça "... mahallesi / mah / mh" şeklinde yazılmış mahalle isimleri
  for (const nh of candidates) {
    const slug = getNeighborhoodBaseSlug(nh.name);
    if (!slug) continue;
    if (slug === 'yeni mahalle') {
      if (/(?:^|[^a-z0-9])yeni\s*(?:mahallesi|mahalle|mah|mh)(?:[^a-z0-9]|$)/i.test(normText)) {
        return nh;
      }
      continue;
    }
    const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mahPattern = new RegExp(`(?:^|[^a-z0-9])${escaped}\\s*(?:mahallesi|mah|mh)(?:[^a-z0-9]|$)`, 'i');
    if (mahPattern.test(normText)) {
      return nh;
    }
  }

  // 2. Öncelik: Sondaki ilçe/il ibaresini temizleyip benzersiz semt/köy isimlerini ara
  const withoutDistrict = normText
    .replace(/[,/\s]+torbali\s*[,/\s]+izmir\b/g, ' ')
    .replace(/[,/\s]+torbali\b$/g, ' ')
    .replace(/[,/\s]+izmir\b$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!withoutDistrict) return null;

  for (const nh of candidates) {
    const slug = getNeighborhoodBaseSlug(nh.name);
    if (!slug) continue;
    const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (AMBIGUOUS_STREET_SLUGS.has(slug)) {
      if (slug === 'torbali') {
        if (/(?:^|[^a-z0-9])torbali\s*(?:mahallesi|mah|mh|merkez)(?:[^a-z0-9]|$)/i.test(withoutDistrict)) {
          return nh;
        }
      }
      continue;
    }

    // Ardından cadde/sokak/bulvar eki geliyorsa sokak adıyla karıştırma
    const wordPattern = new RegExp(
      `(?:^|[^a-z0-9])${escaped}(?!\\s*(?:cad|caddesi|cd|sok|sokak|sk|blv|bulvar|bulvari)\\b)(?:[^a-z0-9]|$)`,
      'i'
    );
    if (wordPattern.test(withoutDistrict)) {
      return nh;
    }
  }

  return null;
}

export function getEffectiveRegionMinAmount(neighborhoodName = '', regionMinAmounts = {}, customRegions = []) {
  const nh = findNeighborhoodByName(neighborhoodName, customRegions);
  const customMap = regionMinAmounts && typeof regionMinAmounts === 'object' ? regionMinAmounts : {};

  const lookupKeys = [];
  if (nh?.name) lookupKeys.push(nh.name);
  if (neighborhoodName && !lookupKeys.includes(neighborhoodName)) lookupKeys.push(neighborhoodName);

  for (const key of lookupKeys) {
    const rawCustom = customMap[key];
    if (rawCustom !== undefined && rawCustom !== null && rawCustom !== '') {
      const parsedCustom = Number(rawCustom);
      if (Number.isFinite(parsedCustom) && parsedCustom >= 0) {
        return parsedCustom;
      }
    }
  }

  if (nh && typeof nh.minAmount === 'number') {
    return nh.minAmount;
  }

  return 0;
}

export function getIstanbulHour() {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const parsed = parseInt(formatted, 10);
    if (!Number.isNaN(parsed)) {
      return parsed === 24 ? 0 : parsed;
    }
  } catch {}
  return new Date().getHours();
}

export function getMinOrderAmountForAddress(neighborhood = '', address = '', regionMinAmounts = {}) {
  const bracketName = extractBracketNeighborhood(address);
  const selectedNh = findNeighborhoodByName(neighborhood) || findNeighborhoodByName(bracketName);
  const textDetectedNh = detectNeighborhoodFromAddressText(address);

  const selectedMin = selectedNh
    ? getEffectiveRegionMinAmount(selectedNh.name, regionMinAmounts)
    : 0;
  const textMin = textDetectedNh
    ? getEffectiveRegionMinAmount(textDetectedNh.name, regionMinAmounts)
    : 0;

  if (selectedNh || textDetectedNh) {
    return Math.max(selectedMin, textMin);
  }
  return MIN_ORDER_AMOUNT;
}

export function getRestaurantStatus() {
  const hour = getIstanbulHour();

  // Open from 10:00 (10 AM) to 03:00 (3 AM next day)
  const isOpen = hour >= 10 || hour < 3;

  if (isOpen) {
    return {
      isOpen: true,
      badgeText: '🟢 Siparişe Açık',
      deliveryEstimate: '25 - 35 dk',
      message: "Şu an açığız! Gece 03:00'e kadar ev ve işyerlerine sıcak paket servisimiz vardır."
    };
  }

  return {
    isOpen: false,
    badgeText: '🔴 Şu an Kapalıyız',
    nextOpeningTime: '10:00',
    message: "Restoranımız saat 03:00 ile 10:00 arasında kapalıdır. Bu saatlerde WhatsApp sipariş hattımız ve telefon araması kapalıdır. Sabah 10:00'da ilk sırada hazırlanmak üzere online sipariş verebilirsiniz."
  };
}
