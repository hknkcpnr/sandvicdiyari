import { prisma } from '@/lib/prisma';
import { checkRateLimit, requireAnyAdminPermission } from '@/lib/security/auth';
import { logUserActivity } from '@/lib/activityLogger';
import {
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import {
  assertNoSqlInjection,
  sanitizeText
} from '@/lib/security/validation';
import {
  getCachedProducts,
  setCachedProducts,
  invalidateProductCache
} from '@/lib/productCache';

const PUBLIC_PRODUCT_SELECT = {
  id: true,
  name: true,
  desc: true,
  price: true,
  category: true,
  badge: true,
  image: true,
  calories: true,
  prepTime: true,
  rating: true,
  stock: true,
  trackStock: true,
  isAvailable: true,
  criticalThreshold: true,
  options: true,
  createdAt: true,
  updatedAt: true
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const includeAudio =
      searchParams.get('includeAudio') === '1' || searchParams.get('includeAudio') === 'true';

    if (category) {
      assertNoSqlInjection(category, 'category', '/api/products');
    }

    const cacheKey = `${category || 'all'}:${includeAudio ? 'full' : 'public'}`;
    const cached = getCachedProducts(cacheKey);
    if (cached) {
      return jsonSuccess({
        count: cached.length,
        data: cached,
        cached: true
      });
    }

    let products = await prisma.product.findMany({
      where: category ? { category } : undefined,
      orderBy: { id: 'asc' },
      ...(includeAudio ? {} : { select: PUBLIC_PRODUCT_SELECT })
    });

    if (!includeAudio && Array.isArray(products)) {
      products = products.map((p) => ({
        ...p,
        audioUrl: '',
        recipe: []
      }));
    }

    setCachedProducts(cacheKey, products);

    return jsonSuccess({
      count: products.length,
      data: products
    });
  } catch (error) {
    return handleApiError(error, '/api/products', request);
  }
}

export async function POST(request) {
  try {
    requireAnyAdminPermission(request, ['products', 'product_add'], '/api/products');
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/products',
      maxRequests: 30,
      windowMs: 60 * 1000
    });
    const body = await parseJsonBody(request);
    const name = sanitizeText(body.name, 191, 'Ürün Adı', '/api/products');
    const desc = sanitizeText(body.description || body.desc || 'Özel şef sandviçimiz.', 500, 'Açıklama', '/api/products');
    const category = sanitizeText(body.category || 'sandwich', 64, 'Kategori', '/api/products');
    const badge = body.badge ? sanitizeText(body.badge, 64, 'Rozet', '/api/products') : null;
    let image = 'https://images.unsplash.com/photo-1509722747041-616f39b57569?w=500';
    if (typeof body.image === 'string' && body.image.trim()) {
      const rawImg = body.image.trim();
      if (
        rawImg.startsWith('data:image/') ||
        rawImg.startsWith('http://') ||
        rawImg.startsWith('https://') ||
        rawImg.startsWith('/')
      ) {
        image = rawImg.slice(0, 10000000);
      }
    }
    const calories = sanitizeText(body.calories || '450 kcal', 64, 'Kalori', '/api/products');
    const prepTime = sanitizeText(body.prepTime || '15 dk', 64, 'Hazırlama Süresi', '/api/products');

    const numericPrice = Number(body.price);
    if (!name || Number.isNaN(numericPrice) || numericPrice <= 0 || numericPrice > 25000) {
      throw new ValidationError('Geçerli bir ürün adı ve pozitif bir fiyat (₺) zorunludur.');
    }

    const stock = Math.max(0, Math.min(99999, typeof body.stock !== 'undefined' ? Number(body.stock) : 25));
    const criticalThreshold = Math.max(
      0,
      Math.min(1000, typeof body.criticalThreshold !== 'undefined' ? Number(body.criticalThreshold) : 5)
    );

    const rawTags = Array.isArray(body.ingredients)
      ? body.ingredients
      : Array.isArray(body.options)
      ? body.options.filter((t) => typeof t === 'string')
      : [];
    const cleanTags = rawTags
      .filter((t) => typeof t === 'string')
      .map((t) => sanitizeText(t, 60, 'İçerik Etiketi', '/api/products'))
      .filter(Boolean)
      .slice(0, 40);

    const rawSandwichTags = Array.isArray(body.sandwichIngredients)
      ? body.sandwichIngredients
      : [];
    const cleanSandwichTags = rawSandwichTags
      .filter((t) => typeof t === 'string')
      .map((t) => sanitizeText(t, 60, 'Sandviç İçeriği', '/api/products'))
      .filter(Boolean)
      .slice(0, 40);

    const rawImageZoom = Number(body.imageZoom ?? 100);
    const cleanImageZoom = Number.isFinite(rawImageZoom)
      ? Math.min(180, Math.max(50, Math.round(rawImageZoom)))
      : 100;
    const rawImageFit = String(body.imageFit || 'auto').trim().toLowerCase();
    const cleanImageFit = ['auto', 'cover', 'contain'].includes(rawImageFit) ? rawImageFit : 'auto';

    const cleanOptions = [
      ...cleanTags,
      ...(cleanSandwichTags.length > 0
        ? [{ type: 'sandwich_ingredients', items: cleanSandwichTags }]
        : []),
      ...(cleanImageZoom !== 100 || cleanImageFit !== 'auto'
        ? [{ type: 'image_display', zoom: cleanImageZoom, fit: cleanImageFit }]
        : [])
    ];

    let audioUrl = '';
    if (typeof body.audioUrl === 'string' && body.audioUrl.trim()) {
      const rawAudio = body.audioUrl.trim();
      if (
        rawAudio.startsWith('data:audio/') ||
        rawAudio.startsWith('data:video/') ||
        rawAudio.startsWith('data:application/octet-stream') ||
        rawAudio.startsWith('http://') ||
        rawAudio.startsWith('https://') ||
        rawAudio.startsWith('/')
      ) {
        audioUrl = rawAudio.slice(0, 5000000);
      }
    }

    const newProduct = await prisma.product.create({
      data: {
        name,
        desc,
        price: Number(numericPrice.toFixed(2)),
        category,
        badge,
        image,
        audioUrl,
        calories,
        prepTime,
        rating: 5.0,
        stock,
        trackStock: typeof body.trackStock === 'boolean' ? body.trackStock : true,
        isAvailable: typeof body.isAvailable === 'boolean' ? body.isAvailable : stock > 0,
        criticalThreshold,
        options: cleanOptions,
        ingredients: cleanTags,
        sandwichIngredients: cleanSandwichTags,
        imageZoom: cleanImageZoom,
        imageFit: cleanImageFit
      }
    });

    invalidateProductCache();

    await logUserActivity({
      req: request,
      action: 'PRODUCT_ADD',
      category: 'MENU',
      level: 'INFO',
      message: `Menüye yeni ürün eklendi: "${newProduct.name}" (${newProduct.price} ₺, Stok: ${newProduct.stock})`,
      details: {
        productId: newProduct.id,
        name: newProduct.name,
        price: newProduct.price,
        category: newProduct.category
      }
    });

    return jsonSuccess(
      {
        message: 'Yeni ürün başarıyla eklendi.',
        data: newProduct
      },
      201
    );
  } catch (error) {
    return handleApiError(error, '/api/products', request);
  }
}
