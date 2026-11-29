import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import { jsonSuccess, handleApiError } from '@/lib/security/errors';
import { checkRateLimit, getOptionalAuthFromRequest } from '@/lib/security/auth';

async function handleCheckSession(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'AUTH:/api/auth/me',
      maxRequests: 60,
      windowMs: 60 * 1000
    });

    const auth = getOptionalAuthFromRequest(request);
    if (!auth) {
      return NextResponse.json(
        {
          success: false,
          valid: false,
          reason: 'unauthenticated',
          message: 'Geçerli bir oturum bulunamadı.'
        },
        { status: 401 }
      );
    }

    const cleanEmail = String(auth.email || '').trim().toLowerCase();
    const cleanId = String(auth.sub || '').trim();
    const isGuestVerifiedSession = cleanId.startsWith('guest_verified:');
    const isGuestAuth =
      cleanId.startsWith('guest:') || isGuestVerifiedSession || cleanEmail.startsWith('misafir_');

    if (!cleanEmail && !cleanId) {
      return NextResponse.json(
        {
          success: false,
          valid: false,
          reason: 'unauthenticated',
          message: 'Geçerli bir oturum bulunamadı.'
        },
        { status: 401 }
      );
    }

    // 1. Misafir oturumu: e-posta doğrulanmış ön oturum veya sipariş bağlı oturum kontrol edilir
    if (isGuestAuth) {
      if (isGuestVerifiedSession) {
        if (cleanEmail) {
          try {
            if (rawPrisma && rawPrisma.user) {
              const blockedRec = await rawPrisma.user.findFirst({
                where: { email: { equals: cleanEmail, mode: 'insensitive' } },
                select: { isBlocked: true, blockReason: true }
              });
              if (blockedRec?.isBlocked) {
                const blockReason = blockedRec.blockReason || 'Yönetici kısıtlaması';
                return jsonSuccess({
                  valid: false,
                  isGuest: true,
                  reason: 'blocked',
                  blockReason,
                  message: `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${blockReason}`
                });
              }
            }
          } catch {}
        }
        return jsonSuccess({
          valid: true,
          isGuest: true,
          emailVerified: true
        });
      }

      const verifiedOrderId = cleanId.startsWith('guest:') ? cleanId.slice('guest:'.length).trim() : '';

      try {
        if (rawPrisma && rawPrisma.order) {
          if (verifiedOrderId) {
            const trackedOrder = await rawPrisma.order.findFirst({
              where: {
                OR: [{ id: verifiedOrderId }, { orderNumber: verifiedOrderId }]
              },
              select: { id: true, status: true }
            });

            if (!trackedOrder) {
              return jsonSuccess({
                valid: false,
                isGuest: true,
                reason: 'guest_order_deleted',
                message: 'Siparişiniz silindiği için misafir oturumunuz sonlandırıldı.'
              });
            }

            if (trackedOrder.status === 'Teslim Edildi' || trackedOrder.status === 'İptal Edildi') {
              const isCancelled = trackedOrder.status === 'İptal Edildi';
              return jsonSuccess({
                valid: false,
                isGuest: true,
                reason: isCancelled ? 'guest_order_cancelled' : 'guest_order_delivered',
                message: isCancelled
                  ? 'Siparişiniz iptal edildiği için misafir oturumunuz sonlandırıldı.'
                  : 'Siparişiniz teslim edildiği için misafir oturumunuz sonlandırıldı.'
              });
            }
          } else if (cleanEmail) {
            const latestOrder = await rawPrisma.order.findFirst({
              where: { userEmail: { equals: cleanEmail, mode: 'insensitive' } },
              orderBy: { createdAt: 'desc' },
              select: { id: true, status: true }
            });

            if (latestOrder && (latestOrder.status === 'Teslim Edildi' || latestOrder.status === 'İptal Edildi')) {
              const isCancelled = latestOrder.status === 'İptal Edildi';
              return jsonSuccess({
                valid: false,
                isGuest: true,
                reason: isCancelled ? 'guest_order_cancelled' : 'guest_order_delivered',
                message: isCancelled
                  ? 'Siparişiniz iptal edildiği için misafir oturumunuz sonlandırıldı.'
                  : 'Siparişiniz teslim edildiği için misafir oturumunuz sonlandırıldı.'
              });
            }
          }
        }
      } catch (e) {
        console.warn('Guest order delivery check warning:', e.message);
      }

      return jsonSuccess({
        valid: true,
        isGuest: true
      });
    }

    // 2. Yönetici / personel oturumu (yalnızca auth.type === 'admin' için adminUser sorgulanır)
    if (auth.type === 'admin') {
      let dbAdmin = null;
      let pgConnected = false;

      try {
        if (rawPrisma && rawPrisma.adminUser) {
          dbAdmin = await rawPrisma.adminUser.findFirst({
            where: {
              OR: [
                ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' } }] : []),
                ...(cleanId ? [{ id: cleanId }] : [])
              ]
            },
            include: { role: true }
          });
          pgConnected = true;
        }
      } catch (e) {
        console.warn('Prisma auth/me admin check warning:', e.message);
      }

      if (!pgConnected && !dbAdmin) {
        const localAdmin = (db.getAdminUsers() || []).find(
          (a) =>
            (cleanEmail && String(a.email || '').toLowerCase() === cleanEmail) ||
            (cleanId && String(a.id) === cleanId)
        );
        if (localAdmin) {
          if (localAdmin.isActive === false) {
            return jsonSuccess({
              valid: false,
              reason: 'blocked',
              blockReason: 'Personel hesabı pasif durumdadır.',
              message: 'Bu personel hesabı pasif durumdadır.'
            });
          }
          return jsonSuccess({
            valid: true,
            data: {
              user: {
                id: localAdmin.id,
                name: localAdmin.name,
                email: localAdmin.email,
                phone: localAdmin.phone || '',
                role: localAdmin.role || localAdmin.roleName || 'Yetkili',
                roleId: localAdmin.roleId,
                permissions: localAdmin.permissions || [],
                type: 'admin',
                isBlocked: false,
                notifications: []
              }
            }
          });
        }
      }

      if (!dbAdmin) {
        return jsonSuccess({
          valid: false,
          reason: 'deleted',
          message: 'Personel hesabı sistemden kaldırılmıştır. Oturum kapatılıyor.'
        });
      }

      if (dbAdmin.isActive === false) {
        return jsonSuccess({
          valid: false,
          reason: 'blocked',
          blockReason: 'Personel hesabı pasif durumdadır.',
          message: 'Bu personel hesabı pasif durumdadır.'
        });
      }

      return jsonSuccess({
        valid: true,
        data: {
          user: {
            id: dbAdmin.id,
            name: dbAdmin.name,
            email: dbAdmin.email,
            phone: dbAdmin.phone || '',
            role: dbAdmin.role?.name || dbAdmin.roleName || 'Yetkili',
            roleId: dbAdmin.roleId,
            permissions: dbAdmin.role?.permissions || [],
            type: 'admin',
            isBlocked: false,
            notifications: []
          }
        }
      });
    }

    // 3. Müşteri oturumu: yalnızca doğrulanan müşteri kimliği için users tablosu sorgulanır
    let dbUser = null;
    let pgConnected = false;

    try {
      if (rawPrisma && rawPrisma.user) {
        dbUser = await rawPrisma.user.findFirst({
          where: {
            OR: [
              ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' } }] : []),
              ...(cleanId ? [{ id: cleanId }] : [])
            ]
          }
        });
        pgConnected = true;
      }
    } catch (e) {
      console.warn('Prisma auth/me session check warning:', e.message);
    }

    const localUser = !pgConnected
      ? cleanEmail
        ? db.findUserByEmail(cleanEmail)
        : db.getUserByIdOrEmail(cleanId)
      : null;

    const activeRecord = dbUser || localUser;

    if (!activeRecord) {
      return jsonSuccess({
        valid: false,
        reason: 'deleted',
        message: 'Bu kullanıcı hesabı sistemden silinmiştir. Oturum kapatılıyor.'
      });
    }

    if (Boolean(activeRecord.isBlocked)) {
      const blockReason = activeRecord.blockReason || 'Yönetici kısıtlaması';
      return jsonSuccess({
        valid: false,
        reason: 'blocked',
        blockReason,
        message: `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${blockReason}`
      });
    }

    const safeUser = {
      id: activeRecord.id,
      name: activeRecord.name,
      email: activeRecord.email,
      phone: activeRecord.phone || '',
      address: activeRecord.address || '',
      phoneVerified: Boolean(activeRecord.phoneVerified),
      isBlocked: false,
      notifications: Array.isArray(activeRecord.notifications) ? activeRecord.notifications : []
    };

    return jsonSuccess({
      valid: true,
      data: {
        user: safeUser
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/me', request);
  }
}

export async function GET(request) {
  return handleCheckSession(request);
}

export async function POST(request) {
  return handleCheckSession(request);
}
