// SUNUCU TARAFI: Dükkan ↔ Müşteri adresi arası ARAÇ YOLU mesafesini hesaplar.
// Sıralama:
//   1) GOOGLE_MAPS_API_KEY tanımlıysa Google Distance Matrix (en isabetli, adresten direkt araç yolu)
//   2) OpenStreetMap Nominatim (adres → koordinat) + OSRM (araç yolu rotası) – ücretsiz, anahtarsız
//   3) Koordinat bulundu ama rota servisi yanıt vermediyse: kuş uçuşu x 1.35 yol katsayısı
//   4) Hiçbiri olmazsa: seçilen mahallenin yaklaşık mesafesi
import { rawPrisma } from '@/lib/prisma';
import { getCachedAdminSettings, setCachedAdminSettings } from '@/lib/productCache';
import {
  TORBALI_NEIGHBORHOODS,
  detectNeighborhoodFromAddressText,
  extractBracketNeighborhood,
  findNeighborhoodByName,
  getEffectiveRegionMinAmount,
  getNeighborhoodBaseSlug,
  normalizeTurkishText
} from '@/lib/openingHours';
import {
  DEFAULT_DELIVERY_SETTINGS,
  calculateDeliveryFee,
  describeDeliveryTariff,
  haversineKm,
  normalizeDeliverySettings
} from '@/lib/deliveryPricing';

const SETTING_KEY = 'admin_system_settings';
const ROAD_FACTOR = 1.35; // Kuş uçuşu → yaklaşık araç yolu katsayısı
const FETCH_TIMEOUT_MS = 4500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 800;
const DEFAULT_UNKNOWN_KM = 5;
const USER_AGENT = 'SandvicDiyari-Delivery/1.0 (sandwichdiyari.com)';

const routeCache = new Map();
const geocodeCache = new Map();

function cacheGet(store, key) {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(store, key, value) {
  if (store.size >= CACHE_MAX) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) store.delete(firstKey);
  }
  store.set(key, { at: Date.now(), value });
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: 'no-store'
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Yönetici ayarlarını (teslimat tarifesi + dükkan konumu) okur.
 */
export async function loadDeliverySettings() {
  let settings = getCachedAdminSettings();
  if (!settings) {
    try {
      if (rawPrisma && rawPrisma.systemSetting) {
        const rec = await rawPrisma.systemSetting.findUnique({ where: { key: SETTING_KEY } });
        if (rec?.value && typeof rec.value === 'object') {
          settings = rec.value;
          setCachedAdminSettings(settings);
        }
      }
    } catch (err) {
      console.warn('Delivery settings read warning:', err?.message);
    }
  }
  return { raw: settings || {}, delivery: normalizeDeliverySettings(settings || {}) };
}

function findNeighborhood(neighborhood = '', address = '') {
  return (
    findNeighborhoodByName(neighborhood) ||
    findNeighborhoodByName(extractBracketNeighborhood(address)) ||
    null
  );
}

function cleanNeighborhoodName(nh) {
  if (!nh || !nh.name || nh.approxKm === null) return '';
  return nh.name.replace(/\(.*?\)/g, '').trim();
}

function buildGeocodeQueries(address, nhObj) {
  const street = String(address || '')
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const nhName = cleanNeighborhoodName(nhObj);
  const lower = street.toLocaleLowerCase('tr-TR');
  const hasCity = lower.includes('izmir') || lower.includes('i̇zmir');
  const hasDistrict = lower.includes('torbalı') || lower.includes('torbali');

  const queries = [];
  if (street) {
    const parts = [street];
    if (nhName && !lower.includes(nhName.toLocaleLowerCase('tr-TR').split(' ')[0])) parts.push(nhName);
    if (!hasDistrict) parts.push('Torbalı');
    if (!hasCity) parts.push('İzmir');
    queries.push(parts.join(', '));
    // Kapı numarası vb. detaylar bulunamazsa ilk virgüle kadar sokak/cadde ile tekrar dene
    const firstChunk = street.split(/[,/]| no[:.\s]/i)[0].trim();
    if (firstChunk && firstChunk !== street && firstChunk.length >= 4) {
      queries.push([firstChunk, nhName, 'Torbalı', 'İzmir'].filter(Boolean).join(', '));
    }
  }
  if (nhName) queries.push(`${nhName}, Torbalı, İzmir`);
  return [...new Set(queries)];
}

async function geocodeWithNominatim(query) {
  const key = query.toLocaleLowerCase('tr-TR');
  const cached = cacheGet(geocodeCache, key);
  if (cached !== null) return cached || null;

  const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
  const url =
    `${base}/search?format=jsonv2&limit=1&countrycodes=tr&accept-language=tr` +
    `&viewbox=27.10,38.35,27.65,37.95&q=${encodeURIComponent(query)}`;
  const data = await fetchJson(url);
  const first = Array.isArray(data) ? data[0] : null;
  const point =
    first && Number.isFinite(Number(first.lat)) && Number.isFinite(Number(first.lon))
      ? { lat: Number(first.lat), lng: Number(first.lon), label: first.display_name || query }
      : null;
  cacheSet(geocodeCache, key, point || false);
  return point;
}

export async function geocodeAddress(address, neighborhood = '') {
  const nhObj = findNeighborhood(neighborhood, address);
  for (const q of buildGeocodeQueries(address, nhObj)) {
    try {
      const p = await geocodeWithNominatim(q);
      if (p) return { ...p, query: q };
    } catch (err) {
      console.warn('Geocode warning:', err?.message);
      break; // Servis erişilemiyorsa diğer sorguları boşuna deneme
    }
  }
  return null;
}

async function osrmDrivingRoute(from, to) {
  const base = process.env.OSRM_URL || 'https://router.project-osrm.org';
  const url = `${base}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false&alternatives=false`;
  const data = await fetchJson(url);
  const route = data?.code === 'Ok' && Array.isArray(data.routes) ? data.routes[0] : null;
  if (!route || !Number.isFinite(route.distance)) return null;
  return { distanceKm: route.distance / 1000, durationMin: route.duration / 60 };
}

async function googleDistanceMatrix(store, address, nhObj) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const street = String(address || '').replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  const nhName = cleanNeighborhoodName(nhObj);
  const destination = [street, nhName, 'Torbalı', 'İzmir', 'Türkiye'].filter(Boolean).join(', ');
  const url =
    `https://maps.googleapis.com/maps/api/distancematrix/json?mode=driving&language=tr&region=tr` +
    `&origins=${store.lat},${store.lng}&destinations=${encodeURIComponent(destination)}&key=${key}`;
  const data = await fetchJson(url);
  const el = data?.rows?.[0]?.elements?.[0];
  if (!el || el.status !== 'OK') return null;
  return { distanceKm: el.distance.value / 1000, durationMin: el.duration.value / 60 };
}

async function googleDistanceMatrixCoords(store, point) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key || !point) return null;
  const url =
    `https://maps.googleapis.com/maps/api/distancematrix/json?mode=driving&language=tr&region=tr` +
    `&origins=${store.lat},${store.lng}&destinations=${point.lat},${point.lng}&key=${key}`;
  const data = await fetchJson(url);
  const el = data?.rows?.[0]?.elements?.[0];
  if (!el || el.status !== 'OK') return null;
  return { distanceKm: el.distance.value / 1000, durationMin: el.duration.value / 60 };
}

function normalizeCustomerCoords(lat, lng) {
  if (lat === undefined || lat === null || lng === undefined || lng === null || lat === '' || lng === '') {
    return null;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return null;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return null;
  if (Math.abs(nLat) < 0.0001 && Math.abs(nLng) < 0.0001) return null;
  return { lat: Number(nLat.toFixed(6)), lng: Number(nLng.toFixed(6)) };
}

/**
 * Adres (veya varsa müşteri GPS koordinatı) için araç yolu mesafesi (km) ve süre (dk) bulur.
 */
export async function getDrivingDistance(address, neighborhood, deliverySettings, coords = null) {
  const s = deliverySettings || DEFAULT_DELIVERY_SETTINGS;
  const store = { lat: s.storeLat, lng: s.storeLng };
  const nhObj = findNeighborhood(neighborhood, address);
  const rawGpsPoint = coords ? normalizeCustomerCoords(coords.lat, coords.lng) : null;

  // GÜVENLİK & UZAKTAN SİPARİŞ KORUMASI:
  // 1) Müşteri uzak bir mahalle seçip sahte olarak dükkan yakınına GPS gönderirse sahte GPS yoksayılır.
  // 2) Müşteri başka bir ilçe/şehirden (ör. İzmir merkezden) Torbalı'daki bir mahalleye sipariş veriyorsa
  //    (GPS seçilen mahalleden > 8 km uzaktaysa) cihaz GPS'i yüzünden geçerli Torbalı bölgesi menzil dışı sayılmaz.
  let gpsPoint = rawGpsPoint;
  if (
    rawGpsPoint &&
    nhObj &&
    Number.isFinite(nhObj.lat) &&
    Number.isFinite(nhObj.lng)
  ) {
    const gpsToRegionKm = haversineKm(rawGpsPoint.lat, rawGpsPoint.lng, nhObj.lat, nhObj.lng);
    const storeToGpsKm = haversineKm(store.lat, store.lng, rawGpsPoint.lat, rawGpsPoint.lng);
    const storeToRegionKm = haversineKm(store.lat, store.lng, nhObj.lat, nhObj.lng);
    if ((gpsToRegionKm > 3.5 && storeToGpsKm + 2.0 < storeToRegionKm) || gpsToRegionKm > 8.0) {
      gpsPoint = null;
    }
  }

  const cacheKey = [
    gpsPoint ? `gps:${gpsPoint.lat.toFixed(4)},${gpsPoint.lng.toFixed(4)}` : String(address || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim(),
    nhObj?.name || '',
    store.lat.toFixed(5),
    store.lng.toFixed(5)
  ].join('|');

  const cached = cacheGet(routeCache, cacheKey);
  if (cached) return cached;

  let result = null;

  // 0) Müşteri GPS koordinatı verdiyse doğrudan koordinattan araç yolu ölç (en hassas)
  if (gpsPoint) {
    try {
      const g = await googleDistanceMatrixCoords(store, gpsPoint);
      if (g) result = { ...g, source: 'gps-google', approximate: false };
    } catch (err) {
      console.warn('Google GPS distance warning:', err?.message);
    }
    if (!result) {
      try {
        const r = await osrmDrivingRoute(store, gpsPoint);
        if (r) result = { ...r, source: 'gps-osrm', approximate: false };
      } catch (err) {
        console.warn('OSRM GPS route warning:', err?.message);
      }
    }
    if (!result) {
      const straightKm = haversineKm(store.lat, store.lng, gpsPoint.lat, gpsPoint.lng);
      const km = straightKm * ROAD_FACTOR;
      result = { distanceKm: km, durationMin: (km / 30) * 60, source: 'gps-straight', approximate: true };
    }
  }

  // 1) Google Distance Matrix (adres metninden)
  if (!result) {
    try {
      const g = await googleDistanceMatrix(store, address, nhObj);
      if (g) result = { ...g, source: 'google', approximate: false };
    } catch (err) {
      console.warn('Google distance warning:', err?.message);
    }
  }

  // 2) Açık sokak adresi girildiyse Nominatim + OSRM ile sokak bazlı ölç
  const streetOnly = String(address || '').replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  if (!result && streetOnly.length >= 5) {
    const point = await geocodeAddress(address, neighborhood);
    if (point) {
      const straightKm = haversineKm(store.lat, store.lng, point.lat, point.lng);
      // Yanlış şehirde eşleşme koruması: mahalle biliniyorsa ve sonuç absürt uzaksa güvenme
      const suspicious =
        nhObj && Number.isFinite(nhObj.approxKm) && straightKm > nhObj.approxKm * 2.5 + 5;
      if (!suspicious) {
        try {
          const r = await osrmDrivingRoute(store, point);
          if (r) result = { ...r, source: 'osrm', approximate: false };
        } catch (err) {
          console.warn('OSRM route warning:', err?.message);
        }
        if (!result) {
          const km = straightKm * ROAD_FACTOR;
          result = { distanceKm: km, durationMin: (km / 30) * 60, source: 'straight-line', approximate: true };
        }
      }
    }
  }

  // 3) Seçilen bölgenin (mahalle) gerçek koordinatı ile dükkan sabit koordinatı arası ölçüm
  if (!result && nhObj && Number.isFinite(nhObj.lat) && Number.isFinite(nhObj.lng)) {
    const regionPoint = { lat: nhObj.lat, lng: nhObj.lng };
    try {
      const g = await googleDistanceMatrixCoords(store, regionPoint);
      if (g) result = { ...g, source: 'region-route', approximate: false };
    } catch {}
    if (!result) {
      try {
        const r = await osrmDrivingRoute(store, regionPoint);
        if (r) result = { ...r, source: 'region-route', approximate: false };
      } catch (err) {
        console.warn('OSRM region route warning:', err?.message);
      }
    }
    if (!result) {
      const straightKm = haversineKm(store.lat, store.lng, regionPoint.lat, regionPoint.lng);
      const km = straightKm * ROAD_FACTOR;
      result = { distanceKm: km, durationMin: (km / 30) * 60, source: 'region-coords', approximate: true };
    }
  }

  // 4) Mahalle yedek yaklaşık mesafesi
  if (!result && nhObj && Number.isFinite(nhObj.approxKm)) {
    result = {
      distanceKm: nhObj.approxKm,
      durationMin: (nhObj.approxKm / 30) * 60,
      source: 'neighborhood',
      approximate: true
    };
  }

  if (!result) {
    // Önbelleğe alma: servis tekrar erişilebilir olduğunda yeniden denensin
    return {
      distanceKm: DEFAULT_UNKNOWN_KM,
      durationMin: (DEFAULT_UNKNOWN_KM / 30) * 60,
      source: 'default',
      approximate: true
    };
  }

  result.distanceKm = Math.round(result.distanceKm * 10) / 10;
  result.durationMin = Math.max(1, Math.round(result.durationMin));
  if (result.source !== 'neighborhood') cacheSet(routeCache, cacheKey, result);
  return result;
}

/**
 * Seçilen bölge, yazılan açık adres (sokak/mahalle) ve GPS konumunun birbirini
 * tutup tutmadığını kontrol eder (Akıllı Hibrit Konum/Bölge Doğrulama).
 */
export async function verifyRegionConsistency({
  selectedNeighborhood = '',
  address = '',
  lat = null,
  lng = null,
  deliverySettings = null
} = {}) {
  const s = deliverySettings || DEFAULT_DELIVERY_SETTINGS;
  const regionMinAmounts = s.regionMinAmounts || {};
  const selectedNh = findNeighborhood(selectedNeighborhood, address);
  const selectedName = selectedNh?.name || String(selectedNeighborhood || '').trim();
  const textDetectedNh = detectNeighborhoodFromAddressText(address);

  const gpsPoint = normalizeCustomerCoords(lat, lng);
  let gpsNeighborhood = null;
  let gpsGapKm = null;

  if (gpsPoint) {
    try {
      const reversed = await reverseGeocodeCoords(gpsPoint.lat, gpsPoint.lng);
      if (reversed?.matchedNeighborhood) {
        gpsNeighborhood = reversed.matchedNeighborhood;
      }
    } catch {}
    if (selectedNh && Number.isFinite(selectedNh.lat) && Number.isFinite(selectedNh.lng)) {
      gpsGapKm = Math.round(haversineKm(gpsPoint.lat, gpsPoint.lng, selectedNh.lat, selectedNh.lng) * 10) / 10;
    }
  }

  const addressMismatch = Boolean(
    textDetectedNh && selectedNh && textDetectedNh.name !== selectedNh.name
  );
  const gpsMismatch = Boolean(
    gpsNeighborhood &&
    gpsNeighborhood !== 'Diğer / Açık Adres' &&
    selectedNh &&
    gpsNeighborhood !== selectedNh.name &&
    (gpsGapKm === null || gpsGapKm >= 1.5)
  );

  const selectedMinOrder = getEffectiveRegionMinAmount(selectedName, regionMinAmounts);
  const detectedNeighborhood = addressMismatch
    ? textDetectedNh.name
    : gpsMismatch
      ? gpsNeighborhood
      : null;
  const detectedMinOrder = detectedNeighborhood
    ? getEffectiveRegionMinAmount(detectedNeighborhood, regionMinAmounts)
    : 0;
  const effectiveMinOrder = Math.max(selectedMinOrder, detectedMinOrder);
  const effectiveNeighborhood =
    detectedMinOrder > selectedMinOrder && detectedNeighborhood
      ? detectedNeighborhood
      : selectedName;

  let status = 'unverified';
  let warningMessage = '';
  if (addressMismatch) {
    status = 'mismatch_address';
    warningMessage = `Yazdığınız açık adres ${textDetectedNh.name} bölgesinde görünüyor. Minimum sipariş tutarı bu bölgeye göre (₺${effectiveMinOrder}) hesaplanır.`;
  } else if (gpsMismatch) {
    status = 'mismatch_gps';
    warningMessage = `Konumunuz ${gpsNeighborhood} bölgesinde görünüyor (${selectedNh.name} seçtiniz). Başka bir adrese kayıt/sipariş veriyorsanız devam edebilirsiniz.`;
  } else if (gpsNeighborhood || textDetectedNh) {
    status = 'matched';
  }

  return {
    status,
    selectedNeighborhood: selectedName,
    detectedNeighborhood,
    gpsNeighborhood,
    addressNeighborhood: textDetectedNh?.name || null,
    gpsGapKm,
    selectedMinOrder,
    detectedMinOrder,
    effectiveNeighborhood,
    effectiveMinOrder,
    warningMessage
  };
}

/**
 * Tam teslimat teklifi: mesafe + ücret + menzil kontrolü + bölge uyum doğrulaması.
 */
export async function getDeliveryQuote({
  address,
  neighborhood = '',
  orderAmount = 0,
  settings,
  lat = null,
  lng = null
} = {}) {
  const delivery = settings ? normalizeDeliverySettings(settings) : (await loadDeliverySettings()).delivery;
  const regionCheck = await verifyRegionConsistency({
    selectedNeighborhood: neighborhood,
    address,
    lat,
    lng,
    deliverySettings: delivery
  });

  if (!delivery.deliveryPricingEnabled) {
    return {
      enabled: false,
      distanceKm: null,
      durationMin: null,
      fee: 0,
      minOrderAmount: 0,
      regionMinOrder: regionCheck.effectiveMinOrder,
      effectiveMinOrder: regionCheck.effectiveMinOrder,
      regionCheck,
      outOfRange: false,
      maxKm: delivery.deliveryMaxKm,
      source: 'disabled',
      approximate: false,
      freeReason: 'disabled',
      tariff: describeDeliveryTariff(delivery)
    };
  }

  const route = await getDrivingDistance(address, neighborhood, delivery, { lat, lng });
  let pricing = calculateDeliveryFee(route.distanceKm, delivery, orderAmount);
  const selectedNh = findNeighborhood(neighborhood, address);

  const maxTierKm =
    delivery.deliveryPricingMode === 'tiers' && Array.isArray(delivery.deliveryTiers)
      ? delivery.deliveryTiers.reduce((mx, t) => Math.max(mx, Number(t.maxKm) || 0), 0)
      : 0;
  let effectiveMaxKm =
    delivery.deliveryPricingMode === 'tiers'
      ? Math.max(delivery.deliveryMaxKm, maxTierKm)
      : delivery.deliveryMaxKm;

  // Listeli Torbalı mahalleleri/köyleri (ör. Demirci, Dirmil, Bozköy vb.) eski 15 km ayarı yüzünden
  // menzil dışı kalmasın (40 km içindeyse son kademeye göre teslimata izin ver)
  if (pricing.outOfRange && selectedNh && selectedNh.approxKm !== null && route.distanceKm <= 40) {
    const extendedSettings = {
      ...delivery,
      deliveryMaxKm: Math.max(effectiveMaxKm, 40)
    };
    const fallbackKm =
      delivery.deliveryPricingMode === 'tiers' && maxTierKm > 0
        ? Math.min(route.distanceKm, maxTierKm)
        : route.distanceKm;
    pricing = calculateDeliveryFee(fallbackKm, extendedSettings, orderAmount);
    pricing.outOfRange = false;
    effectiveMaxKm = Math.max(effectiveMaxKm, 40);
  }

  const distanceMin = Number(pricing.minOrderAmount) || 0;
  const effectiveMinOrder = Math.max(regionCheck.effectiveMinOrder, distanceMin);

  return {
    enabled: true,
    mode: delivery.deliveryPricingMode,
    distanceKm: route.distanceKm,
    durationMin: route.durationMin,
    fee: pricing.fee,
    minOrderAmount: distanceMin,
    regionMinOrder: regionCheck.effectiveMinOrder,
    effectiveMinOrder,
    regionCheck,
    matchedTier: pricing.matchedTier || null,
    outOfRange: pricing.outOfRange,
    maxKm: effectiveMaxKm,
    source: route.source,
    approximate: route.approximate,
    freeReason: pricing.freeReason,
    tariff: describeDeliveryTariff(delivery)
  };
}

export function clearDeliveryCaches() {
  routeCache.clear();
  geocodeCache.clear();
}

function matchTorbaliRegion(parts = [], lat = null, lng = null) {
  // Koordinat Torbalı sınırları dışındaysa (> 32 km) başka ilçedeki "Karşıyaka / Atatürk / Cumhuriyet" gibi
  // aynı isimli mahallelerle yanlış eşleşmesini önle
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    const distToTorbaliCenter = haversineKm(
      lat,
      lng,
      DEFAULT_DELIVERY_SETTINGS.storeLat,
      DEFAULT_DELIVERY_SETTINGS.storeLng
    );
    if (distToTorbaliCenter > 32) {
      return 'Diğer / Açık Adres';
    }
  }

  const joined = normalizeTurkishText(parts.filter(Boolean).join(' '));

  if (joined) {
    const candidates = TORBALI_NEIGHBORHOODS
      .filter((nh) => nh.approxKm !== null)
      .slice()
      .sort((a, b) => getNeighborhoodBaseSlug(b.name).length - getNeighborhoodBaseSlug(a.name).length);

    for (const nh of candidates) {
      const base = getNeighborhoodBaseSlug(nh.name);
      if (base && joined.includes(base)) {
        return nh.name;
      }
    }
  }

  // İsim eşleşmezse Torbalı sınırları içindeki en yakın mahalle merkezini bul (maks 6.5 km)
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    let bestName = null;
    let bestDist = Infinity;
    for (const nh of TORBALI_NEIGHBORHOODS) {
      if (!Number.isFinite(nh.lat) || !Number.isFinite(nh.lng)) continue;
      const d = haversineKm(lat, lng, nh.lat, nh.lng);
      if (d < bestDist) {
        bestDist = d;
        bestName = nh.name;
      }
    }
    if (bestName && bestDist <= 6.5) {
      return bestName;
    }
  }

  return 'Diğer / Açık Adres';
}

/**
 * GPS koordinatını (enlem, boylam) okunabilir açık adrese ve Torbalı bölgesine çevirir.
 */
export async function reverseGeocodeCoords(lat, lng) {
  const point = normalizeCustomerCoords(lat, lng);
  if (!point) return null;

  const cacheKey = `rev:${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
  const cached = cacheGet(geocodeCache, cacheKey);
  if (cached) return cached;

  let result = null;

  // 1) Google Geocoding API (tanımlıysa en yüksek sokak/kapı no isabeti)
  const googleKey = process.env.GOOGLE_MAPS_API_KEY;
  if (googleKey) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${point.lat},${point.lng}&language=tr&region=tr&key=${googleKey}`;
      const data = await fetchJson(url);
      const first = Array.isArray(data?.results) ? data.results[0] : null;
      if (first?.formatted_address) {
        const compNames = Array.isArray(first.address_components)
          ? first.address_components.map((c) => c.long_name)
          : [];
        const matchedNeighborhood = matchTorbaliRegion([first.formatted_address, ...compNames], point.lat, point.lng);
        result = {
          formattedAddress: String(first.formatted_address).replace(/,\s*Türkiye$/i, '').trim(),
          matchedNeighborhood,
          lat: point.lat,
          lng: point.lng,
          source: 'google'
        };
      }
    } catch (err) {
      console.warn('Google reverse geocode warning:', err?.message);
    }
  }

  // 2) OpenStreetMap Nominatim Reverse (ücretsiz, anahtarsız)
  if (!result) {
    try {
      const base = process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
      const url = `${base}/reverse?format=jsonv2&lat=${point.lat}&lon=${point.lng}&accept-language=tr&addressdetails=1&zoom=18`;
      const data = await fetchJson(url);
      const addr = data?.address || {};
      const road = addr.road || addr.pedestrian || addr.residential || addr.footway || addr.path || '';
      const houseNo = addr.house_number ? `No:${addr.house_number}` : '';
      const streetPart = [road, houseNo].filter(Boolean).join(' ').trim();
      const suburb = addr.neighbourhood || addr.suburb || addr.quarter || addr.village || addr.hamlet || '';
      const district = addr.town || addr.city_district || addr.county || '';
      const city = addr.province || addr.state || addr.city || '';

      const matchedNeighborhood = matchTorbaliRegion([suburb, district, data?.display_name], point.lat, point.lng);
      const cleanParts = [streetPart, suburb, district, city]
        .map((s) => String(s || '').trim())
        .filter(Boolean);
      const uniqueParts = [...new Set(cleanParts)];
      const formattedAddress =
        uniqueParts.join(', ') ||
        String(data?.display_name || '')
          .split(',')
          .slice(0, 4)
          .join(', ')
          .trim() ||
        `Konum (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`;

      result = {
        formattedAddress,
        matchedNeighborhood,
        lat: point.lat,
        lng: point.lng,
        source: 'nominatim'
      };
    } catch (err) {
      console.warn('Nominatim reverse geocode warning:', err?.message);
    }
  }

  if (!result) {
    result = {
      formattedAddress: `Konum (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`,
      matchedNeighborhood: matchTorbaliRegion([], point.lat, point.lng),
      lat: point.lat,
      lng: point.lng,
      source: 'coords'
    };
  }

  cacheSet(geocodeCache, cacheKey, result);
  return result;
}
