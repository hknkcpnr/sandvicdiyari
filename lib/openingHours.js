// Restaurant operating hours: 10:00 - 03:00 every day
export const MIN_ORDER_AMOUNT = 150;

export const CLOSED_MESSAGE =
  "Restoranımız saat 03:00 ile 10:00 arasında kapalıdır. Bu saatlerde WhatsApp mesajı ve telefon araması kabul edilmemektedir. Sabah 10:00'da hizmetinizdeyiz!";

// lat/lng: Bölgenin merkez koordinatı (dükkan sabit koordinatı ile aradaki gerçek mesafeyi ölçmek için)
// approxKm: Harita servisine ulaşılamadığında kullanılacak yedek yaklaşık araç yolu mesafesi (km)
export const TORBALI_NEIGHBORHOODS = [
  { name: 'Torbalı Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 1, lat: 38.1563, lng: 27.3624 },
  { name: 'Ertuğrul Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 1.5, lat: 38.1538, lng: 27.3601 },
  { name: 'Tepeköy Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 2, lat: 38.1618, lng: 27.3665 },
  { name: 'Muratbey Mahallesi (Merkez)', minAmount: 150, estimate: '25-35 dk', approxKm: 2.5, lat: 38.1586, lng: 27.3526 },
  { name: 'Cumhuriyet Mahallesi', minAmount: 150, estimate: '25-35 dk', approxKm: 2.5, lat: 38.1492, lng: 27.3510 },
  { name: 'Alpkent Mahallesi (Merkez)', minAmount: 150, estimate: '25-35 dk', approxKm: 3, lat: 38.1665, lng: 27.3595 },
  { name: 'Atatürk Mahallesi', minAmount: 150, estimate: '25-35 dk', approxKm: 3.5, lat: 38.1712, lng: 27.3485 },
  { name: 'Yemişlik Mahallesi', minAmount: 180, estimate: '30-40 dk', approxKm: 4, lat: 38.1455, lng: 27.3755 },
  { name: 'Çaybaşı Mahallesi', minAmount: 250, estimate: '35-45 dk', approxKm: 6, lat: 38.1285, lng: 27.3928 },
  { name: 'Yazıbaşı', minAmount: 250, estimate: '35-45 dk', approxKm: 7, lat: 38.1985, lng: 27.3245 },
  { name: 'Kuşçuburun', minAmount: 280, estimate: '35-45 dk', approxKm: 8, lat: 38.2098, lng: 27.3145 },
  { name: 'Ayrancılar', minAmount: 300, estimate: '40-50 dk', approxKm: 9.5, lat: 38.2345, lng: 27.2845 },
  { name: 'Pancar', minAmount: 300, estimate: '40-50 dk', approxKm: 10.5, lat: 38.2215, lng: 27.2725 },
  { name: 'Subaşı', minAmount: 350, estimate: '45-55 dk', approxKm: 12, lat: 38.1112, lng: 27.4368 },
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

function getNeighborhoodBaseSlug(name = '') {
  return normalizeTurkishText(name)
    .replace(/\(.*?\)/g, '')
    .replace(/\bmahallesi\b/g, '')
    .replace(/\bmah\b/g, '')
    .replace(/\bmh\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findNeighborhoodByName(name = '') {
  const norm = normalizeTurkishText(name);
  if (!norm) return null;

  const exact = TORBALI_NEIGHBORHOODS.find(
    (n) => normalizeTurkishText(n.name) === norm
  );
  if (exact) return exact;

  const baseInput = getNeighborhoodBaseSlug(name);
  if (!baseInput) return null;

  return (
    TORBALI_NEIGHBORHOODS.find(
      (n) => n.approxKm !== null && getNeighborhoodBaseSlug(n.name) === baseInput
    ) || null
  );
}

/**
 * Adresin başındaki [Bölge] etiketini çıkarıp kalan sokak/mahalle metninden
 * gerçek Torbalı bölgesini tespit eder. İlçe adı ("Torbalı, İzmir") ile
 * "Torbalı Mahallesi"nin karışmaması için mahalle kalıbı kontrolü yapar.
 */
export function detectNeighborhoodFromAddressText(address = '') {
  const streetOnly = String(address || '')
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .trim();
  if (!streetOnly) return null;

  const normText = normalizeTurkishText(streetOnly);
  if (!normText) return null;

  const candidates = TORBALI_NEIGHBORHOODS.filter((n) => n.approxKm !== null);

  // 1. Öncelik: Açıkça "... mahallesi / mah / mh" şeklinde yazılmış mahalle isimleri
  for (const nh of candidates) {
    const slug = getNeighborhoodBaseSlug(nh.name);
    if (!slug) continue;
    const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mahPattern = new RegExp(`(?:^|[^a-z0-9])${escaped}\\s*(?:mahallesi|mah|mh)(?:[^a-z0-9]|$)`, 'i');
    if (mahPattern.test(normText)) {
      return nh;
    }
  }

  // 2. Öncelik: Sondaki ilçe/il ibaresini temizleyip benzersiz semt/belde isimlerini ara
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
    // "torbali", "ataturk" ve "cumhuriyet" cadde/ilçe adlarıyla çok sık karıştığı için
    // açıkça "mahallesi/mah/mh" veya "merkez" olmadan tek başına kelime eşleşmesi yapma
    if (slug === 'torbali' || slug === 'ataturk' || slug === 'cumhuriyet') {
      const explicitPattern = new RegExp(
        `(?:^|[^a-z0-9])${slug}\\s*(?:mahallesi|mah|mh|merkez)(?:[^a-z0-9]|$)`,
        'i'
      );
      if (explicitPattern.test(withoutDistrict)) return nh;
      continue;
    }
    const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordPattern = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i');
    if (wordPattern.test(withoutDistrict)) {
      return nh;
    }
  }

  return null;
}

export function getEffectiveRegionMinAmount(neighborhoodName = '', regionMinAmounts = {}) {
  const nh = findNeighborhoodByName(neighborhoodName);
  const customMap = regionMinAmounts && typeof regionMinAmounts === 'object' ? regionMinAmounts : {};

  if (nh) {
    const rawCustom = customMap[nh.name];
    const parsedCustom = Number(rawCustom);
    if (rawCustom !== undefined && rawCustom !== null && rawCustom !== '' && Number.isFinite(parsedCustom) && parsedCustom > 0) {
      return parsedCustom;
    }
    return nh.minAmount || MIN_ORDER_AMOUNT;
  }

  if (neighborhoodName && customMap[neighborhoodName] !== undefined) {
    const parsed = Number(customMap[neighborhoodName]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  return MIN_ORDER_AMOUNT;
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
    : MIN_ORDER_AMOUNT;
  const textMin = textDetectedNh
    ? getEffectiveRegionMinAmount(textDetectedNh.name, regionMinAmounts)
    : 0;

  return Math.max(selectedMin, textMin) || MIN_ORDER_AMOUNT;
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
