import crypto from 'crypto';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import { logUserActivity } from '@/lib/activityLogger';
import {
  AuthenticationError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { buildAuthCookieHeader, checkRateLimit, signJwtToken } from '@/lib/security/auth';
import { verifyOtpHash } from '@/lib/security/whatsapp';
import {
  sanitizeEmailOrUsername,
  sanitizePhone,
  sanitizeText
} from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/guest/verify-code',
      maxRequests: 10,
      windowMs: 5 * 60 * 1000
    });

    const body = await parseJsonBody(request);
    const name = sanitizeText(body.name, 120, 'Ad Soyad', '/api/auth/guest/verify-code');
    const email = sanitizeEmailOrUsername(body.email, false, '/api/auth/guest/verify-code');
    const phone = sanitizePhone(body.phone || '', true);
    const address = sanitizeText(body.address || '', 400, 'Teslimat Adresi', '/api/auth/guest/verify-code');
    const cleanCode = String(body.code || '').replace(/\D/g, '').trim();

    if (!name || name.length < 2) {
      throw new ValidationError('Lütfen adınızı ve soyadınızı eksiksiz giriniz.');
    }
    if (!address || address.length < 5) {
      throw new ValidationError('Lütfen açık teslimat adresinizi eksiksiz giriniz.');
    }
    if (!cleanCode || cleanCode.length !== 6) {
      throw new ValidationError('Lütfen e-posta adresinize gönderilen 6 haneli tek kullanımlık kodu eksiksiz giriniz.');
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Engellenmiş hesap kontrolü
    let pgUserChecked = false;
    try {
      if (rawPrisma && rawPrisma.user) {
        const existingUser = await rawPrisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          select: { id: true, isBlocked: true, blockReason: true }
        });
        pgUserChecked = true;
        if (existingUser?.isBlocked) {
          throw new AuthenticationError(
            `Bu e-posta adresi yönetici tarafından engellenmiştir. Sebep: ${
              existingUser.blockReason || 'Yönetici kısıtlaması'
            }`
          );
        }
      }
    } catch (pgErr) {
      if (pgErr instanceof AuthenticationError) throw pgErr;
      console.warn('[GuestVerifyCode PG User Check Warning]', pgErr.message);
    }

    if (!pgUserChecked) {
      const localUser = db.findUserByEmail(cleanEmail);
      if (localUser?.isBlocked) {
        throw new AuthenticationError(
          `Bu e-posta adresi yönetici tarafından engellenmiştir. Sebep: ${
            localUser.blockReason || 'Yönetici kısıtlaması'
          }`
        );
      }
    }

    const otpKey = `guest_login:${cleanEmail}`;
    let otpVerified = false;
    let pgOtpConnected = false;

    // 1. PostgreSQL üzerinde tek kullanımlık kod kontrolü ve atomik tüketim
    try {
      if (rawPrisma && rawPrisma.phoneOtp) {
        const latestPgRec = await rawPrisma.phoneOtp.findFirst({
          where: { phone: otpKey },
          orderBy: { createdAt: 'desc' }
        });
        pgOtpConnected = true;

        if (!latestPgRec) {
          throw new ValidationError(
            'Bu e-posta adresi için aktif bir doğrulama kodu bulunamadı. Lütfen önce doğrulama kodu isteyiniz.'
          );
        }

        if (latestPgRec.usedAt) {
          throw new ValidationError(
            'Bu doğrulama kodu daha önce kullanılmış veya iptal edilmiştir. Her kod yalnızca 1 kez çalışır; lütfen yeni kod isteyiniz.'
          );
        }

        const expiresAtMs = new Date(latestPgRec.expiresAt).getTime();
        if (Date.now() > expiresAtMs) {
          await rawPrisma.phoneOtp.update({
            where: { id: latestPgRec.id },
            data: { usedAt: new Date() }
          });
          throw new ValidationError(
            'Doğrulama kodunun süresi dolmuş (10 dakika). Lütfen yeni bir tek kullanımlık kod isteyiniz.'
          );
        }

        if ((latestPgRec.attempts || 0) >= MAX_OTP_ATTEMPTS) {
          await rawPrisma.phoneOtp.update({
            where: { id: latestPgRec.id },
            data: { usedAt: new Date() }
          });
          throw new ValidationError(
            'Çok fazla hatalı kod denemesi yapıldı. Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
          );
        }

        if (!verifyOtpHash(otpKey, cleanCode, latestPgRec.otpHash)) {
          const nextAttempts = (latestPgRec.attempts || 0) + 1;
          const lockedOut = nextAttempts >= MAX_OTP_ATTEMPTS;
          await rawPrisma.phoneOtp.update({
            where: { id: latestPgRec.id },
            data: {
              attempts: nextAttempts,
              ...(lockedOut ? { usedAt: new Date() } : {})
            }
          });
          throw new ValidationError(
            lockedOut
              ? 'Çok fazla hatalı deneme yapıldı (5 deneme sınırı aşıldı). Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
              : `Girdiğiniz doğrulama kodu hatalı! (Kalan deneme hakkınız: ${MAX_OTP_ATTEMPTS - nextAttempts})`
          );
        }

        // ATOMİK TEK SEFERLİK TÜKETİM: Eşzamanlı çift istekte bile aynı kod iki kez çalışamaz!
        const claimed = await rawPrisma.phoneOtp.updateMany({
          where: { id: latestPgRec.id, usedAt: null },
          data: { usedAt: new Date() }
        });
        if (claimed.count !== 1) {
          throw new ValidationError(
            'Bu doğrulama kodu daha önce kullanılmış. Her kod yalnızca 1 kez çalışır; lütfen yeni kod isteyiniz.'
          );
        }

        // Aynı e-postaya ait kalmış tüm eski kullanılmamış kodları da kapat
        await rawPrisma.phoneOtp.updateMany({
          where: { phone: otpKey, usedAt: null },
          data: { usedAt: new Date() }
        });

        otpVerified = true;
        try {
          db.invalidateUnusedOtps(otpKey);
        } catch {}
      }
    } catch (pgOtpErr) {
      if (pgOtpErr instanceof ValidationError || pgOtpErr instanceof AuthenticationError) {
        throw pgOtpErr;
      }
      console.warn('[GuestVerifyCode PG OTP Warning]', pgOtpErr.message);
    }

    // 2. Yerel DB yedeği (yalnızca PostgreSQL erişilemezse)
    if (!otpVerified && !pgOtpConnected) {
      const localRec = db.getLatestPhoneOtp(otpKey);
      if (!localRec) {
        throw new ValidationError(
          'Bu e-posta adresi için aktif bir doğrulama kodu bulunamadı. Lütfen önce doğrulama kodu isteyiniz.'
        );
      }
      if (localRec.usedAt) {
        throw new ValidationError(
          'Bu doğrulama kodu daha önce kullanılmış veya iptal edilmiştir. Her kod yalnızca 1 kez çalışır; lütfen yeni kod isteyiniz.'
        );
      }

      const expiresAtMs = new Date(localRec.expiresAt).getTime();
      if (Date.now() > expiresAtMs) {
        db.markOtpUsed(localRec.id);
        throw new ValidationError(
          'Doğrulama kodunun süresi dolmuş (10 dakika). Lütfen yeni bir tek kullanımlık kod isteyiniz.'
        );
      }

      if ((localRec.attempts || 0) >= MAX_OTP_ATTEMPTS) {
        db.markOtpUsed(localRec.id);
        throw new ValidationError(
          'Çok fazla hatalı kod denemesi yapıldı. Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
        );
      }

      if (!verifyOtpHash(otpKey, cleanCode, localRec.otpHash)) {
        const nextAttempts = db.incrementOtpAttempts(localRec.id);
        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
        if (remaining === 0) db.markOtpUsed(localRec.id);
        throw new ValidationError(
          remaining === 0
            ? 'Çok fazla hatalı deneme yapıldı (5 deneme sınırı aşıldı). Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
            : `Girdiğiniz doğrulama kodu hatalı! (Kalan deneme hakkınız: ${remaining})`
        );
      }

      db.markOtpUsed(localRec.id);
      db.invalidateUnusedOtps(otpKey);
      otpVerified = true;
    }

    if (!otpVerified) {
      throw new ValidationError(
        'Doğrulama kodu doğrulanamadı. Lütfen yeni bir tek kullanımlık kod isteyiniz.'
      );
    }

    // İmzalı geçici misafir oturumu (2 saat geçerli; sipariş teslim/iptal edildiğinde otomatik kapanır)
    const guestSessionId = `gs_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const guestToken = signJwtToken(
      {
        sub: `guest_verified:${guestSessionId}`,
        email: cleanEmail,
        name,
        type: 'customer'
      },
      2
    );

    const guestUser = {
      id: `guest_${guestSessionId}`,
      name,
      email: cleanEmail,
      phone,
      address,
      isGuest: true,
      emailVerified: true,
      phoneVerified: true,
      createdAt: new Date().toISOString()
    };

    void logUserActivity({
      user: { name, email: cleanEmail },
      action: 'GUEST_EMAIL_VERIFIED',
      category: 'AUTH',
      level: 'INFO',
      message: `Misafir e-posta tek kullanımlık kod ile doğrulandı: ${name} (${cleanEmail})`,
      details: { guestSessionId, email: cleanEmail },
      req: request
    }).catch(() => {});

    const response = jsonSuccess({
      verified: true,
      message: 'Tek kullanımlık kodunuz doğrulandı! Misafir oturumunuz açıldı.',
      data: {
        user: guestUser,
        token: guestToken
      }
    });
    response.headers.append('Set-Cookie', buildAuthCookieHeader(guestToken, 'sd_auth_token', 2 * 3600));
    return response;
  } catch (error) {
    return handleApiError(error, '/api/auth/guest/verify-code', request);
  }
}
