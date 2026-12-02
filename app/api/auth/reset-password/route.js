import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import {
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { checkRateLimit, hashPassword } from '@/lib/security/auth';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';
import { verifyOtpHash } from '@/lib/security/whatsapp';

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request) {
  try {
    // 1. Sıkı IP bazlı Rate Limit kontrolü (5 dakikada maks 8 istek)
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/reset-password',
      maxRequests: 8,
      windowMs: 5 * 60 * 1000
    });

    const body = await parseJsonBody(request);
    const email = String(body.email || body.identifier || '').trim().toLowerCase();
    const code = String(body.code || '').replace(/\D/g, '').trim();
    const newPassword = String(body.newPassword || body.password || '');
    const confirmPassword = String(body.confirmPassword ?? body.newPasswordConfirm ?? body.confirmPass ?? '');

    if (!email || !email.includes('@')) {
      throw new ValidationError('Lütfen geçerli bir e-posta adresi giriniz.');
    }

    if (!code || code.length !== 6) {
      throw new ValidationError('Lütfen 6 haneli doğrulama kodunu eksiksiz giriniz.');
    }

    const passwordCheck = validatePasswordStrength(newPassword, { email });
    if (!passwordCheck.valid) {
      throw new ValidationError(passwordCheck.error);
    }

    const matchCheck = validatePasswordMatch(newPassword, confirmPassword);
    if (!matchCheck.valid) {
      throw new ValidationError(matchCheck.error);
    }

    // 2. Doğrulama Kodunu Deneme Limiti ile Kontrol Et (PostgreSQL + Yerel DB Fallback)
    let otpValid = false;
    let pgHandled = false;

    try {
      if (rawPrisma && rawPrisma.phoneOtp) {
        const pgRec = await rawPrisma.phoneOtp.findFirst({
          where: {
            phone: email,
            usedAt: null
          },
          orderBy: { createdAt: 'desc' }
        });

        if (pgRec) {
          pgHandled = true;
          const expiresAtMs = new Date(pgRec.expiresAt).getTime();

          if (Date.now() > expiresAtMs) {
            await rawPrisma.phoneOtp.update({
              where: { id: pgRec.id },
              data: { usedAt: new Date() }
            });
            throw new ValidationError('Doğrulama kodunun süresi dolmuş. Lütfen yeni bir şifre sıfırlama kodu isteyiniz.');
          }

          if ((pgRec.attempts || 0) >= MAX_OTP_ATTEMPTS) {
            await rawPrisma.phoneOtp.update({
              where: { id: pgRec.id },
              data: { usedAt: new Date() }
            });
            throw new ValidationError(
              'Çok fazla hatalı kod denemesi yapıldı. Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
            );
          }

          if (verifyOtpHash(email, code, pgRec.otpHash)) {
            otpValid = true;
            await rawPrisma.phoneOtp.updateMany({
              where: { phone: email, usedAt: null },
              data: { usedAt: new Date() }
            });
          } else {
            const nextAttempts = (pgRec.attempts || 0) + 1;
            const lockedOut = nextAttempts >= MAX_OTP_ATTEMPTS;
            await rawPrisma.phoneOtp.update({
              where: { id: pgRec.id },
              data: {
                attempts: nextAttempts,
                ...(lockedOut ? { usedAt: new Date() } : {})
              }
            });
            throw new ValidationError(
              lockedOut
                ? 'Çok fazla hatalı kod denemesi yapıldı (5 deneme sınırı aşıldı). Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
                : `Girdiğiniz doğrulama kodu hatalı! (Kalan deneme hakkınız: ${MAX_OTP_ATTEMPTS - nextAttempts})`
            );
          }
        }
      }
    } catch (pgOtpErr) {
      if (pgOtpErr instanceof ValidationError) throw pgOtpErr;
      console.warn('[PostgreSQL PhoneOtp Verify Warning]', pgOtpErr.message);
    }

    // B) Yerel DB Yedeği (yalnızca PG kaydı yok/erişilemezse)
    if (!otpValid && !pgHandled) {
      const record = db.getLatestPhoneOtp(email);
      if (record && !record.usedAt) {
        const expiresAtMs = new Date(record.expiresAt).getTime();
        if (Date.now() > expiresAtMs) {
          db.markOtpUsed(record.id);
          throw new ValidationError('Doğrulama kodunun süresi dolmuş. Lütfen yeni bir şifre sıfırlama kodu isteyiniz.');
        }

        const currentAttempts = db.incrementOtpAttempts(record.id);
        if (currentAttempts > MAX_OTP_ATTEMPTS) {
          db.markOtpUsed(record.id);
          throw new ValidationError(
            'Çok fazla hatalı kod denemesi yapıldı. Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
          );
        }

        if (verifyOtpHash(email, code, record.otpHash)) {
          otpValid = true;
          db.markOtpUsed(record.id);
        } else {
          const remaining = Math.max(0, MAX_OTP_ATTEMPTS - currentAttempts);
          if (remaining === 0) db.markOtpUsed(record.id);
          throw new ValidationError(
            remaining === 0
              ? 'Çok fazla hatalı kod denemesi yapıldı (5 deneme sınırı aşıldı). Lütfen yeni kod isteyiniz.'
              : `Girdiğiniz doğrulama kodu hatalı! (Kalan deneme hakkınız: ${remaining})`
          );
        }
      }
    }

    if (!otpValid) {
      throw new ValidationError('Girdiğiniz doğrulama kodu geçersiz veya süresi dolmuş. Lütfen tekrar deneyiniz.');
    }

    // 3. Şifreyi Hash'le ve Kaydet
    const passHash = hashPassword(newPassword);
    let updated = false;

    try {
      if (rawPrisma && rawPrisma.user) {
        const res = await rawPrisma.user.updateMany({
          where: {
            OR: [
              { email: { equals: email, mode: 'insensitive' } },
              { email: { equals: `${email}@sandwichdiyari.com`, mode: 'insensitive' } }
            ]
          },
          data: {
            passHash,
            updatedAt: new Date()
          }
        });
        if (res.count > 0) updated = true;
      }
    } catch (pgErr) {
      console.warn('Prisma reset-password update warning:', pgErr.message);
    }

    const localUpdated = db.updateUserPassword(email, newPassword);
    if (localUpdated) updated = true;

    if (!updated) {
      throw new ValidationError('Kullanıcı hesabı bulunamadı veya güncellenemedi.');
    }

    return jsonSuccess({
      message: 'Şifreniz başarıyla yenilendi! Yeni şifrenizle giriş yapabilirsiniz.',
      data: {
        success: true
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/reset-password', request);
  }
}
