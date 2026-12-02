// Mesafeye Dayalı Teslimat Ücreti (istemci + sunucu ortak saf fonksiyonlar)
// Ücret = Sabit Ücret + (Mesafe - Ücretsiz Mesafe) x Km Başı Ücret
// Sonuç [Min Ücret, Maks Ücret] aralığına sabitlenir ve yukarı yuvarlanır.

export const DEFAULT_DELIVERY_SETTINGS = {
  deliveryPricingEnabled: true,
  // Dükkan konumu (Torbalı merkez). Yönetim panelinden "Adresten Konumu Bul" ile güncellenebilir.
  storeLat: 38.1563,
  storeLng: 27.3624,
  deliveryBaseFee: 0, // Her siparişe eklenen sabit ücret (₺)
  deliveryFreeKm: 2, // Bu mesafeye kadar teslimat ücretsiz (km)
  deliveryPerKmFee: 10, // Ücretsiz mesafeden sonra her km için (₺)
  deliveryMinFee: 0, // Ücretli bölgede alınacak en düşük ücret (₺)
  deliveryMaxFee: 150, // Ücret üst sınırı (₺)
  deliveryMaxKm: 15, // Bu mesafeden uzak adreslere sipariş alınmaz (km)
  deliveryFreeOverAmount: 0, // Sepet bu tutarı aşarsa teslimat ücretsiz (0 = kapalı)
  deliveryRoundTo: 5 // Ücret yukarı yuvarlama adımı (₺)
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
  deliveryRoundTo: [0, 100]
};

/**
 * Ayar objesinden güvenli/temiz teslimat ayarlarını çıkarır.
 */
export function normalizeDeliverySettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...DEFAULT_DELIVERY_SETTINGS };
  out.deliveryPricingEnabled =
    typeof src.deliveryPricingEnabled === 'boolean'
      ? src.deliveryPricingEnabled
      : DEFAULT_DELIVERY_SETTINGS.deliveryPricingEnabled;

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
    return { fee: 0, outOfRange: false, freeReason: 'disabled' };
  }
  if (km > s.deliveryMaxKm) {
    return { fee: 0, outOfRange: true, freeReason: null };
  }
  if (s.deliveryFreeOverAmount > 0 && Number(orderAmount) >= s.deliveryFreeOverAmount) {
    return { fee: 0, outOfRange: false, freeReason: 'amount' };
  }
  if (km <= s.deliveryFreeKm && s.deliveryBaseFee <= 0) {
    return { fee: 0, outOfRange: false, freeReason: 'distance' };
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
  return { fee, outOfRange: false, freeReason: fee === 0 ? 'distance' : null };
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
  const parts = [];
  if (s.deliveryFreeKm > 0) parts.push(`İlk ${s.deliveryFreeKm} km ücretsiz`);
  if (s.deliveryBaseFee > 0) parts.push(`sabit ₺${s.deliveryBaseFee}`);
  if (s.deliveryPerKmFee > 0) parts.push(`sonrası km başı ₺${s.deliveryPerKmFee}`);
  parts.push(`en fazla ${s.deliveryMaxKm} km`);
  if (s.deliveryFreeOverAmount > 0) parts.push(`₺${s.deliveryFreeOverAmount} üzeri siparişte ücretsiz`);
  return parts.join(' • ');
}
