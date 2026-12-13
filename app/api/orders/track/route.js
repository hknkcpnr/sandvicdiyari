import { db } from '@/lib/db';
import { rawPrisma, formatPrismaOrder } from '@/lib/prisma';
import {
  NotFoundError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { checkRateLimit } from '@/lib/security/auth';
import { sanitizeText } from '@/lib/security/validation';
import { normalizeOrderNumberInput } from '@/lib/orderNumber';

export const dynamic = 'force-dynamic';

// Telefon karşılaştırması: son 10 hane (0 / +90 ön ekinden bağımsız)
function phoneKey(value) {
  return String(value || '').replace(/\D/g, '').slice(-10);
}

const NOT_FOUND_MESSAGE =
  'Bu sipariş numarası ve telefon numarasıyla eşleşen bir sipariş bulunamadı. Bilgileri kontrol edip tekrar deneyin.';

/**
 * Misafir sipariş sorgulama.
 * Güvenlik: Sipariş numarası VE siparişte kullanılan telefon numarası birlikte eşleşmelidir.
 * Eşleşmeyen her durumda aynı genel mesaj döner (numara tahmini/enumeration engellenir).
 */
export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/orders/track',
      maxRequests: 10,
      windowMs: 60 * 1000
    });

    const body = await parseJsonBody(request);
    const sanitizedRaw = sanitizeText(body.orderNo || '', 32, 'orderNo', '/api/orders/track')
      .replace(/^#/, '')
      .trim();
    const rawOrderNo = normalizeOrderNumberInput(sanitizedRaw);
    const inputPhone = phoneKey(body.phone);

    if (!rawOrderNo || rawOrderNo.length < 2) {
      throw new ValidationError('Lütfen geçerli bir sipariş numarası girin (Örn: HK-1).');
    }
    if (inputPhone.length !== 10) {
      throw new ValidationError('Lütfen siparişte kullandığınız telefon numarasını eksiksiz girin.');
    }

    const candidateSet = new Set([rawOrderNo]);
    if (sanitizedRaw) {
      candidateSet.add(sanitizedRaw.toUpperCase());
    }
    if (/^[A-Z]{2}\d+$/.test(rawOrderNo)) {
      candidateSet.add(`${rawOrderNo.slice(0, 2)}-${rawOrderNo.slice(2)}`);
    }
    if (/^\d+$/.test(rawOrderNo)) {
      candidateSet.add(`SD-${rawOrderNo}`);
    }
    const candidates = Array.from(candidateSet);

    let order = null;
    try {
      const pgOrder = await rawPrisma.order.findFirst({
        where: {
          OR: candidates.flatMap((c) => [
            { orderNumber: { equals: c, mode: 'insensitive' } },
            { id: { equals: c, mode: 'insensitive' } }
          ])
        },
        include: { items: true, statusHistory: true }
      });
      if (pgOrder) order = formatPrismaOrder(pgOrder);
    } catch {
      order = null;
    }

    if (!order) {
      for (const c of candidates) {
        try {
          const local = db.getOrderById(c);
          if (local) {
            order = local;
            break;
          }
        } catch {}
      }
    }

    if (!order || phoneKey(order.customerPhone || order.phone) !== inputPhone) {
      throw new NotFoundError(NOT_FOUND_MESSAGE);
    }

    // KVKK veri minimizasyonu: müşteri takip ekranına yalnızca gerekli alanları döndür
    // (iç personel isimleri, userEmail, açık adres ve dahili sistem notları dışarı sızmaz)
    const safeItems = Array.isArray(order.items)
      ? order.items.map((it) => ({
          name: it?.name || 'Ürün',
          quantity: Number(it?.quantity) || 1,
          price: Number(it?.price) || 0,
          ...(typeof it?.details === 'string' && it.details ? { details: it.details } : {})
        }))
      : [];

    const safeHistory = Array.isArray(order.statusHistory)
      ? order.statusHistory.map((h) => ({
          status: h?.status || '',
          timestamp: h?.timestamp || null
        }))
      : [];

    const publicOrder = {
      id: order.id,
      orderNumber: order.orderNumber || order.id,
      status: order.status || 'Yeni',
      customerName: order.customerName || 'Müşteri',
      paymentMethod: order.paymentMethod || 'Kapıda Nakit',
      paymentStatus: order.paymentStatus || 'Bekleniyor',
      subtotal: Number(order.subtotal || 0),
      deliveryFee: Number(order.deliveryFee || 0),
      total: Number(order.total || 0),
      courierEta: order.courierEta || order.estimatedDeliveryTime || null,
      estimatedDeliveryTime: order.estimatedDeliveryTime || order.courierEta || null,
      date: order.date || null,
      createdAt: order.createdAt || null,
      updatedAt: order.updatedAt || null,
      items: safeItems,
      statusHistory: safeHistory
    };

    return jsonSuccess({ data: publicOrder });
  } catch (error) {
    return handleApiError(error, '/api/orders/track', request);
  }
}
