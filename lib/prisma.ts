/**
 * Sandwich Diyarı - Gerçek @prisma/client (v6.4.1) & PostgreSQL 18.6 ORM Katmanı
 * - Doğrudan `node_modules/@prisma/client` içindeki `PrismaClient` motorunu kullanır.
 * - `Prisma.Decimal` alanlarını (`price`, `rating`, `total`, `subtotal`) otomatik olarak
 *   JavaScript `number` tipine dönüştürür ve `Product` stok/erişilebilirlik alanlarını zenginleştirir.
 * - Yerel PostgreSQL 18.6 (127.0.0.1:5432) bağlantısı kesilirse kesintisiz (Zero-Downtime)
 *   olarak yerel önbellekten yanıt döner.
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { db, normalizeProduct } from '@/lib/db';
import { formatOrderNumber } from '@/lib/orderNumber';
import { orm } from '@/lib/orm/postgresEngine';

const globalForPrisma = globalThis as unknown as {
  rawPrisma: PrismaClient | undefined;
};

/**
 * Veritabanı bağlantı adresine güvenli havuz limitleri (connection_limit=10, pool_timeout=20)
 * ekler; 3-4 GB RAM'li VPS sunucularda eşzamanlı trafikte bağlantı şişmesini engeller.
 */
function buildPooledDatasourceUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '10');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '20');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export const rawPrisma: PrismaClient =
  globalForPrisma.rawPrisma ??
  new PrismaClient({
    datasourceUrl: buildPooledDatasourceUrl(process.env.POSTGRES_PRISMA_URL || process.env.DATABASE_URL),
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error']
  });

globalForPrisma.rawPrisma = rawPrisma;

/**
 * Prisma Product kaydını arayüz (Frontend) ile %100 uyumlu Number & Stok formatına dönüştürür
 */
export function formatPrismaProduct(p: Record<string, unknown> | null) {
  if (!p) return null;
  const price = typeof p.price === 'object' && p.price !== null ? Number(p.price) : Number(p.price ?? 0);
  const rating = typeof p.rating === 'object' && p.rating !== null ? Number(p.rating) : Number(p.rating ?? 4.8);
  const desc = String(p.desc || p.description || '');
  return normalizeProduct({
    ...p,
    price,
    rating,
    desc,
    description: desc,
    prepTime: p.prepTime ?? p.prep_time ?? '15 dk',
    trackStock: typeof p.trackStock === 'boolean' ? p.trackStock : true,
    isAvailable: typeof p.isAvailable === 'boolean' ? p.isAvailable : true,
    criticalThreshold: typeof p.criticalThreshold === 'number' ? p.criticalThreshold : 5,
    options: Array.isArray(p.options) ? p.options : [],
    recipe: Array.isArray(p.recipe) ? p.recipe : []
  });
}

/**
 * Prisma Order kaydını arayüz (Frontend & Admin) ile %100 uyumlu formata dönüştürür
 */
export function formatPrismaOrder(o: Record<string, unknown> | null) {
  if (!o) return null;
  const subtotal = Number(o.subtotal ?? 0);
  const deliveryFee = Number(o.deliveryFee ?? 0);
  const total = Number(o.total ?? subtotal + deliveryFee);

  const rawItems = Array.isArray(o.items) ? o.items : [];
  const items = rawItems.map((it: Record<string, unknown>) => {
    const selectedOpts = Array.isArray(it.selectedOptions) ? it.selectedOptions : [];
    const details =
      typeof it.details === 'string' && it.details
        ? it.details
        : selectedOpts.length > 0
          ? selectedOpts.join(' | ')
          : '';

    let itemAudioUrl = typeof it.audioUrl === 'string' ? it.audioUrl : '';
    const relProd = it.product as Record<string, unknown> | null | undefined;
    if (!itemAudioUrl && relProd && Array.isArray(relProd.recipe)) {
      const foundAudio = (relProd.recipe as Record<string, unknown>[]).find(
        (r) => r && typeof r === 'object' && r.type === 'product_audio' && typeof r.audioUrl === 'string'
      );
      if (foundAudio && typeof foundAudio.audioUrl === 'string') {
        itemAudioUrl = foundAudio.audioUrl;
      }
    }

    return {
      ...it,
      id: it.productId ?? it.id,
      productId: it.productId ?? it.id,
      price: Number(it.price ?? 0),
      quantity: Number(it.quantity ?? 1),
      details,
      selectedOptions: selectedOpts,
      ...(itemAudioUrl ? { audioUrl: itemAudioUrl } : {})
    };
  });

  const rawHistory = Array.isArray(o.statusHistory) ? o.statusHistory : [];
  const statusHistory = [...rawHistory].sort(
    (a: Record<string, unknown>, b: Record<string, unknown>) =>
      new Date(String(a.timestamp || 0)).getTime() - new Date(String(b.timestamp || 0)).getTime()
  );

  const lastEtaEntry = [...statusHistory].reverse().find(
    (h: Record<string, unknown>) => typeof h.note === 'string' && h.note.includes('Tahmini Varış Süresi')
  );
  let parsedEta = o.courierEta || o.estimatedDeliveryTime || null;
  if (!parsedEta && lastEtaEntry && typeof lastEtaEntry.note === 'string') {
    const m = lastEtaEntry.note.match(/Tahmini Varış Süresi:\s*([^.]+)/i);
    if (m && m[1]) parsedEta = m[1].trim();
  }

  return {
    ...o,
    phone: o.customerPhone || o.phone || '',
    address: o.customerAddress || o.address || '',
    notes: o.orderNote || o.notes || '',
    date: o.dateLabel || o.date || new Date().toLocaleDateString('tr-TR'),
    subtotal,
    deliveryFee,
    total,
    items,
    statusHistory,
    courierEta: parsedEta,
    estimatedDeliveryTime: parsedEta
  };
}

/**
 * Prisma ORM İstemcisi (Gerçek @prisma/client + Otomatik Senkronizasyon)
 */
export const prisma = {
  $client: rawPrisma,
  Prisma,

  product: {
    findMany: async (args?: Prisma.ProductFindManyArgs) => {
      try {
        const rows = await rawPrisma.product.findMany(args);
        orm.executePrepared(
          'Product',
          'SELECT',
          'prisma.product.findMany($1)',
          [JSON.stringify(args?.where || {})],
          () => rows.length
        );
        return rows.map((r) => formatPrismaProduct(r as unknown as Record<string, unknown>));
      } catch {
        const category = (args?.where as { category?: string } | undefined)?.category;
        let items = orm.executePrepared(
          'Product',
          'SELECT',
          category
            ? 'SELECT * FROM "products" WHERE "category" = $1 ORDER BY "id" ASC'
            : 'SELECT * FROM "products" ORDER BY "id" ASC',
          category ? [category] : [],
          () => db.getProducts()
        );
        if (category && category !== 'all') {
          items = items.filter((p: { category?: string }) => p.category === category);
        }
        return items;
      }
    },

    findUnique: async (args: { where: { id: number | string } }) => {
      const numericId = Number(args.where.id);
      try {
        const row = await rawPrisma.product.findUnique({
          where: { id: numericId }
        });
        orm.executePrepared('Product', 'SELECT', 'prisma.product.findUnique({ where: { id: $1 } })', [numericId], () => 1);
        if (row) return formatPrismaProduct(row as unknown as Record<string, unknown>);
      } catch {
        // Fallback if PostgreSQL socket is unreachable in restricted environment
      }
      return orm.executePrepared(
        'Product',
        'SELECT',
        'SELECT * FROM "products" WHERE "id" = $1 LIMIT 1',
        [numericId],
        () => db.getProductById(numericId)
      );
    },

    create: async (args: { data: Record<string, unknown> }) => {
      const d = args.data;
      const localCreated = db.addProduct(d);
      try {
        const created = await rawPrisma.product.create({
          data: {
            name: String(d.name),
            desc: String(d.desc || d.description || 'Özel şef sandviçimiz.'),
            price: new Prisma.Decimal(Number(d.price || 100)),
            category: String(d.category || 'sandwich'),
            badge: d.badge ? String(d.badge) : null,
            image: String(d.image || '/images/hero_banner.jpg'),
            calories: d.calories ? String(d.calories) : '450 kcal',
            prepTime: d.prepTime ? String(d.prepTime) : '15 dk',
            rating: new Prisma.Decimal(Number(d.rating || 5.0)),
            stock: Number(d.stock ?? 25),
            trackStock: typeof d.trackStock === 'boolean' ? d.trackStock : true,
            isAvailable: typeof d.isAvailable === 'boolean' ? d.isAvailable : true,
            criticalThreshold: Number(d.criticalThreshold ?? 5),
            options: (d.options as Prisma.InputJsonValue) ?? [],
            recipe: (
              typeof d.audioUrl === 'string' && d.audioUrl.trim()
                ? [{ type: 'product_audio', audioUrl: d.audioUrl.trim() }]
                : (d.recipe as Prisma.InputJsonValue) ?? []
            ) as Prisma.InputJsonValue
          }
        });
        orm.executePrepared('Product', 'INSERT', 'prisma.product.create($1)', [d.name], () => created.id);
        return formatPrismaProduct(created as unknown as Record<string, unknown>);
      } catch {
        return localCreated;
      }
    },

    update: async (args: { where: { id: number | string }; data: Record<string, unknown> }) => {
      const numericId = Number(args.where.id);
      const localUpdated = db.updateProduct(numericId, args.data);
      try {
        const updateData: Prisma.ProductUpdateInput = {};
        if (typeof args.data.name === 'string') updateData.name = args.data.name;
        if (typeof args.data.desc === 'string' || typeof args.data.description === 'string') {
          updateData.desc = String(args.data.desc || args.data.description);
        }
        if (typeof args.data.price !== 'undefined') {
          updateData.price = new Prisma.Decimal(Number(args.data.price));
        }
        if (typeof args.data.category === 'string') updateData.category = args.data.category;
        if (typeof args.data.badge !== 'undefined') {
          updateData.badge = args.data.badge ? String(args.data.badge) : null;
        }
        if (typeof args.data.image === 'string') updateData.image = args.data.image;
        if (typeof args.data.stock === 'number') updateData.stock = Math.max(0, Math.floor(args.data.stock));
        if (typeof args.data.isAvailable === 'boolean') updateData.isAvailable = args.data.isAvailable;
        if (typeof args.data.trackStock === 'boolean') updateData.trackStock = args.data.trackStock;
        if (typeof args.data.criticalThreshold === 'number') {
          updateData.criticalThreshold = args.data.criticalThreshold;
        }
        if (Array.isArray(args.data.options)) {
          updateData.options = args.data.options as Prisma.InputJsonValue;
        } else if (Array.isArray(args.data.ingredients)) {
          updateData.options = args.data.ingredients as Prisma.InputJsonValue;
        }
        if (typeof args.data.audioUrl === 'string') {
          updateData.recipe = (
            args.data.audioUrl.trim()
              ? [{ type: 'product_audio', audioUrl: args.data.audioUrl.trim() }]
              : []
          ) as Prisma.InputJsonValue;
        }

        const updated = await rawPrisma.product.update({
          where: { id: numericId },
          data: updateData
        });
        orm.executePrepared('Product', 'UPDATE', 'prisma.product.update({ where: { id: $1 } })', [numericId], () => 1);
        return formatPrismaProduct(updated as unknown as Record<string, unknown>);
      } catch {
        return localUpdated;
      }
    },

    delete: async (args: { where: { id: number | string } }) => {
      const numericId = Number(args.where.id);
      const localDeleted = db.deleteProduct(numericId);
      try {
        await rawPrisma.product.delete({ where: { id: numericId } });
        orm.executePrepared('Product', 'DELETE', 'prisma.product.delete({ where: { id: $1 } })', [numericId], () => 1);
      } catch {
        // Fallback
      }
      return localDeleted;
    }
  },

  review: {
    findMany: async (args?: { where?: { isApproved?: boolean }; orderBy?: any }) => {
      try {
        const whereClause: any = {};
        if (args?.where && typeof args.where.isApproved === 'boolean') {
          whereClause.isApproved = args.where.isApproved;
        }
        const rows = await rawPrisma.review.findMany({
          where: whereClause,
          orderBy: { createdAt: 'desc' }
        });
        return (rows || []).map((r: any) => ({
          id: r.id,
          name: r.name,
          initials: r.initials || (r.name ? r.name.substring(0, 2).toUpperCase() : 'SD'),
          location: r.location || 'Torbalı, İzmir',
          rating: Number(r.rating || 5),
          comment: r.comment,
          isApproved: Boolean(r.isApproved),
          date: r.createdAt ? new Date(r.createdAt).toLocaleDateString('tr-TR') : 'Bugün',
          createdAt: r.createdAt
        }));
      } catch (err) {
        console.warn('Prisma review.findMany fallback to local db:', err);
      }
      const approvedOnly = args?.where?.isApproved === true;
      const list = db.getReviews(approvedOnly);
      if (approvedOnly) {
        return list.filter((r: any) => r.isApproved === true);
      }
      return list;
    },

    findFirst: async (args?: Prisma.ReviewFindFirstArgs) => {
      try {
        return await rawPrisma.review.findFirst(args);
      } catch {
        return null;
      }
    },

    update: async (args: { where: { id: number | string }; data: { isApproved?: boolean } }) => {
      const targetId = Number(args.where.id);
      let pgUpdated: any = null;
      try {
        if (!Number.isNaN(targetId)) {
          pgUpdated = await rawPrisma.review.update({
            where: { id: targetId },
            data: { isApproved: args.data.isApproved }
          });
        }
      } catch (err) {
        console.warn('Prisma review.update error in pg:', err);
      }
      const localUpdated = db.updateReview(args.where.id, args.data);
      return pgUpdated || localUpdated;
    },

    delete: async (args: { where: { id: number | string } }) => {
      const targetId = Number(args.where.id);
      let pgDeleted = false;
      try {
        if (!Number.isNaN(targetId)) {
          await rawPrisma.review.delete({
            where: { id: targetId }
          });
          pgDeleted = true;
        }
      } catch (err) {
        console.warn('Prisma review.delete error in pg:', err);
      }
      const ok = db.deleteReview(args.where.id);
      return { success: pgDeleted || ok };
    },

    create: async (args: { data: { name: string; rating: number; comment: string; location?: string; isApproved?: boolean } }) => {
      const initials = (args.data.name || 'SD')
        .split(' ')
        .map((n) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase();
      let pgCreated: any = null;
      try {
        pgCreated = await rawPrisma.review.create({
          data: {
            name: args.data.name,
            initials,
            location: args.data.location || 'Torbalı, İzmir',
            rating: Number(args.data.rating || 5),
            comment: args.data.comment,
            isApproved: Boolean(args.data.isApproved)
          }
        });
      } catch (err) {
        console.warn('Prisma review.create error in pg:', err);
      }
      const localRev = db.createReview(args.data);
      return pgCreated || localRev;
    }
  },

  feedback: {
    findMany: async () => {
      try {
        const rows = await rawPrisma.feedback.findMany({
          orderBy: { createdAt: 'desc' }
        });
        return rows;
      } catch {
        return db.getFeedbacks();
      }
    },

    findFirst: async (args?: Prisma.FeedbackFindFirstArgs) => {
      try {
        return await rawPrisma.feedback.findFirst(args);
      } catch {
        return null;
      }
    },

    create: async (args: { data: { name: string; email: string; type?: string; message: string } }) => {
      const localFb = db.createFeedback(args.data);
      try {
        const created = await rawPrisma.feedback.create({
          data: {
            name: args.data.name,
            email: args.data.email,
            type: args.data.type || 'Öneri / İstek',
            message: args.data.message
          }
        });
        orm.executePrepared('Feedback', 'INSERT', 'prisma.feedback.create($1)', [args.data.email], () => created.id);
        return created;
      } catch {
        return localFb;
      }
    },

    delete: async (args: { where: { id: number | string } }) => {
      const targetId = Number(args.where.id);
      let pgDeleted = false;
      try {
        if (!Number.isNaN(targetId)) {
          await rawPrisma.feedback.delete({
            where: { id: targetId }
          });
          pgDeleted = true;
        }
      } catch (err) {
        console.warn('Prisma feedback.delete error in pg:', err);
      }
      return { success: pgDeleted };
    }
  },

  user: {
    findMany: async (args?: Prisma.UserFindManyArgs) => {
      try {
        return await rawPrisma.user.findMany(args ?? { orderBy: { createdAt: 'desc' } });
      } catch {
        return db.getUsers();
      }
    },

    findFirst: async (args: Prisma.UserFindFirstArgs) => {
      try {
        return await rawPrisma.user.findFirst(args);
      } catch {
        return null;
      }
    },

    findUnique: async (args: { where: { email?: string; id?: string } }) => {
      try {
        if (args.where.email) {
          const u = await rawPrisma.user.findUnique({ where: { email: args.where.email } });
          if (u) return u;
        }
        if (args.where.id) {
          const u = await rawPrisma.user.findUnique({ where: { id: args.where.id } });
          if (u) return u;
        }
      } catch {
        // Fallback
      }
      if (args.where.email) return db.findUserByEmail(args.where.email);
      if (args.where.id) return db.getUserByIdOrEmail(args.where.id);
      return null;
    },

    create: async (args: {
      data: {
        id?: string;
        name: string;
        email: string;
        phone?: string;
        address?: string;
        pass?: string;
        passHash?: string;
        phoneVerified?: boolean;
        phoneVerifiedAt?: Date | null;
        isBlocked?: boolean;
        blockReason?: string;
      };
    }) => {
      const localUser = db.createUser({
        name: args.data.name,
        email: args.data.email,
        phone: args.data.phone || '',
        address: args.data.address || '',
        pass: args.data.pass || '123456',
        phoneVerified: Boolean(args.data.phoneVerified)
      });
      const targetId = String(args.data.id || localUser.id);
      const targetPassHash = String(args.data.passHash || localUser.pass);
      try {
        const pgCreated = await rawPrisma.user.create({
          data: {
            id: targetId,
            name: localUser.name,
            email: localUser.email,
            phone: localUser.phone || '',
            address: localUser.address || '',
            passHash: targetPassHash,
            phoneVerified: Boolean(args.data.phoneVerified),
            phoneVerifiedAt: args.data.phoneVerified ? (args.data.phoneVerifiedAt || new Date()) : null,
            isBlocked: Boolean(args.data.isBlocked),
            blockReason: args.data.blockReason || ''
          }
        });
        orm.executePrepared('User', 'INSERT', 'prisma.user.create($1)', [localUser.email], () => pgCreated.id);
        return {
          ...localUser,
          id: pgCreated.id,
          phoneVerified: pgCreated.phoneVerified,
          phoneVerifiedAt: pgCreated.phoneVerifiedAt,
          isBlocked: pgCreated.isBlocked,
          blockReason: pgCreated.blockReason,
          createdAt: pgCreated.createdAt
        };
      } catch (err) {
        console.warn('Prisma user.create warning:', err);
      }
      return localUser;
    },

    update: async (args: Prisma.UserUpdateArgs) => {
      return await rawPrisma.user.update(args);
    },

    updateMany: async (args: Prisma.UserUpdateManyArgs) => {
      return await rawPrisma.user.updateMany(args);
    },

    delete: async (args: Prisma.UserDeleteArgs) => {
      return await rawPrisma.user.delete(args);
    },

    deleteMany: async (args: Prisma.UserDeleteManyArgs) => {
      return await rawPrisma.user.deleteMany(args);
    }
  },

  order: {
    findMany: async (args?: Prisma.OrderFindManyArgs) => {
      try {
        const pgOrders = await rawPrisma.order.findMany({
          where: args?.where,
          take: args?.take ?? 300,
          include: {
            items: {
              include: {
                product: {
                  select: { id: true, name: true }
                }
              }
            },
            statusHistory: true
          },
          orderBy: args?.orderBy ?? { createdAt: 'desc' }
        });
        orm.executePrepared(
          'Order',
          'SELECT',
          'prisma.order.findMany({ where: $1, take: $2 })',
          [JSON.stringify(args?.where || {}), args?.take ?? 300],
          () => pgOrders.length
        );
        return pgOrders.map((o) => formatPrismaOrder(o as unknown as Record<string, unknown>));
      } catch {
        return db.getOrders();
      }
    },

    create: async (args: { data: Record<string, unknown> }) => {
      const ORDER_SEQ_SETTING_KEY = 'order_number_sequence';
      const orderInput = args.data || {};
      const itemsArr = Array.isArray(orderInput.items) ? orderInput.items : [];

      // Sadece siparişteki benzersiz ürün ID'lerini topla (tüm tabloyu tarama yerine WHERE id IN (...))
      const qtyByProductId = new Map<number, number>();
      for (const it of itemsArr as Record<string, unknown>[]) {
        const candidateId = Number(it.id);
        if (Number.isInteger(candidateId) && candidateId > 0) {
          const qty = Math.max(1, Number(it.quantity || 1));
          qtyByProductId.set(candidateId, (qtyByProductId.get(candidateId) || 0) + qty);
        }
      }
      const orderedProductIds = Array.from(qtyByProductId.keys());

      try {
        let txResult: { createdPg: unknown; orderNo: string; nextSeq: number } | null = null;

        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            txResult = await rawPrisma.$transaction(async (tx) => {
              const existingProducts =
                orderedProductIds.length > 0
                  ? await tx.product.findMany({
                    where: { id: { in: orderedProductIds } },
                    select: {
                      id: true,
                      name: true,
                      stock: true,
                      trackStock: true,
                      isAvailable: true
                    }
                  })
                  : [];
              const productMap = new Map(existingProducts.map((p) => [p.id, p]));

              // Toplam adede göre stok kontrolü ve toplu stok düşümü (N+1 önleme)
              const stockUpdates: Promise<unknown>[] = [];
              for (const [prodId, totalQty] of qtyByProductId.entries()) {
                const pgProd = productMap.get(prodId);
                if (!pgProd) continue;
                if (!pgProd.isAvailable) {
                  throw new Error(`"${pgProd.name}" şu anda tükendiği için sipariş verilemez.`);
                }
                if (pgProd.trackStock) {
                  const curStock = typeof pgProd.stock === 'number' ? pgProd.stock : 25;
                  if (curStock < totalQty) {
                    throw new Error(
                      `"${pgProd.name}" için yeterli stok bulunmuyor (Mevcut: ${curStock}, İstenen: ${totalQty}).`
                    );
                  }
                  const newStock = Math.max(0, curStock - totalQty);
                  stockUpdates.push(
                    tx.product.update({
                      where: { id: pgProd.id },
                      data: {
                        stock: newStock,
                        ...(newStock === 0 ? { isAvailable: false } : {})
                      }
                    })
                  );
                }
              }
              if (stockUpdates.length > 0) {
                await Promise.all(stockUpdates);
              }

              let linkedUserId: string | null = null;
              if (orderInput.userEmail && !orderInput.isGuest) {
                const matchedUser = await tx.user.findUnique({
                  where: { email: String(orderInput.userEmail).toLowerCase() },
                  select: { id: true }
                });
                if (matchedUser) {
                  linkedUserId = matchedUser.id;
                }
              }

              // Müşteri ad-soyad baş harfleri + 1'den başlayan sıralı sipariş numarası (Örn: HK-1, AY-2)
              const seqRec = await tx.systemSetting.findUnique({
                where: { key: ORDER_SEQ_SETTING_KEY }
              });
              const prevSeq = Number(
                (seqRec?.value as Record<string, unknown> | null)?.lastSeq || 0
              );
              let nextSeq = Math.max(0, Number.isFinite(prevSeq) ? Math.floor(prevSeq) : 0) + 1;
              let orderNo = formatOrderNumber(String(orderInput.customerName || ''), nextSeq);

              while (
                await tx.order.findFirst({
                  where: { OR: [{ id: orderNo }, { orderNumber: orderNo }] },
                  select: { id: true }
                })
              ) {
                nextSeq += 1;
                orderNo = formatOrderNumber(String(orderInput.customerName || ''), nextSeq);
              }

              await tx.systemSetting.upsert({
                where: { key: ORDER_SEQ_SETTING_KEY },
                update: { value: { lastSeq: nextSeq } },
                create: { key: ORDER_SEQ_SETTING_KEY, value: { lastSeq: nextSeq } }
              });

              const createdPg = await tx.order.create({
                data: {
                  id: orderNo,
                  orderNumber: orderNo,
                  customerName: String(orderInput.customerName),
                  customerPhone: String(orderInput.customerPhone || orderInput.phone || ''),
                  customerAddress: String(orderInput.customerAddress || orderInput.address || ''),
                  orderNote: orderInput.orderNote ? String(orderInput.orderNote) : null,
                  paymentMethod: String(orderInput.paymentMethod || 'Kapıda Nakit'),
                  paymentStatus: String(orderInput.paymentStatus || 'Bekleniyor'),
                  subtotal: new Prisma.Decimal(Number(orderInput.subtotal || orderInput.total || 0)),
                  deliveryFee: new Prisma.Decimal(Number(orderInput.deliveryFee || 0)),
                  total: new Prisma.Decimal(Number(orderInput.total || 0)),
                  userEmail: orderInput.userEmail ? String(orderInput.userEmail) : null,
                  userId: linkedUserId,
                  status: String(orderInput.status || 'Yeni'),
                  dateLabel: String(orderInput.date || new Date().toLocaleDateString('tr-TR')),
                  items: {
                    create: itemsArr.map((it: Record<string, unknown>) => {
                      const candidateId = Number(it.id);
                      const safeProductId =
                        Number.isInteger(candidateId) && productMap.has(candidateId)
                          ? candidateId
                          : null;
                      const opts = Array.isArray(it.selectedOptions)
                        ? it.selectedOptions
                        : typeof it.details === 'string' && it.details
                          ? [it.details]
                          : [];
                      return {
                        productId: safeProductId,
                        name: String(it.name || 'Ürün'),
                        price: new Prisma.Decimal(Number(it.price || 0)),
                        quantity: Number(it.quantity || 1),
                        selectedOptions: opts as Prisma.InputJsonValue
                      };
                    })
                  },
                  statusHistory: {
                    create: [
                      {
                        status: 'Yeni',
                        user: 'Müşteri',
                        note: 'Sipariş Prisma ORM üzerinden oluşturuldu.'
                      }
                    ]
                  }
                },
                include: {
                  items: {
                    include: {
                      product: {
                        select: { id: true, name: true }
                      }
                    }
                  },
                  statusHistory: true
                }
              });

              return { createdPg, orderNo, nextSeq };
            });
            break;
          } catch (txErr: unknown) {
            const code = (txErr as { code?: string } | null)?.code;
            if (code === 'P2002' && attempt < 2) {
              continue;
            }
            throw txErr;
          }
        }

        if (txResult) {
          try {
            db.createOrder({
              ...orderInput,
              id: txResult.orderNo,
              orderNumber: txResult.orderNo,
              orderSequence: txResult.nextSeq
            });
          } catch {
            // Yerel stok/dosya senkronizasyon hatası Supabase kaydını etkilemez
          }
          orm.executePrepared(
            'Order',
            'TRANSACTION',
            'prisma.$transaction([prisma.order.create($1)])',
            [txResult.orderNo],
            () => txResult!.orderNo
          );
          return formatPrismaOrder(txResult.createdPg as unknown as Record<string, unknown>);
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('sipariş verilemez')) {
          throw err;
        }
        if (err instanceof Error && err.message.includes('yeterli stok bulunmuyor')) {
          throw err;
        }
        console.error('Supabase Order Create Fallback:', err);
      }

      // Yalnızca PostgreSQL erişilemezse yerel DB sırasıyla oluştur
      try {
        return db.createOrder(orderInput);
      } catch {
        const fallbackOrderNo = formatOrderNumber(String(orderInput.customerName || ''), 1);
        return {
          id: fallbackOrderNo,
          orderNumber: fallbackOrderNo,
          ...orderInput,
          status: 'Yeni',
          isViewed: false,
          paymentStatus: 'Bekleniyor',
          date: new Date().toLocaleDateString('tr-TR'),
          createdAt: new Date().toISOString()
        };
      }
    }
  },

  role: {
    findMany: async () => {
      try {
        return await rawPrisma.role.findMany({ orderBy: { createdAt: 'asc' } });
      } catch {
        return db.getRoles();
      }
    }
  },

  adminUser: {
    findMany: async () => {
      try {
        return await rawPrisma.adminUser.findMany({ include: { role: true } });
      } catch {
        return db.getAdminUsers();
      }
    },
    findFirst: async (args?: Prisma.AdminUserFindFirstArgs) => {
      try {
        return await rawPrisma.adminUser.findFirst(args);
      } catch {
        return null;
      }
    },
    findUnique: async (args: Prisma.AdminUserFindUniqueArgs) => {
      try {
        return await rawPrisma.adminUser.findUnique(args);
      } catch {
        return null;
      }
    }
  }
};

export default prisma;
