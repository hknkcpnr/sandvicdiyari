import crypto from 'crypto';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import {
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { checkRateLimit } from '@/lib/security/auth';
import { hashOtp } from '@/lib/security/whatsapp';
import { sendEmailVerificationCode } from '@/lib/email';
import {
  getMailFailureMessage,
  signPendingRegistration,
  verifyPendingRegistration
} from '@/lib/pendingRegistration';

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/resend-email-code',
      maxRequests: 5,
      windowMs: 60 * 1000
    });

    const body = await parseJsonBody(request);
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new ValidationError('Lütfen geçerli bir e-posta adresi giriniz.');
    }

    // YOL A: DB'ye henüz yazılmamış imzalı kayıt oturumu -> DB'ye hiç yazmadan yeni kod gönder
    if (pendingToken) {
      const pending = verifyPendingRegistration(pendingToken);
      if (!pending || pending.email !== cleanEmail) {
        throw new ValidationError('Kayıt oturumunuzun süresi dolmuş. Lütfen kayıt formunu tekrar doldurunuz.');
      }

      const otpKey = `verify:${pending.email}`;
      const otpCode = String(crypto.randomInt(100000, 999999));
      const otpHash = hashOtp(otpKey, otpCode);

      const emailRes = await sendEmailVerificationCode({
        toEmail: pending.email,
        userName: pending.name,
        verificationCode: otpCode
      });

      if (!emailRes.success) {
        throw new ValidationError(getMailFailureMessage(emailRes.reason));
      }

      const newPendingToken = signPendingRegistration({
        name: pending.name,
        email: pending.email,
        phone: pending.phone,
        address: pending.address,
        passHash: pending.passHash,
        otpHash
      });

      return jsonSuccess({
        message: 'Yeni 6 haneli doğrulama kodunuz e-posta adresinize gönderildi!',
        pendingToken: newPendingToken,
        data: {
          email: pending.email,
          emailSent: true
        }
      });
    }

    // YOL B: Önceden DB'de bekleyen kullanıcılar için
    let foundUser = null;
    try {
      if (rawPrisma && rawPrisma.user) {
        const pgUser = await rawPrisma.user.findFirst({
          where: {
            email: { equals: cleanEmail, mode: 'insensitive' }
          }
        });
        if (pgUser) {
          foundUser = {
            id: pgUser.id,
            name: pgUser.name,
            email: pgUser.email,
            phoneVerified: Boolean(pgUser.phoneVerified),
            isBlocked: Boolean(pgUser.isBlocked)
          };
        }
      }
    } catch (pgErr) {
      console.warn('[Prisma ResendEmailCode Lookup Warning]', pgErr.message);
    }

    if (!foundUser) {
      foundUser = db.findUserByEmail(cleanEmail);
    }

    // Hesap keşfini (account enumeration) engellemek için kayıtlı olmayan / zaten onaylı / engelli
    // hesaplara ayrıştırıcı hata yerine aynı genel yanıt döndürülür.
    if (
      !foundUser ||
      foundUser.isBlocked ||
      Boolean(foundUser.phoneVerified ?? foundUser.phone_verified)
    ) {
      return jsonSuccess({
        message:
          'Eğer bu e-posta adresi için onay bekleyen bir kayıt varsa yeni 6 haneli doğrulama kodu gönderilmiştir.',
        data: {
          email: cleanEmail,
          emailSent: true
        }
      });
    }

    const targetEmail = String(foundUser.email || cleanEmail).trim().toLowerCase();
    const otpKey = `verify:${targetEmail}`;
    const otpCode = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 30 * 60 * 1000;
    const otpHash = hashOtp(otpKey, otpCode);

    try {
      db.savePhoneOtp({
        phone: otpKey,
        otpHash,
        expiresAt
      });
    } catch {}

    try {
      if (rawPrisma && rawPrisma.phoneOtp) {
        await rawPrisma.phoneOtp.create({
          data: {
            phone: otpKey,
            otpHash,
            expiresAt: new Date(expiresAt)
          }
        });
      }
    } catch (pgOtpErr) {
      console.warn('[PostgreSQL ResendEmailCode OTP Save Warning]', pgOtpErr.message);
    }

    const emailRes = await sendEmailVerificationCode({
      toEmail: targetEmail,
      userName: foundUser.name,
      verificationCode: otpCode
    });

    if (!emailRes.success) {
      throw new ValidationError(getMailFailureMessage(emailRes.reason));
    }

    return jsonSuccess({
      message: 'Yeni 6 haneli doğrulama kodunuz e-posta adresinize gönderildi!',
      data: {
        email: targetEmail,
        emailSent: true
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/resend-email-code', request);
  }
}
