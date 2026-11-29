import crypto from 'crypto';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import {
  AuthenticationError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { checkRateLimit } from '@/lib/security/auth';
import { hashOtp } from '@/lib/security/whatsapp';
import { sendGuestLoginVerificationCode } from '@/lib/email';
import { validateEmailAddressServer } from '@/lib/serverEmailVerify';
import { getMailFailureMessage } from '@/lib/pendingRegistration';
import {
  sanitizeEmailOrUsername,
  sanitizePhone,
  sanitizeText
} from '@/lib/security/validation';

export const dynamic = 'force-dynamic';

const GUEST_OTP_TTL_MS = 10 * 60 * 1000; // 10 dakika
const GUEST_RESEND_COOLDOWN_MS = 45 * 1000; // 45 saniye

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/guest/send-code',
      maxRequests: 6,
      windowMs: 5 * 60 * 1000
    });

    const body = await parseJsonBody(request);
    const name = sanitizeText(body.name, 120, 'Ad Soyad', '/api/auth/guest/send-code');
    const email = sanitizeEmailOrUsername(body.email, false, '/api/auth/guest/send-code');
    const phone = sanitizePhone(body.phone || '', true);
    const address = sanitizeText(body.address || '', 400, 'Teslimat Adresi', '/api/auth/guest/send-code');

    if (!name || name.length < 2) {
      throw new ValidationError('Lütfen adınızı ve soyadınızı eksiksiz giriniz.');
    }
    if (!address || address.length < 5) {
      throw new ValidationError('Lütfen açık teslimat adresinizi eksiksiz giriniz.');
    }

    const emailValidation = await validateEmailAddressServer(email);
    if (!emailValidation.valid) {
      throw new ValidationError(emailValidation.error);
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Engellenmiş hesap kontrolü
    let pgConnected = false;
    try {
      if (rawPrisma && rawPrisma.user) {
        const existingUser = await rawPrisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          select: { id: true, isBlocked: true, blockReason: true }
        });
        pgConnected = true;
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
      console.warn('[GuestSendCode PG User Check Warning]', pgErr.message);
    }

    if (!pgConnected) {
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

    // Aynı e-posta için ardışık kod gönderiminde bekleme süresi kontrolü
    try {
      if (rawPrisma && rawPrisma.phoneOtp) {
        const latestPgOtp = await rawPrisma.phoneOtp.findFirst({
          where: { phone: otpKey },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true }
        });
        if (latestPgOtp?.createdAt) {
          const elapsed = Date.now() - new Date(latestPgOtp.createdAt).getTime();
          if (elapsed < GUEST_RESEND_COOLDOWN_MS) {
            const waitSec = Math.ceil((GUEST_RESEND_COOLDOWN_MS - elapsed) / 1000);
            throw new ValidationError(
              `Yeni doğrulama kodu istemek için lütfen ${waitSec} saniye bekleyiniz.`
            );
          }
        }
      }
    } catch (cooldownErr) {
      if (cooldownErr instanceof ValidationError) throw cooldownErr;
      const latestLocal = db.getLatestPhoneOtp(otpKey);
      if (latestLocal?.createdAt) {
        const elapsed = Date.now() - new Date(latestLocal.createdAt).getTime();
        if (elapsed < GUEST_RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((GUEST_RESEND_COOLDOWN_MS - elapsed) / 1000);
          throw new ValidationError(
            `Yeni doğrulama kodu istemek için lütfen ${waitSec} saniye bekleyiniz.`
          );
        }
      }
    }

    // Kriptografik tek kullanımlık 6 haneli kod üret
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + GUEST_OTP_TTL_MS;
    const otpHash = hashOtp(otpKey, otpCode);

    // Önceki tüm aktif misafir kodlarını iptal et, yenisini kaydet
    let createdPgOtpId = null;
    try {
      if (rawPrisma && rawPrisma.phoneOtp) {
        await rawPrisma.phoneOtp.updateMany({
          where: { phone: otpKey, usedAt: null },
          data: { usedAt: new Date() }
        });
        const createdPg = await rawPrisma.phoneOtp.create({
          data: {
            phone: otpKey,
            otpHash,
            expiresAt: new Date(expiresAt)
          }
        });
        createdPgOtpId = createdPg.id;
      }
    } catch (pgSaveErr) {
      console.warn('[GuestSendCode PG OTP Save Warning]', pgSaveErr.message);
    }

    let createdLocalOtpId = null;
    try {
      db.invalidateUnusedOtps(otpKey);
      const localRec = db.savePhoneOtp({
        phone: otpKey,
        otpHash,
        expiresAt
      });
      createdLocalOtpId = localRec?.id || null;
    } catch (localSaveErr) {
      console.warn('[GuestSendCode Local OTP Save Warning]', localSaveErr.message);
    }

    // E-posta ile tek kullanımlık kodu gönder
    const emailRes = await sendGuestLoginVerificationCode({
      toEmail: cleanEmail,
      userName: name,
      verificationCode: otpCode
    });

    if (!emailRes?.success) {
      // Mail gönderilemediyse az önce oluşturulan kodu hemen iptal et
      try {
        if (createdPgOtpId && rawPrisma && rawPrisma.phoneOtp) {
          await rawPrisma.phoneOtp.update({
            where: { id: createdPgOtpId },
            data: { usedAt: new Date() }
          });
        }
      } catch {}
      try {
        if (createdLocalOtpId) db.markOtpUsed(createdLocalOtpId);
      } catch {}

      throw new ValidationError(getMailFailureMessage(emailRes?.reason));
    }

    return jsonSuccess({
      message:
        'Tek kullanımlık 6 haneli doğrulama kodunuz e-posta adresinize gönderildi! Bu kod yalnızca 1 kez kullanılabilir ve 10 dakika geçerlidir.',
      data: {
        email: cleanEmail,
        name,
        phone,
        address,
        expiresInSeconds: Math.floor(GUEST_OTP_TTL_MS / 1000),
        cooldownSeconds: Math.floor(GUEST_RESEND_COOLDOWN_MS / 1000),
        emailSent: true
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/guest/send-code', request);
  }
}
