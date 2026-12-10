import { checkRateLimit, requireAdminPermission } from '@/lib/security/auth';
import { ValidationError, handleApiError, jsonSuccess, parseJsonBody } from '@/lib/security/errors';
import { sanitizeText } from '@/lib/security/validation';
import { getDeliveryQuote, geocodeAddress, clearDeliveryCaches } from '@/lib/deliveryDistance';

export const dynamic = 'force-dynamic';

/**
 * POST /api/delivery/quote
 * Body: { address, neighborhood?, orderAmount? }
 * Dükkan konumuna olan araç yolu mesafesini ve teslimat ücretini döndürür.
 *
 * Yönetici: { action: 'geocode-store', address } → dükkan adresinin koordinatlarını bulur.
 */
export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/delivery/quote',
      maxRequests: 40,
      windowMs: 60 * 1000
    });

    const body = await parseJsonBody(request);
    const address = sanitizeText(body.address || '', 400, 'Adres', '/api/delivery/quote');

    if (body.action === 'geocode-store') {
      requireAdminPermission(request, 'settings', '/api/delivery/quote');
      if (!address || address.length < 5) {
        throw new ValidationError('Lütfen dükkan adresini giriniz.');
      }
      const point = await geocodeAddress(address, '');
      if (!point) {
        throw new ValidationError(
          'Adres haritada bulunamadı. Koordinatları Google Haritalar üzerinden kopyalayıp elle girebilirsiniz.'
        );
      }
      clearDeliveryCaches();
      return jsonSuccess({ data: { lat: point.lat, lng: point.lng, label: point.label } });
    }

    const lat = body.lat !== undefined && body.lat !== null && body.lat !== '' ? Number(body.lat) : null;
    const lng = body.lng !== undefined && body.lng !== null && body.lng !== '' ? Number(body.lng) : null;
    const hasValidGps =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;

    const neighborhood = sanitizeText(body.neighborhood || '', 120, 'Mahalle', '/api/delivery/quote');
    const hasRegion = Boolean(neighborhood && neighborhood !== 'Diğer / Açık Adres');

    if (!hasValidGps && !hasRegion && (!address || address.replace(/^\s*\[[^\]]*\]\s*/, '').trim().length < 5)) {
      throw new ValidationError('Teslimat ücretini hesaplamak için bölge seçiniz veya açık adresinizi giriniz.');
    }
    const orderAmount = Math.max(0, Math.min(100000, Number(body.orderAmount) || 0));

    const quote = await getDeliveryQuote({
      address,
      neighborhood,
      orderAmount,
      lat: hasValidGps ? lat : null,
      lng: hasValidGps ? lng : null
    });
    return jsonSuccess({ data: quote });
  } catch (error) {
    return handleApiError(error, '/api/delivery/quote', request);
  }
}
