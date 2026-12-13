import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import {
  AuthenticationError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import {
  buildAuthCookieHeader,
  checkRateLimit,
  getOptionalAuthFromRequest,
  signJwtToken
} from '@/lib/security/auth';
import { sanitizePhone, sanitizeText } from '@/lib/security/validation';

async function handleUpdateProfile(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'PATCH:/api/auth/profile',
      maxRequests: 15,
      windowMs: 5 * 60 * 1000
    });

    const auth = getOptionalAuthFromRequest(request);
    if (!auth) {
      throw new AuthenticationError('Profil bilgilerinizi güncellemek için önce giriş yapmalısınız.');
    }

    const cleanId = String(auth.sub || '').trim();
    const cleanEmail = String(auth.email || '').trim().toLowerCase();
    const isGuest =
      cleanId.startsWith('guest:') ||
      cleanId.startsWith('guest_verified:') ||
      cleanEmail.startsWith('misafir_');

    if (isGuest || auth.type === 'admin' || (!cleanEmail && !cleanId)) {
      throw new AuthenticationError('Bu işlem yalnızca kayıtlı müşteri hesapları için geçerlidir.');
    }

    const body = await parseJsonBody(request);
    const name = sanitizeText(body.name, 120, 'Ad Soyad', '/api/auth/profile');
    if (!name || name.length < 2) {
      throw new ValidationError('Ad Soyad en az 2 karakter olmalıdır.');
    }

    const phone = sanitizePhone(body.phone, true);
    const address = sanitizeText(body.address, 400, 'Teslimat Adresi', '/api/auth/profile');
    if (!address || address.length < 5) {
      throw new ValidationError('Lütfen geçerli ve açık bir teslimat adresi giriniz.');
    }

    let updatedSafeUser = null;
    let pgConnected = false;

    try {
      if (rawPrisma && rawPrisma.user) {
        const pgUser = await rawPrisma.user.findFirst({
          where: {
            OR: [
              ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' } }] : []),
              ...(cleanId ? [{ id: cleanId }] : [])
            ]
          }
        });
        pgConnected = true;

        if (!pgUser) {
          throw new AuthenticationError('Kullanıcı hesabınız bulunamadı.');
        }

        const saved = await rawPrisma.user.update({
          where: { id: pgUser.id },
          data: { name, phone, address }
        });

        updatedSafeUser = {
          id: saved.id,
          name: saved.name,
          email: saved.email,
          phone: saved.phone || '',
          address: saved.address || '',
          phoneVerified: Boolean(saved.phoneVerified),
          phoneVerifiedAt: saved.phoneVerifiedAt || null,
          isBlocked: Boolean(saved.isBlocked),
          blockReason: saved.blockReason || '',
          notifications: Array.isArray(saved.notifications) ? saved.notifications : []
        };
      }
    } catch (pgErr) {
      if (pgErr instanceof AuthenticationError || pgErr instanceof ValidationError) {
        throw pgErr;
      }
      console.warn('Prisma profile update fallback:', pgErr?.message);
    }

    if (!updatedSafeUser && !pgConnected) {
      const localUser = cleanEmail
        ? db.findUserByEmail(cleanEmail)
        : db.getUserByIdOrEmail(cleanId);
      if (!localUser) {
        throw new AuthenticationError('Kullanıcı hesabınız bulunamadı.');
      }
      const savedLocal = db.updateUser(localUser.id || localUser.email, {
        name,
        phone,
        address
      });
      if (savedLocal) {
        const { pass: _, passHash: __, ...safe } = savedLocal;
        updatedSafeUser = safe;
      }
    }

    if (!updatedSafeUser) {
      throw new AuthenticationError('Profil bilgileri güncellenemedi.');
    }

    const token = signJwtToken(
      {
        sub: String(updatedSafeUser.id || updatedSafeUser.email),
        email: updatedSafeUser.email,
        name: updatedSafeUser.name,
        type: 'customer'
      },
      2
    );

    const response = jsonSuccess({
      message: 'Profil ve adres bilgileriniz başarıyla güncellendi.',
      data: {
        user: updatedSafeUser,
        token
      }
    });
    response.headers.append('Set-Cookie', buildAuthCookieHeader(token, 'sd_auth_token', 2 * 3600));
    return response;
  } catch (error) {
    return handleApiError(error, '/api/auth/profile', request);
  }
}

export async function PATCH(request) {
  return handleUpdateProfile(request);
}

export async function POST(request) {
  return handleUpdateProfile(request);
}
