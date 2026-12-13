// Mesafeye Dayalı Teslimat Ücreti (istemci + sunucu ortak saf fonksiyonlar)
// İki mod desteklenir:
//   1) 'tiers' (Varsayılan): Dinamik mesafe aralıkları (ör. 0-1 km Ücretsiz, 1-5 km +₺20, 5-10 km +₺40)
//   2) 'per_km': Sabit Ücret + (Mesafe - Ücretsiz Mesafe) x Km Başı Ücret

export const DEFAULT_DELIVERY_TIERS = [
  { id: 'tier_1', minKm: 0, maxKm: 1, fee: 0, minOrderAmount: 0 },
  { id: 'tier_2', minKm: 1, maxKm: 5, fee: 20, minOrderAmount: 0 },
  { id: 'tier_3', minKm: 5, maxKm: 10, fee: 40, minOrderAmount: 0 },
  { id: 'tier_4', minKm: 10, maxKm: 15, fee: 60, minOrderAmount: 500 }
];

export const DEFAULT_DELIVERY_SETTINGS = {
  deliveryPricingEnabled: true,
  deliveryPricingMode: 'tiers', // 'tiers' | 'per_km'
  // Dükkan sabit koordinatı (Torbalı merkez). Yönetim panelinden "Adresten Bul" veya elle güncellenebilir.
  storeLat: 38.1563,
  storeLng: 27.3624,
  deliveryTiers: DEFAULT_DELIVERY_TIERS,
  deliveryBaseFee: 0, // per_km modunda sabit açılış ücreti (₺)
  deliveryFreeKm: 2, // per_km modunda ücretsiz mesafe (km)
  deliveryPerKmFee: 10, // per_km modunda km başı ücret (₺)
  deliveryMinFee: 0, // per_km modunda en düşük ücret (₺)
  deliveryMaxFee: 150, // Ücret üst sınırı (₺)
  deliveryMaxKm: 15, // Bu mesafeden uzak adreslere sipariş alınmaz (km)
  deliveryFreeOverAmount: 0, // Sepet bu tutarı aşarsa teslimat ücretsiz (0 = kapalı)
  deliveryMinOrderKm: 10, // per_km modunda bu km ve üzerinde minimum sepet şartı başlar
  deliveryMinOrderAmount: 500, // per_km modunda uzak mesafe minimum sipariş tutarı (₺, 0 = kapalı)
  deliveryRoundTo: 5, // per_km modunda yukarı yuvarlama adımı (₺)
  regionMinAmounts: {} // Bölge / Mahalle bazlı dinamik minimum harcama tutarları ({ [mahalleAdi]: tutar })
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
  const out = {
    ...DEFAULT_DELIVERY_SETTINGS,
    deliveryTiers: normalizeDeliveryTiers(src.deliveryTiers),
    regionMinAmounts: cleanRegionMins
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
 * Sürüş mesafesine (km) göre teslimat ücretini hesaplar.
 */
export function calculateDeliveryFee(distanceKm, rawSettings = {}, orderAmount = 0) {
  const s = normalizeDeliverySettings(rawSettings);
  const km = Math.max(0, Number(distanceKm) || 0);

  if (!s.deliveryPricingEnabled) {
    return { fee: 0, outOfRange: false, freeReason: 'disabled', matchedTier: null, minOrderAmount: 0 };
  }

  // Kademeli aralık modu (ör. 0-1 km ücretsiz, 1-5 km +₺20, 5-10 km +₺40, 10-15 km min ₺500)
  if (s.deliveryPricingMode === 'tiers') {
    const tiers = s.deliveryTiers;
    const maxTierKm = tiers.reduce((mx, t) => Math.max(mx, t.maxKm), 0);
    const effectiveMaxKm = Math.max(s.deliveryMaxKm, maxTierKm);

    if (km > effectiveMaxKm) {
      return { fee: 0, outOfRange: true, freeReason: null, matchedTier: null, minOrderAmount: 0 };
    }

    // Mesafenin düştüğü ilk aralığı bul (sınır değeri ör. 5.0 km, 1-5 km dilimine dahil olur)
    let matched = tiers.find((t) => km >= t.minKm && km <= t.maxKm);
    if (!matched) {
      // Kademeler arasında küçük boşluk bırakıldıysa mesafeyi kapsayan en yakın üst kademeyi seç
      matched = tiers.find((t) => km <= t.maxKm);
    }

    if (!matched) {
      return { fee: 0, outOfRange: true, freeReason: null, matchedTier: null, minOrderAmount: 0 };
    }

    const minOrderAmount = Math.max(0, Number(matched.minOrderAmount) || 0);

    if (s.deliveryFreeOverAmount > 0 && Number(orderAmount) >= s.deliveryFreeOverAmount) {
      return { fee: 0, outOfRange: false, freeReason: 'amount', matchedTier: matched, minOrderAmount };
    }

    const fee = Math.round(matched.fee * 100) / 100;
    return {
      fee,
      outOfRange: false,
      freeReason: fee === 0 ? 'distance' : null,
      matchedTier: matched,
      minOrderAmount
    };
  }

  // Doğrusal km başı mod (per_km)
  if (km > s.deliveryMaxKm) {
    return { fee: 0, outOfRange: true, freeReason: null, matchedTier: null, minOrderAmount: 0 };
  }
  const perKmMinOrder =
    s.deliveryMinOrderAmount > 0 && km >= s.deliveryMinOrderKm ? s.deliveryMinOrderAmount : 0;

  if (s.deliveryFreeOverAmount > 0 && Number(orderAmount) >= s.deliveryFreeOverAmount) {
    return { fee: 0, outOfRange: false, freeReason: 'amount', matchedTier: null, minOrderAmount: perKmMinOrder };
  }
  if (km <= s.deliveryFreeKm && s.deliveryBaseFee <= 0) {
    return { fee: 0, outOfRange: false, freeReason: 'distance', matchedTier: null, minOrderAmount: perKmMinOrder };
  }

  const chargeableKm = Math.max(0, km - s.deliveryFreeKm);
  let fee = s.deliveryBaseFee + chargeableKm * s.deliveryPerKmFee;
  if (fee > 0) fee = Math.max(fee, s.deliveryMinFee);
  fee = Math.min(fee, s.deliveryMaxFee);
  if (s.deliveryRoundTo > 0 && fee > 0) {
    fee = Math.ceil(fee / s.deliveryRoundTo) * s.deliveryRoundTo;
    fee = Math.min(fee, Math.max(s.deliveryMaxFee, s.deliveryMinFee));
  }
  fee = Math.round(fee * 100) / 100;
  return {
    fee,
    outOfRange: false,
    freeReason: fee === 0 ? 'distance' : null,
    matchedTier: null,
    minOrderAmount: perKmMinOrder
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
 * Ücret tarifesini müşteriye gösterilecek kısa metne çevirir.
 */
export function describeDeliveryTariff(rawSettings = {}) {
  const s = normalizeDeliverySettings(rawSettings);
  if (!s.deliveryPricingEnabled) return 'Paket servis ücretsizdir.';

  if (s.deliveryPricingMode === 'tiers' && s.deliveryTiers.length > 0) {
    const parts = s.deliveryTiers.map((t) => {
      const feePart = t.fee === 0 ? 'Ücretsiz' : `+₺${t.fee}`;
      const minPart = t.minOrderAmount > 0 ? ` (Min ₺${t.minOrderAmount})` : '';
      return `${t.minKm}-${t.maxKm} km ${feePart}${minPart}`;
    });
    if (s.deliveryFreeOverAmount > 0) {
      parts.push(`₺${s.deliveryFreeOverAmount} üzeri ücretsiz`);
    }
    return parts.join(' • ');
  }

  const parts = [];
  if (s.deliveryFreeKm > 0) parts.push(`İlk ${s.deliveryFreeKm} km ücretsiz`);
  if (s.deliveryBaseFee > 0) parts.push(`sabit ₺${s.deliveryBaseFee}`);
  if (s.deliveryPerKmFee > 0) parts.push(`sonrası km başı ₺${s.deliveryPerKmFee}`);
  if (s.deliveryMinOrderAmount > 0) parts.push(`${s.deliveryMinOrderKm}+ km min ₺${s.deliveryMinOrderAmount}`);
  parts.push(`en fazla ${s.deliveryMaxKm} km`);
  if (s.deliveryFreeOverAmount > 0) parts.push(`₺${s.deliveryFreeOverAmount} üzeri siparişte ücretsiz`);
  return parts.join(' • ');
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
