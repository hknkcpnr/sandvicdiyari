import { db, DEFAULT_PRODUCT_OPTIONS } from '@/lib/db';
import { prisma, rawPrisma } from '@/lib/prisma';
import { getOrderPauseState, formatOrderPauseMessage } from '@/lib/orderPause';
import {
  getCachedProducts,
  setCachedProducts,
  getCachedOrders,
  setCachedOrders,
  invalidateOrdersCache,
  getCachedAdminSettings,
  setCachedAdminSettings,
  getCachedOptions,
  setCachedOptions
} from '@/lib/productCache';
import { logUserActivity } from '@/lib/activityLogger';
import {
  AuthenticationError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import {
  assertProtectedApiAccess,
  buildAuthCookieHeader,
  checkRateLimit,
  getOptionalAuthFromRequest,
  signJwtToken
} from '@/lib/security/auth';
import {
  assertNoSqlInjection,
  sanitizeText,
  validateAndPriceOrderPayload
} from '@/lib/security/validation';
import { getDeliveryQuote, loadDeliverySettings } from '@/lib/deliveryDistance';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const phone = searchParams.get('phone');
    const orderNo = searchParams.get('orderNo');
    const userEmail = searchParams.get('userEmail');
    const limitParam = searchParams.get('limit');

    if (status) assertNoSqlInjection(status, 'status', '/api/orders');
    if (phone) assertNoSqlInjection(phone, 'phone', '/api/orders');
    if (orderNo) assertNoSqlInjection(orderNo, 'orderNo', '/api/orders');
    if (userEmail) assertNoSqlInjection(userEmail, 'userEmail', '/api/orders');

    const isCustomerFilteredQuery = Boolean(userEmail || orderNo || phone);
    const auth = assertProtectedApiAccess(request, {
      allowCustomerScoped: isCustomerFilteredQuery,
      endpoint: '/api/orders'
    });

    const isCustomerActor = auth?.type === 'customer';
    const authSub = String(auth?.sub || '').trim();
    const isGuestVerifiedOnly = isCustomerActor && authSub.startsWith('guest_verified:');
    const isGuestOrderScoped = isCustomerActor && authSub.startsWith('guest:');

    // Sipariş oluşturmamış misafir oturumu, aynı e-postaya ait geçmiş üye siparişlerini göremez
    if (isGuestVerifiedOnly) {
      return jsonSuccess({
        count: 0,
        data: []
      });
    }

    const guestScopedOrderId = isGuestOrderScoped ? authSub.slice('guest:'.length).trim() : '';
    const effectiveUserEmail = isCustomerActor
      ? String(auth.email || '').trim().toLowerCase()
      : userEmail
      ? userEmail.trim().toLowerCase()
      : '';
    const effectiveStatus = status ? status.trim() : '';
    const effectivePhone = isCustomerActor ? '' : phone || '';
    const effectiveOrderNo = isGuestOrderScoped ? guestScopedOrderId : isCustomerActor ? '' : orderNo || '';

    const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN;
    const takeLimit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(300, parsedLimit))
      : isCustomerFilteredQuery || isCustomerActor
      ? 50
      : 120;

    const cacheKey = `${effectiveStatus}|${effectivePhone}|${effectiveOrderNo}|${effectiveUserEmail}|${takeLimit}`;
    const cachedOrders = getCachedOrders(cacheKey);
    if (cachedOrders) {
      return jsonSuccess({
        count: cachedOrders.length,
        data: cachedOrders,
        cached: true
      });
    }

    const whereClause = {};
    if (effectiveUserEmail) {
      whereClause.userEmail = { equals: effectiveUserEmail, mode: 'insensitive' };
    }
    if (effectiveStatus) {
      whereClause.status = { equals: effectiveStatus, mode: 'insensitive' };
    }
    if (effectiveOrderNo) {
      const cleanNo = sanitizeText(effectiveOrderNo, 32, 'orderNo', '/api/orders').toUpperCase();
      whereClause.OR = [
        { orderNumber: { contains: cleanNo, mode: 'insensitive' } },
        { id: { contains: cleanNo, mode: 'insensitive' } }
      ];
    }

    let orders = await prisma.order.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      take: takeLimit
    });

    if (effectiveUserEmail) {
      orders = orders.filter(
        o => String(o.userEmail || '').trim().toLowerCase() === effectiveUserEmail
      );
    }

    if (effectiveStatus) {
      orders = orders.filter(o => o.status.toLowerCase() === effectiveStatus.toLowerCase());
    }
    if (effectivePhone) {
      const cleanPhone = effectivePhone.replace(/\D/g, '');
      orders = orders.filter(o => (o.customerPhone || '').replace(/\D/g, '').includes(cleanPhone));
    }
    if (effectiveOrderNo) {
      const cleanNo = sanitizeText(effectiveOrderNo, 32, 'orderNo', '/api/orders').toUpperCase();
      orders = orders.filter(
        o =>
          (o.orderNumber && o.orderNumber.toUpperCase().includes(cleanNo)) ||
          (o.id && String(o.id).toUpperCase().includes(cleanNo))
      );
    }

    setCachedOrders(cacheKey, orders);

    return jsonSuccess({
      count: orders.length,
      data: orders
    });
  } catch (error) {
    return handleApiError(error, '/api/orders', request);
  }
}

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/orders',
      maxRequests: 25,
      windowMs: 60 * 1000
    });

    // Yönetici "Sipariş Alımını Durdur" dediyse yeni sipariş kabul edilmez (sunucu tarafı zorunlu kontrol)
    try {
      let cachedSettings = getCachedAdminSettings();
      if (!cachedSettings && rawPrisma && rawPrisma.systemSetting) {
        const rec = await rawPrisma.systemSetting.findUnique({ where: { key: 'admin_system_settings' } });
        if (rec?.value && typeof rec.value === 'object') {
          cachedSettings = rec.value;
          setCachedAdminSettings(cachedSettings);
        }
      }
      if (cachedSettings) {
        const pauseState = getOrderPauseState(cachedSettings);
        if (pauseState.paused) {
          throw new ValidationError(formatOrderPauseMessage(pauseState));
        }
      }
    } catch (pauseErr) {
      if (pauseErr instanceof ValidationError) throw pauseErr;
      // Ayar okunamazsa sipariş akışını engelleme
    }

    const body = await parseJsonBody(request);
    let pgProducts = getCachedProducts('all:public');
    if (!pgProducts) {
      pgProducts = await prisma.product.findMany({
        select: {
          id: true,
          name: true,
          price: true,
          category: true,
          stock: true,
          trackStock: true,
          isAvailable: true,
          options: true
        }
      });
      if (Array.isArray(pgProducts) && pgProducts.length > 0) {
        setCachedProducts('all:public', pgProducts);
      }
    }
    const catalogProducts = Array.isArray(pgProducts) && pgProducts.length > 0 ? pgProducts : db.getProducts();

    // MESAFEYE DAYALI TESLİMAT ÜCRETİ: İstemcinin gönderdiği ücrete güvenilmez,
    // dükkan ↔ adres arası araç yolu mesafesi sunucuda hesaplanır.
    const rawAddressForQuote = String(body.customerAddress || body.address || '').slice(0, 400);
    const rawCustomerLat = body.customerLat !== undefined && body.customerLat !== null ? Number(body.customerLat) : null;
    const rawCustomerLng = body.customerLng !== undefined && body.customerLng !== null ? Number(body.customerLng) : null;
    let deliveryQuote = null;
    try {
      deliveryQuote = await getDeliveryQuote({
        address: rawAddressForQuote,
        neighborhood: String(body.neighborhood || '').slice(0, 120),
        orderAmount: 0,
        lat: Number.isFinite(rawCustomerLat) ? rawCustomerLat : null,
        lng: Number.isFinite(rawCustomerLng) ? rawCustomerLng : null
      });
    } catch (quoteErr) {
      console.warn('Delivery quote warning:', quoteErr?.message);
    }
    if (deliveryQuote?.outOfRange) {
      throw new ValidationError(
        `Adresiniz dükkanımıza yaklaşık ${deliveryQuote.distanceKm} km uzaklıkta. Paket servis yalnızca ${deliveryQuote.maxKm} km'ye kadar yapılmaktadır.`
      );
    }
    body.deliveryFee = deliveryQuote ? deliveryQuote.fee : 0;
    body.distanceMinOrderAmount = deliveryQuote ? Number(deliveryQuote.minOrderAmount) || 0 : 0;
    body.regionMinOrderAmount =
      deliveryQuote && typeof deliveryQuote.regionMinOrder === 'number'
        ? deliveryQuote.regionMinOrder
        : undefined;
    body.effectiveRegionName = deliveryQuote?.regionCheck?.effectiveNeighborhood || '';
    body.distanceKmForValidation = deliveryQuote?.distanceKm ?? null;

    // Ekstra lezzet, sos ve menü içeceği yetkili fiyatlarını sunucudan oku (fiyat manipülasyonu koruması)
    let authoritativeOptions = getCachedOptions();
    if (!authoritativeOptions) {
      try {
        if (rawPrisma && rawPrisma.systemSetting) {
          const optRec = await rawPrisma.systemSetting.findUnique({ where: { key: 'custom_options' } });
          if (optRec?.value && typeof optRec.value === 'object') {
            authoritativeOptions = optRec.value;
            setCachedOptions(authoritativeOptions);
          }
        }
      } catch {}
    }
    if (!authoritativeOptions) {
      authoritativeOptions = db.getOptions?.() || DEFAULT_PRODUCT_OPTIONS;
    }

    // Server-side validation, XSS/SQLi sanitization, and authoritative price calculation
    const validatedOrder = validateAndPriceOrderPayload(
      body,
      catalogProducts,
      '/api/orders',
      authoritativeOptions
    );

    // "Belirli tutar üzeri ücretsiz teslimat" kuralı (indirim sonrası ürün tutarına göre)
    if (deliveryQuote && deliveryQuote.fee > 0) {
      const { delivery } = await loadDeliverySettings();
      const productAmount = Number((validatedOrder.total - validatedOrder.deliveryFee).toFixed(2));
      if (delivery.deliveryFreeOverAmount > 0 && productAmount >= delivery.deliveryFreeOverAmount) {
        validatedOrder.total = productAmount;
        validatedOrder.deliveryFee = 0;
      }
    }
    if (deliveryQuote?.enabled && deliveryQuote.distanceKm !== null) {
      const distanceTag = `[TESLİMAT: ${deliveryQuote.distanceKm} km • ₺${Number(validatedOrder.deliveryFee).toFixed(2)}]`;
      validatedOrder.orderNote = `${distanceTag}${validatedOrder.orderNote ? ` ${validatedOrder.orderNote}` : ''}`.slice(0, 500);
    }
    const rc = deliveryQuote?.regionCheck;
    if (rc && (rc.status === 'mismatch_gps' || rc.status === 'mismatch_address') && rc.detectedNeighborhood) {
      const regionTag = `[BÖLGE KONTROL: Seçilen ${rc.selectedNeighborhood || '-'} • Tespit ${rc.detectedNeighborhood}]`;
      validatedOrder.orderNote = `${regionTag}${validatedOrder.orderNote ? ` ${validatedOrder.orderNote}` : ''}`.slice(0, 500);
    }

    // ÜYE VEYA E-POSTA ONAYLI MİSAFİR KONTROLÜ
    const auth = getOptionalAuthFromRequest(request);
    const authSub = String(auth?.sub || '').trim();
    const isVerifiedGuestAuth =
      auth?.type === 'customer' &&
      (authSub.startsWith('guest_verified:') || authSub.startsWith('guest:'));
    const isGuestOrder =
      Boolean(body.isGuest) ||
      isVerifiedGuestAuth ||
      (validatedOrder.userEmail && validatedOrder.userEmail.startsWith('misafir_'));

    if (isGuestOrder) {
      const isAllowedGuestOrder = auth?.type === 'admin' || isVerifiedGuestAuth;
      if (!isAllowedGuestOrder) {
        throw new AuthenticationError(
          'Misafir siparişi oluşturabilmek için önce e-posta adresinize gönderilen tek kullanımlık doğrulama kodunu onaylamanız gerekmektedir.'
        );
      }

      if (isVerifiedGuestAuth) {
        const verifiedGuestEmail = String(auth.email || '').trim().toLowerCase();
        if (!verifiedGuestEmail || !verifiedGuestEmail.includes('@')) {
          throw new AuthenticationError(
            'Misafir e-posta doğrulaması geçersiz. Lütfen tek kullanımlık kod ile tekrar doğrulayınız.'
          );
        }
        validatedOrder.userEmail = verifiedGuestEmail;

        // Engellenmiş hesap kontrolü
        let pgBlocked = false;
        let blockReason = '';
        try {
          if (rawPrisma && rawPrisma.user) {
            const existingPg = await rawPrisma.user.findFirst({
              where: { email: { equals: verifiedGuestEmail, mode: 'insensitive' } },
              select: { isBlocked: true, blockReason: true }
            });
            if (existingPg?.isBlocked) {
              pgBlocked = true;
              blockReason = existingPg.blockReason || '';
            }
          }
        } catch {}
        const localMember = db.findUserByEmail(verifiedGuestEmail);
        if (pgBlocked || localMember?.isBlocked) {
          throw new AuthenticationError(
            `Hesabınız engellendiği için sipariş veremezsiniz! Sebep: ${
              blockReason || localMember?.blockReason || 'Yönetici kısıtlaması'
            }`
          );
        }
      }
    } else {
      const authEmail = String(auth?.email || '').trim().toLowerCase();
      const targetEmail = String(validatedOrder.userEmail || '').trim().toLowerCase();
      const isAuthorizedMember =
        Boolean(auth) &&
        (auth.type === 'admin' ||
          (auth.type === 'customer' &&
            !authSub.startsWith('guest:') &&
            !authSub.startsWith('guest_verified:') &&
            Boolean(authEmail) &&
            authEmail === targetEmail));

      if (!isAuthorizedMember) {
        throw new AuthenticationError(
          'Üye siparişi oluşturmak için kendi hesabınızla giriş yapmanız gerekmektedir. Lütfen tekrar giriş yapın.'
        );
      }

      const registeredMember = await prisma.user.findUnique({
        where: { email: validatedOrder.userEmail }
      });

      if (!registeredMember) {
        throw new AuthenticationError(
          'Üyelik olmadan kesinlikle sipariş verilemez! Lütfen önce üye girişi yapın veya misafir olarak devam edin.'
        );
      }

      const localMember = db.findUserByEmail(validatedOrder.userEmail);
      if (registeredMember.isBlocked || localMember?.isBlocked) {
        const reason = registeredMember.blockReason || localMember?.blockReason || 'Yönetici kısıtlaması';
        throw new AuthenticationError(`Hesabınız engellendiği için sipariş veremezsiniz! Sebep: ${reason}`);
      }
    }

    const newOrder = await prisma.order.create({
      data: {
        ...validatedOrder,
        isGuest: isGuestOrder
      }
    });

    invalidateOrdersCache();

    void logUserActivity({
      user: { name: newOrder.userName || 'Müşteri', email: newOrder.userEmail || '' },
      action: 'ORDER_CREATE',
      category: 'ORDER',
      level: 'INFO',
      message: `Yeni sipariş oluşturuldu: #${newOrder.orderNumber || newOrder.id} (${newOrder.userName || 'Müşteri'} - ${newOrder.total} ₺)`,
      details: { orderId: newOrder.id, orderNumber: newOrder.orderNumber, total: newOrder.total, isGuest: isGuestOrder },
      req: request
    }).catch(() => {});

    let guestToken = null;
    if (isGuestOrder) {
      guestToken = signJwtToken(
        {
          sub: `guest:${newOrder.id}`,
          email: validatedOrder.userEmail,
          name: validatedOrder.customerName,
          type: 'customer'
        },
        6
      );
    }

    const response = jsonSuccess(
      {
        message: 'Siparişiniz başarıyla alındı ve mutfağa iletildi!',
        data: newOrder,
        ...(guestToken ? { guestToken } : {})
      },
      201
    );

    if (guestToken) {
      response.headers.append('Set-Cookie', buildAuthCookieHeader(guestToken, 'sd_auth_token', 6 * 3600));
    }

    return response;
  } catch (error) {
    return handleApiError(error, '/api/orders', request);
  }
}
