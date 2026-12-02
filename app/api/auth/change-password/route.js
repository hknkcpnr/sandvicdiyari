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
  checkRateLimit,
  getOptionalAuthFromRequest,
  hashPassword,
  verifyPassword
} from '@/lib/security/auth';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/change-password',
      maxRequests: 8,
      windowMs: 5 * 60 * 1000
    });

    const auth = getOptionalAuthFromRequest(request);
    if (!auth) {
      throw new AuthenticationError('Şifre değiştirmek için önce giriş yapmalısınız.');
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
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword ?? body.newPasswordConfirm ?? '');

    if (!currentPassword) {
      throw new ValidationError('Lütfen mevcut şifrenizi giriniz.');
    }

    const matchCheck = validatePasswordMatch(newPassword, confirmPassword);
    if (!matchCheck.valid) {
      throw new ValidationError(matchCheck.error);
    }

    if (currentPassword === newPassword) {
      throw new ValidationError('Yeni şifreniz mevcut şifrenizle aynı olamaz.');
    }

    // Kullanıcı kaydını bul (PostgreSQL + yerel fallback)
    let pgUser = null;
    let pgConnected = false;

    try {
      if (rawPrisma && rawPrisma.user) {
        pgUser = await rawPrisma.user.findFirst({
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
      console.warn('Prisma change-password lookup warning:', e?.message);
    }

    const localUser = !pgConnected
      ? cleanEmail
        ? db.findUserByEmail(cleanEmail)
        : db.getUserByIdOrEmail(cleanId)
      : null;

    const activeUser = pgUser || localUser;
    if (!activeUser) {
      throw new AuthenticationError('Kullanıcı hesabınız bulunamadı.');
    }

    const storedHash = activeUser.passHash || activeUser.pass || '';
    if (!verifyPassword(currentPassword, storedHash)) {
      throw new ValidationError('Mevcut şifreniz hatalı. Lütfen kontrol edip tekrar deneyiniz.');
    }

    const strengthCheck = validatePasswordStrength(newPassword, {
      email: activeUser.email || cleanEmail,
      name: activeUser.name || ''
    });
    if (!strengthCheck.valid) {
      throw new ValidationError(strengthCheck.error);
    }

    const newPassHash = hashPassword(newPassword);
    let updated = false;

    if (pgUser && rawPrisma && rawPrisma.user) {
      await rawPrisma.user.update({
        where: { id: pgUser.id },
        data: {
          passHash: newPassHash,
          updatedAt: new Date()
        }
      });
      updated = true;
    }

    const localUpdated = db.updateUserPassword(activeUser.email || cleanEmail, newPassword);
    if (localUpdated) updated = true;

    if (!updated) {
      throw new ValidationError('Şifre güncellenemedi. Lütfen tekrar deneyiniz.');
    }

    return jsonSuccess({
      message: 'Şifreniz başarıyla değiştirildi!',
      data: { success: true }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/change-password', request);
  }
}
