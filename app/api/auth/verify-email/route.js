import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import { invalidateAdminUsersServerCache } from '@/lib/productCache';
import {
  AuthenticationError,
  ConflictError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { buildAuthCookieHeader, checkRateLimit, signJwtToken } from '@/lib/security/auth';
import { verifyOtpHash } from '@/lib/security/whatsapp';
import { verifyPendingRegistration } from '@/lib/pendingRegistration';

const MAX_VERIFY_ATTEMPTS = 5;

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/verify-email',
      maxRequests: 10,
      windowMs: 60 * 1000
    });

    const body = await parseJsonBody(request);
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const cleanCode = String(body.code || '').replace(/\D/g, '').trim();
    const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new ValidationError('Lütfen geçerli bir e-posta adresi giriniz.');
    }

    if (!cleanCode || cleanCode.length !== 6) {
      throw new ValidationError('Lütfen e-postanıza gelen 6 haneli doğrulama kodunu eksiksiz giriniz.');
    }

    // E-posta bazlı kaba kuvvet (brute-force) engeli (15 dakikada maks 5 deneme)
    checkRateLimit(request, {
      keyPrefix: `POST:/api/auth/verify-email:target:${cleanEmail}`,
      maxRequests: MAX_VERIFY_ATTEMPTS,
      windowMs: 15 * 60 * 1000,
      blockDurationMs: 15 * 60 * 1000
    });

    const otpKey = `verify:${cleanEmail}`;
    let verifiedUser = null;

    if (pendingToken) {
      // YOL A: Henüz DB'ye kaydedilmemiş imzalı kayıt oturumu -> kodu doğrula ve ŞİMDİ kaydet
      const pending = verifyPendingRegistration(pendingToken);
      if (!pending || pending.email !== cleanEmail) {
        throw new ValidationError('Kayıt oturumunuzun süresi dolmuş. Lütfen kayıt formunu tekrar doldurunuz.');
      }

      if (!pending.otpHash || !verifyOtpHash(otpKey, cleanCode, pending.otpHash)) {
        throw new ValidationError(
          'Girdiğiniz doğrulama kodu geçersiz. Lütfen e-postanızdaki 6 haneli kodu kontrol ediniz.'
        );
      }

      let pgConnected = false;
      let existingPg = null;
      try {
        if (rawPrisma && rawPrisma.user) {
          existingPg = await rawPrisma.user.findFirst({
            where: {
              email: { equals: cleanEmail, mode: 'insensitive' }
            }
          });
          pgConnected = true;
        }
      } catch (pgErr) {
        console.warn('[Prisma VerifyEmail Lookup Warning]', pgErr.message);
      }

      if (pgConnected) {
        if (existingPg) {
          if (existingPg.isBlocked) {
            throw new AuthenticationError(
              `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${existingPg.blockReason || 'Kullanım şartları ihlali.'}`
            );
          }
          if (existingPg.phoneVerified) {
            throw new ConflictError('Bu e-posta adresi ile zaten doğrulanmış bir hesap mevcut. Doğrudan giriş yapabilirsiniz.');
          }
          const updated = await rawPrisma.user.update({
            where: { id: existingPg.id },
            data: {
              phoneVerified: true,
              phoneVerifiedAt: new Date(),
              updatedAt: new Date()
            }
          });
          verifiedUser = {
            id: updated.id,
            name: updated.name,
            email: updated.email,
            phone: updated.phone || '',
            address: updated.address || '',
            phoneVerified: true,
            phoneVerifiedAt: updated.phoneVerifiedAt,
            isBlocked: Boolean(updated.isBlocked),
            blockReason: updated.blockReason || '',
            notifications: Array.isArray(updated.notifications) ? updated.notifications : []
          };
        } else {
          const created = await rawPrisma.user.create({
            data: {
              id: `u_${Date.now()}`,
              name: pending.name,
              email: cleanEmail,
              phone: pending.phone || '',
              address: pending.address || '',
              passHash: pending.passHash,
              phoneVerified: true,
              phoneVerifiedAt: new Date(),
              isBlocked: false,
              blockReason: '',
              notifications: []
            }
          });
          verifiedUser = {
            id: created.id,
            name: created.name,
            email: created.email,
            phone: created.phone || '',
            address: created.address || '',
            phoneVerified: true,
            phoneVerifiedAt: created.phoneVerifiedAt,
            isBlocked: false,
            blockReason: '',
            notifications: []
          };
        }
      }

      // Yerel DB yedeğine de senkronize et
      try {
        const existingLocal = db.findUserByEmail(cleanEmail);
        if (existingLocal) {
          if (!pgConnected && existingLocal.phoneVerified) {
            throw new ConflictError('Bu e-posta adresi ile zaten doğrulanmış bir hesap mevcut.');
          }
          const updatedLocal = db.updateUserPhoneVerified(cleanEmail, true);
          if (!verifiedUser) verifiedUser = updatedLocal;
        } else {
          const createdLocal = db.createUser({
            name: pending.name,
            email: cleanEmail,
            phone: pending.phone || '',
            phoneVerified: true,
            phoneVerifiedAt: new Date().toISOString(),
            address: pending.address || '',
            pass: pending.passHash
          });
          if (!verifiedUser) verifiedUser = createdLocal;
        }
      } catch (localErr) {
        if (localErr instanceof ConflictError) throw localErr;
      }
    } else {
      // YOL B: Önceden DB'de bekleyen kullanıcı doğrulaması (5 deneme limiti + atomik tüketim)
      let otpValid = false;
      let pgHandled = false;

      try {
        if (rawPrisma && rawPrisma.phoneOtp) {
          const latestRec = await rawPrisma.phoneOtp.findFirst({
            where: {
              phone: otpKey,
              usedAt: null
            },
            orderBy: { createdAt: 'desc' }
          });

          if (latestRec) {
            pgHandled = true;
            const expiresAtMs = new Date(latestRec.expiresAt).getTime();
            if (Date.now() > expiresAtMs + 60 * 1000) {
              await rawPrisma.phoneOtp.update({
                where: { id: latestRec.id },
                data: { usedAt: new Date() }
              });
              throw new ValidationError('Doğrulama kodunun süresi dolmuş. Lütfen yeni kod isteyiniz.');
            }

            if ((latestRec.attempts || 0) >= MAX_VERIFY_ATTEMPTS) {
              await rawPrisma.phoneOtp.update({
                where: { id: latestRec.id },
                data: { usedAt: new Date() }
              });
              throw new ValidationError(
                'Çok fazla hatalı kod denemesi yapıldı. Güvenliğiniz için kod iptal edildi, lütfen yeni kod isteyiniz.'
              );
            }

            if (verifyOtpHash(otpKey, cleanCode, latestRec.otpHash)) {
              const claimed = await rawPrisma.phoneOtp.updateMany({
                where: { id: latestRec.id, usedAt: null },
                data: { usedAt: new Date() }
              });
              if (claimed.count === 1) {
                otpValid = true;
                await rawPrisma.phoneOtp.updateMany({
                  where: { phone: otpKey, usedAt: null },
                  data: { usedAt: new Date() }
                });
              }
            } else {
              const nextAttempts = (latestRec.attempts || 0) + 1;
              const lockedOut = nextAttempts >= MAX_VERIFY_ATTEMPTS;
              await rawPrisma.phoneOtp.update({
                where: { id: latestRec.id },
                data: {
                  attempts: nextAttempts,
                  ...(lockedOut ? { usedAt: new Date() } : {})
                }
              });
              throw new ValidationError(
                lockedOut
                  ? 'Çok fazla hatalı kod denemesi yapıldı (5 deneme sınırı aşıldı). Lütfen yeni kod isteyiniz.'
                  : `Girdiğiniz doğrulama kodu hatalı! (Kalan deneme hakkınız: ${MAX_VERIFY_ATTEMPTS - nextAttempts})`
              );
            }
          }
        }
      } catch (pgOtpErr) {
        if (pgOtpErr instanceof ValidationError) throw pgOtpErr;
        console.warn('[PostgreSQL VerifyEmail OTP Warning]', pgOtpErr.message);
      }

      if (!otpValid && !pgHandled) {
        const record = db.getLatestPhoneOtp(otpKey);
        if (record && !record.usedAt) {
          const expiresAtMs = new Date(record.expiresAt).getTime();
          if (Date.now() > expiresAtMs + 60 * 1000) {
            db.markOtpUsed(record.id);
            throw new ValidationError('Doğrulama kodunun süresi dolmuş. Lütfen yeni kod isteyiniz.');
          }
          const currentAttempts = db.incrementOtpAttempts(record.id);
          if (currentAttempts > MAX_VERIFY_ATTEMPTS) {
            db.markOtpUsed(record.id);
            throw new ValidationError(
              'Çok fazla hatalı kod denemesi yapıldı. Lütfen yeni kod isteyiniz.'
            );
          }
          if (verifyOtpHash(otpKey, cleanCode, record.otpHash)) {
            otpValid = true;
            db.markOtpUsed(record.id);
          }
        }
      }

      if (!otpValid) {
        throw new ValidationError(
          'Girdiğiniz doğrulama kodu geçersiz veya süresi dolmuş. Lütfen tekrar deneyiniz veya yeni kod isteyiniz.'
        );
      }

      try {
        if (rawPrisma && rawPrisma.user) {
          await rawPrisma.user.updateMany({
            where: {
              email: { equals: cleanEmail, mode: 'insensitive' }
            },
            data: {
              phoneVerified: true,
              phoneVerifiedAt: new Date(),
              updatedAt: new Date()
            }
          });
        }
      } catch (pgUpdateErr) {
        console.warn('[Prisma VerifyEmail User Update Warning]', pgUpdateErr.message);
      }

      try {
        db.updateUserPhoneVerified(cleanEmail, true);
      } catch {}

      try {
        if (rawPrisma && rawPrisma.user) {
          const pgUser = await rawPrisma.user.findFirst({
            where: {
              email: { equals: cleanEmail, mode: 'insensitive' }
            }
          });
          if (pgUser) {
            verifiedUser = {
              id: pgUser.id,
              name: pgUser.name,
              email: pgUser.email,
              phone: pgUser.phone || '',
              address: pgUser.address || '',
              phoneVerified: Boolean(pgUser.phoneVerified),
              phoneVerifiedAt: pgUser.phoneVerifiedAt || null,
              isBlocked: Boolean(pgUser.isBlocked),
              blockReason: pgUser.blockReason || '',
              notifications: Array.isArray(pgUser.notifications) ? pgUser.notifications : []
            };
          }
        }
      } catch {}

      if (!verifiedUser) {
        verifiedUser = db.findUserByEmail(cleanEmail);
      }
    }

    if (!verifiedUser) {
      throw new ValidationError('Kullanıcı hesabı oluşturulamadı.');
    }

    if (verifiedUser.isBlocked) {
      throw new AuthenticationError(
        `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${verifiedUser.blockReason || 'Kullanım şartları ihlali.'}`
      );
    }

    invalidateAdminUsersServerCache();

    const { pass: _, passHash: __, ...userSafe } = verifiedUser;
    const token = signJwtToken(
      {
        sub: String(verifiedUser.id || verifiedUser.email),
        email: verifiedUser.email,
        name: verifiedUser.name,
        type: 'customer'
      },
      2
    );

    const response = jsonSuccess({
      verified: true,
      message: 'E-posta adresiniz doğrulandı ve üyeliğiniz tamamlandı! Hoş geldiniz.',
      data: {
        user: userSafe,
        token
      }
    });
    response.headers.append('Set-Cookie', buildAuthCookieHeader(token, 'sd_auth_token', 2 * 3600));
    return response;
  } catch (error) {
    return handleApiError(error, '/api/auth/verify-email', request);
  }
}
