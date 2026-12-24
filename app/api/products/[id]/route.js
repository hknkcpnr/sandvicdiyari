import { prisma } from '@/lib/prisma';
import { db } from '@/lib/db';
import { checkRateLimit, requireAnyAdminPermission } from '@/lib/security/auth';
import { logUserActivity } from '@/lib/activityLogger';
import {
  NotFoundError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { sanitizeText } from '@/lib/security/validation';
import { invalidateProductCache } from '@/lib/productCache';

export async function GET(request, { params }) {
  try {
    const resolvedParams = await params;
    const rawId = sanitizeText(resolvedParams.id, 64, 'id', '/api/products/[id]');
    const targetId = !Number.isNaN(Number(rawId)) ? Number(rawId) : rawId;

    let product = null;
    try {
      product = await prisma.product.findUnique({ where: { id: targetId } });
    } catch {}

    if (!product) {
      product = db.getProductById(targetId);
    }

    if (!product) {
      throw new NotFoundError('Ürün bulunamadı.');
    }

    return jsonSuccess({ data: product });
  } catch (error) {
    return handleApiError(error, '/api/products/[id]', request);
  }
}

const ALLOWED_PRODUCT_UPDATE_KEYS = new Set([
  'name',
  'desc',
  'price',
  'category',
  'badge',
  'image',
  'calories',
  'prepTime',
  'rating',
  'stock',
  'trackStock',
  'isAvailable',
  'criticalThreshold',
  'options',
  'ingredients',
  'sandwichIngredients',
  'imageZoom',
  'imageFit',
  'recipe',
  'audioUrl',
  'audioName'
]);

export async function PUT(request, { params }) {
  try {
    requireAnyAdminPermission(
      request,
      ['products', 'product_edit', 'manage_prices'],
      '/api/products/[id]'
    );
    checkRateLimit(request, {
      keyPrefix: 'PUT:/api/products',
      maxRequests: 40,
      windowMs: 60 * 1000
    });
    const resolvedParams = await params;
    const rawId = sanitizeText(resolvedParams.id, 64, 'id', '/api/products/[id]');
    const targetId = !Number.isNaN(Number(rawId)) ? Number(rawId) : rawId;
    const body = await parseJsonBody(request);

    // Mass Assignment koruması: yalnızca izin verilen ürün alanlarını kopyala
    const sanitizedUpdates = {};
    for (const [k, v] of Object.entries(body)) {
      if (ALLOWED_PRODUCT_UPDATE_KEYS.has(k)) {
        sanitizedUpdates[k] = v;
      }
    }
    if (typeof body.name !== 'undefined') {
      sanitizedUpdates.name = sanitizeText(body.name, 191, 'Ürün Adı', '/api/products/[id]');
      if (!sanitizedUpdates.name) {
        throw new ValidationError('Ürün adı boş bırakılamaz.');
      }
    }
    if (typeof body.desc !== 'undefined') {
      sanitizedUpdates.desc = sanitizeText(body.desc, 500, 'Açıklama', '/api/products/[id]');
    } else if (typeof body.description !== 'undefined') {
      sanitizedUpdates.desc = sanitizeText(body.description, 500, 'Açıklama', '/api/products/[id]');
    }
    delete sanitizedUpdates.description;
    if (typeof body.image === 'string' && body.image.trim()) {
      const rawImg = body.image.trim();
      if (
        rawImg.startsWith('data:image/') ||
        rawImg.startsWith('http://') ||
        rawImg.startsWith('https://') ||
        rawImg.startsWith('/')
      ) {
        sanitizedUpdates.image = rawImg.slice(0, 10000000);
      }
    }
    if (typeof body.price !== 'undefined') {
      const p = Number(body.price);
      if (Number.isNaN(p) || p <= 0 || p > 25000) {
        throw new ValidationError('Ürün fiyatı 0 ile 25.000 ₺ arasında olmalıdır.');
      }
      sanitizedUpdates.price = Number(p.toFixed(2));
    }
    if (
      Array.isArray(body.ingredients) ||
      Array.isArray(body.options) ||
      Array.isArray(body.sandwichIngredients) ||
      typeof body.imageZoom !== 'undefined' ||
      typeof body.imageFit !== 'undefined'
    ) {
      const rawTags = Array.isArray(body.ingredients)
        ? body.ingredients
        : Array.isArray(body.options)
        ? body.options.filter((t) => typeof t === 'string')
        : [];
      const cleanTags = rawTags
        .filter((t) => typeof t === 'string')
        .map((t) => sanitizeText(t, 60, 'İçerik Etiketi', '/api/products/[id]'))
        .filter(Boolean)
        .slice(0, 40);

      const rawSandwichTags = Array.isArray(body.sandwichIngredients)
        ? body.sandwichIngredients
        : Array.isArray(body.options)
        ? body.options.find(
            (o) => o && typeof o === 'object' && o.type === 'sandwich_ingredients' && Array.isArray(o.items)
          )?.items || []
        : [];
      const cleanSandwichTags = rawSandwichTags
        .filter((t) => typeof t === 'string')
        .map((t) => sanitizeText(t, 60, 'Sandviç İçeriği', '/api/products/[id]'))
        .filter(Boolean)
        .slice(0, 40);

      const optImageDisplay = Array.isArray(body.options)
        ? body.options.find((o) => o && typeof o === 'object' && o.type === 'image_display')
        : null;
      const rawImageZoom = Number(body.imageZoom ?? optImageDisplay?.zoom ?? 100);
      const cleanImageZoom = Number.isFinite(rawImageZoom)
        ? Math.min(180, Math.max(50, Math.round(rawImageZoom)))
        : 100;
      const rawImageFit = String(body.imageFit ?? optImageDisplay?.fit ?? 'auto').trim().toLowerCase();
      const cleanImageFit = ['auto', 'cover', 'contain'].includes(rawImageFit) ? rawImageFit : 'auto';

      const storedOptions = [
        ...cleanTags,
        ...(cleanSandwichTags.length > 0
          ? [{ type: 'sandwich_ingredients', items: cleanSandwichTags }]
          : []),
        ...(cleanImageZoom !== 100 || cleanImageFit !== 'auto'
          ? [{ type: 'image_display', zoom: cleanImageZoom, fit: cleanImageFit }]
          : [])
      ];

      sanitizedUpdates.options = storedOptions;
      sanitizedUpdates.ingredients = cleanTags;
      sanitizedUpdates.sandwichIngredients = cleanSandwichTags;
      sanitizedUpdates.imageZoom = cleanImageZoom;
      sanitizedUpdates.imageFit = cleanImageFit;
    }
    if (typeof body.audioUrl === 'string') {
      const rawAudio = body.audioUrl.trim();
      if (
        !rawAudio ||
        rawAudio.startsWith('data:audio/') ||
        rawAudio.startsWith('data:video/') ||
        rawAudio.startsWith('data:application/octet-stream') ||
        rawAudio.startsWith('http://') ||
        rawAudio.startsWith('https://') ||
        rawAudio.startsWith('/')
      ) {
        sanitizedUpdates.audioUrl = rawAudio.slice(0, 5000000);
      }
    }

    let updated = null;
    try {
      updated = await prisma.product.update({
        where: { id: targetId },
        data: sanitizedUpdates
      });
    } catch (pgErr) {
      console.warn('Prisma update product warning:', pgErr?.message);
    }

    try {
      db.updateProduct(targetId, sanitizedUpdates);
    } catch {}

    if (!updated) {
      updated = db.getProductById(targetId);
    }

    if (!updated) {
      throw new NotFoundError('Güncellenecek ürün bulunamadı.');
    }

    invalidateProductCache();

    await logUserActivity({
      req: request,
      action: 'PRODUCT_UPDATE',
      category: 'MENU',
      level: 'INFO',
      message: `"${updated.name}" ürün bilgileri ve fiyatı (${updated.price} ₺) güncellendi.`,
      details: { productId: updated.id, name: updated.name, price: updated.price }
    });

    return jsonSuccess({
      message: 'Ürün bilgileri başarıyla güncellendi.',
      data: updated
    });
  } catch (error) {
    return handleApiError(error, '/api/products/[id]', request);
  }
}

export async function DELETE(request, { params }) {
  try {
    requireAnyAdminPermission(request, ['products', 'product_delete'], '/api/products/[id]');
    checkRateLimit(request, {
      keyPrefix: 'DELETE:/api/products',
      maxRequests: 20,
      windowMs: 60 * 1000
    });
    const resolvedParams = await params;
    const rawId = sanitizeText(resolvedParams.id, 64, 'id', '/api/products/[id]');
    const targetId = !Number.isNaN(Number(rawId)) ? Number(rawId) : rawId;

    try {
      await prisma.product.delete({ where: { id: targetId } });
    } catch (pgErr) {
      console.warn('Prisma delete product warning:', pgErr?.message);
    }

    try {
      db.deleteProduct(targetId);
    } catch {}

    invalidateProductCache();

    await logUserActivity({
      req: request,
      action: 'PRODUCT_DELETE',
      category: 'MENU',
      level: 'WARN',
      message: `Ürün menüden kaldırıldı: ID #${rawId}`,
      details: { productId: targetId }
    });

    return jsonSuccess({
      message: 'Ürün menüden kaldırıldı.'
    });
  } catch (error) {
    return handleApiError(error, '/api/products/[id]', request);
  }
}
