// Bölgesel Teslimat & Mesafe Kontrolleri (istemci + sunucu ortak saf fonksiyonlar)
// Not: Bölgesel siparişlerde ek teslimat ücreti / fiyat artışı uygulanmaz (teslimat ücreti daima ₺0).
// Minimum sepet tutarı yalnızca seçilen mahalleye göre (57 Torbalı bölgesi + dinamik panel ayarları) belirlenir.

export const DEFAULT_DELIVERY_TIERS = [
  { id: 'tier_1', minKm: 0, maxKm: 40, fee: 0, minOrderAmount: 0 }
];

export const DEFAULT_DELIVERY_SETTINGS = {
  deliveryPricingEnabled: true,
  deliveryPricingMode: 'tiers', // 'tiers' | 'per_km'
  // Dükkan sabit koordinatı (Torbalı merkez). Yönetim panelinden "Adresten Bul" veya elle güncellenebilir.
  storeLat: 38.1563,
  storeLng: 27.3624,
  deliveryTiers: DEFAULT_DELIVERY_TIERS,
  deliveryBaseFee: 0, // Ek teslimat ücreti kapalı (daima 0)
  deliveryFreeKm: 40, // Tüm hizmet alanında ücretsiz teslimat
  deliveryPerKmFee: 0, // Km başı fiyat artışı yok (daima 0)
  deliveryMinFee: 0,
  deliveryMaxFee: 0,
  deliveryMaxKm: 40, // Bu mesafeden uzak adreslere sipariş alınmaz (km)
  deliveryFreeOverAmount: 0,
  deliveryMinOrderKm: 0,
  deliveryMinOrderAmount: 0, // Mesafe bazlı alt limit yok; bölge bazlı min sepet tutarı geçerlidir
  deliveryRoundTo: 0,
  regionMinAmounts: {}, // Bölge / Mahalle bazlı dinamik minimum sepet tutarları ({ [mahalleAdi]: tutar })
  regionEstimates: {}, // Bölge / Mahalle bazlı dinamik teslimat süreleri ({ [mahalleAdi]: '20-30 dk' })
  customRegions: [], // Yöneticinin eklediği özel teslimat bölgeleri ([{ name, minAmount, estimate }])
  removedRegions: [] // Yöneticinin listeden kaldırdığı varsayılan bölge adları
};

const NUMERIC_LIMITS = {
  storeLat: [-90, 90],
  storeLng: [-180, 180],
  deliveryBaseFee: [0, 1000],
  deliveryFreeKm: [0, 100],
  deliveryPerKmFee: [0, 500],
  deliveryMinFee: [0, 1000],
  deliveryMaxFee: [0, 2000],
  deliveryMaxKm: [0.5, 200],
  deliveryFreeOverAmount: [0, 100000],
  deliveryMinOrderKm: [0, 200],
  deliveryMinOrderAmount: [0, 100000],
  deliveryRoundTo: [0, 100]
};

/**
 * Dinamik mesafe kademelerini güvenli şekilde doğrular ve minKm'ye göre sıralar.
 */
export function normalizeDeliveryTiers(rawTiers) {
  if (!Array.isArray(rawTiers) || rawTiers.length === 0) {
    return DEFAULT_DELIVERY_TIERS.map((t) => ({ ...t }));
  }

  const cleaned = [];
  rawTiers.slice(0, 15).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const minKm = Number(item.minKm);
    const maxKm = Number(item.maxKm);
    const fee = Number(item.fee);
    const rawMinOrder = item.minOrderAmount !== undefined && item.minOrderAmount !== '' ? Number(item.minOrderAmount) : 0;
    if (!Number.isFinite(minKm) || !Number.isFinite(maxKm) || !Number.isFinite(fee)) return;
    const safeMin = Math.round(Math.min(200, Math.max(0, minKm)) * 10) / 10;
    const safeMax = Math.round(Math.min(200, Math.max(safeMin + 0.1, maxKm)) * 10) / 10;
    const safeFee = Math.round(Math.min(2000, Math.max(0, fee)) * 100) / 100;
    const safeMinOrder = Number.isFinite(rawMinOrder)
      ? Math.round(Math.min(100000, Math.max(0, rawMinOrder)) * 100) / 100
      : 0;
    cleaned.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `tier_${idx + 1}`,
      minKm: safeMin,
      maxKm: safeMax,
      fee: safeFee,
      minOrderAmount: safeMinOrder
    });
  });

  if (cleaned.length === 0) {
    return DEFAULT_DELIVERY_TIERS.map((t) => ({ ...t }));
  }

  return cleaned.sort((a, b) => a.minKm - b.minKm || a.maxKm - b.maxKm);
}

/**
 * Ayar objesinden güvenli/temiz teslimat ayarlarını çıkarır.
 */
export function normalizeDeliverySettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cleanRegionMins = {};
  if (src.regionMinAmounts && typeof src.regionMinAmounts === 'object' && !Array.isArray(src.regionMinAmounts)) {
    for (const [k, v] of Object.entries(src.regionMinAmounts)) {
      const key = String(k || '').trim().slice(0, 120);
      if (!key) continue;
      if (v === '' || v === null || v === undefined) continue;
      const num = Number(v);
      if (Number.isFinite(num) && num >= 0 && num <= 100000) {
        cleanRegionMins[key] = Math.round(num * 100) / 100;
      }
    }
  }
  const cleanCustomRegions = [];
  const seenCustomNames = new Set();
  if (Array.isArray(src.customRegions)) {
    for (const item of src.customRegions.slice(0, 120)) {
      if (!item || typeof item !== 'object') continue;
      const rawName = String(item.name || '')
        .replace(/[<>[\]]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      if (!rawName) continue;
      const key = rawName.toLocaleLowerCase('tr-TR');
      if (seenCustomNames.has(key)) continue;
      seenCustomNames.add(key);

      const rawMin = Number(item.minAmount);
      const minAmount =
        Number.isFinite(rawMin) && rawMin >= 0 && rawMin <= 100000
          ? Math.round(rawMin * 100) / 100
          : 0;
      const rawEstimate = String(item.estimate || '')
        .replace(/[<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 32);
      const rawApprox = item.approxKm !== undefined && item.approxKm !== null && item.approxKm !== ''
        ? Number(item.approxKm)
        : null;
      const rawLat = item.lat !== undefined && item.lat !== null && item.lat !== '' ? Number(item.lat) : null;
      const rawLng = item.lng !== undefined && item.lng !== null && item.lng !== '' ? Number(item.lng) : null;

      cleanCustomRegions.push({
        name: rawName,
        minAmount,
        estimate: rawEstimate || '30-40 dk',
        approxKm: Number.isFinite(rawApprox) && rawApprox >= 0 && rawApprox <= 200 ? Math.round(rawApprox * 10) / 10 : null,
        lat: Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : null,
        lng: Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 ? rawLng : null
      });
    }
  }

  const cleanRemovedRegions = [];
  const seenRemoved = new Set();
  if (Array.isArray(src.removedRegions)) {
    for (const rawName of src.removedRegions.slice(0, 120)) {
      const cleaned = String(rawName || '').trim().slice(0, 80);
      if (!cleaned) continue;
      const key = cleaned.toLocaleLowerCase('tr-TR');
      if (seenRemoved.has(key)) continue;
      seenRemoved.add(key);
      cleanRemovedRegions.push(cleaned);
    }
  }

  const cleanRegionEstimates = {};
  if (src.regionEstimates && typeof src.regionEstimates === 'object' && !Array.isArray(src.regionEstimates)) {
    for (const [k, v] of Object.entries(src.regionEstimates).slice(0, 150)) {
      const key = String(k || '').trim().slice(0, 120);
      if (!key) continue;
      const val = String(v || '')
        .replace(/[<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 32);
      if (val) {
        cleanRegionEstimates[key] = val;
      }
    }
  }

  const out = {
    ...DEFAULT_DELIVERY_SETTINGS,
    deliveryTiers: normalizeDeliveryTiers(src.deliveryTiers),
    regionMinAmounts: cleanRegionMins,
    regionEstimates: cleanRegionEstimates,
    customRegions: cleanCustomRegions,
    removedRegions: cleanRemovedRegions
  };
  out.deliveryPricingEnabled =
    typeof src.deliveryPricingEnabled === 'boolean'
      ? src.deliveryPricingEnabled
      : DEFAULT_DELIVERY_SETTINGS.deliveryPricingEnabled;
  out.deliveryPricingMode = src.deliveryPricingMode === 'per_km' ? 'per_km' : 'tiers';

  for (const [key, [min, max]] of Object.entries(NUMERIC_LIMITS)) {
    if (src[key] === undefined || src[key] === null || src[key] === '') continue;
    const n = Number(src[key]);
    if (Number.isFinite(n)) out[key] = Math.min(max, Math.max(min, n));
  }
  if (out.deliveryMaxFee < out.deliveryMinFee) out.deliveryMaxFee = out.deliveryMinFee;
  return out;
}

/**
 * Sürüş mesafesine (km) göre menzil kontrolünü yapar.
 * Bölgesel siparişlerde fiyat artışı / teslimat ücreti uygulanmaz (fee daima 0).
 * Minimum sepet tutarı yalnızca bölgesel mahalle listesinden belirlenir.
 */
export function calculateDeliveryFee(distanceKm, rawSettings = {}, _orderAmount = 0) {
  const s = normalizeDeliverySettings(rawSettings);
  const km = Math.max(0, Number(distanceKm) || 0);
  const maxTierKm = Array.isArray(s.deliveryTiers)
    ? s.deliveryTiers.reduce((mx, t) => Math.max(mx, Number(t.maxKm) || 0), 0)
    : 0;
  const effectiveMaxKm = Math.max(s.deliveryMaxKm || 40, maxTierKm, 40);

  if (km > effectiveMaxKm) {
    return { fee: 0, outOfRange: true, freeReason: null, matchedTier: null, minOrderAmount: 0 };
  }

  return {
    fee: 0,
    outOfRange: false,
    freeReason: 'free',
    matchedTier: null,
    minOrderAmount: 0
  };
}

/**
 * Kuş uçuşu mesafe (km) – Haversine formülü.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Teslimat bilgisini müşteriye gösterilecek kısa metne çevirir.
 */
export function describeDeliveryTariff() {
  return 'Paket servis ücretsizdir • Minimum sepet tutarı bölgeye göre belirlenir.';
}

/**
 * Sipariş notundaki "[TESLİMAT: 3.4 km • ₺15.00]" etiketini ayırır.
 */
export function parseDeliveryDistanceTag(rawNote = '') {
  const text = String(rawNote || '');
  const match = text.match(/\[TESLİMAT:\s*([\d.,]+)\s*km(?:\s*[•|-]\s*₺?([\d.,]+))?\s*\]/i);
  if (!match) {
    return { distanceKm: null, fee: null, cleanNote: text.trim() };
  }
  const distanceKm = Number(String(match[1]).replace(',', '.'));
  const fee = match[2] !== undefined ? Number(String(match[2]).replace(',', '.')) : null;
  const cleanNote = text.replace(match[0], '').replace(/\s{2,}/g, ' ').trim();
  return {
    distanceKm: Number.isFinite(distanceKm) ? distanceKm : null,
    fee: Number.isFinite(fee) ? fee : null,
    cleanNote
  };
}

/**
 * Sipariş notundaki "[BÖLGE KONTROL: ...]" etiketini ayırır.
 */
export function parseRegionCheckTag(rawNote = '') {
  const text = String(rawNote || '');
  const match = text.match(/\[BÖLGE KONTROL:\s*([^\]]+)\]/i);
  if (!match) {
    return { mismatchText: null, cleanNote: text.trim() };
  }
  const cleanNote = text.replace(match[0], '').replace(/\s{2,}/g, ' ').trim();
  return {
    mismatchText: String(match[1] || '').trim() || null,
    cleanNote
  };
}
