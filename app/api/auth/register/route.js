import crypto from 'crypto';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import {
  ConflictError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import { checkRateLimit, hashPassword } from '@/lib/security/auth';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';
import { hashOtp } from '@/lib/security/whatsapp';
import { sendEmailVerificationCode } from '@/lib/email';
import { validateEmailAddressServer } from '@/lib/serverEmailVerify';
import { getMailFailureMessage, signPendingRegistration } from '@/lib/pendingRegistration';
import { getDeliveryQuote } from '@/lib/deliveryDistance';
import { logUserActivity } from '@/lib/activityLogger';
import {
  sanitizeEmailOrUsername,
  sanitizePhone,
  sanitizeText
} from '@/lib/security/validation';

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/register',
      maxRequests: 6,
      windowMs: 5 * 60 * 1000
    });

    const body = await parseJsonBody(request);
    const name = sanitizeText(body.name, 120, 'Ad Soyad', '/api/auth/register');
    const email = sanitizeEmailOrUsername(body.email, false, '/api/auth/register');
    const phone = sanitizePhone(body.phone || '', true);
    const address = sanitizeText(body.address || '', 400, 'Adres', '/api/auth/register');
    const neighborhood = sanitizeText(body.neighborhood || '', 120, 'Mahalle', '/api/auth/register');
    const rawLat = body.customerLat !== undefined && body.customerLat !== null && body.customerLat !== '' ? Number(body.customerLat) : null;
    const rawLng = body.customerLng !== undefined && body.customerLng !== null && body.customerLng !== '' ? Number(body.customerLng) : null;
    const pass = String(body.pass || '');
    const confirmPass = String(body.confirmPass ?? body.passConfirm ?? body.confirmPassword ?? '');

    if (!name || name.length < 2) {
      throw new ValidationError('Lütfen geçerli bir Ad Soyad giriniz.');
    }
    if (!address || address.length < 5) {
      throw new ValidationError('Lütfen açık teslimat adresinizi eksiksiz giriniz.');
    }
    const passwordCheck = validatePasswordStrength(pass, { email, name });
    if (!passwordCheck.valid) {
      throw new ValidationError(passwordCheck.error);
    }
    const matchCheck = validatePasswordMatch(pass, confirmPass);
    if (!matchCheck.valid) {
      throw new ValidationError(matchCheck.error);
    }

    const emailValidation = await validateEmailAddressServer(email);
    if (!emailValidation.valid) {
      throw new ValidationError(emailValidation.error);
    }

    const cleanEmail = String(email).trim().toLowerCase();

    let pgConnected = false;
    let existingPrisma = null;

    try {
      if (rawPrisma && rawPrisma.user) {
        existingPrisma = await rawPrisma.user.findFirst({
          where: {
            email: { equals: cleanEmail, mode: 'insensitive' }
          }
        });
        pgConnected = true;
      }
    } catch (e) {
      console.warn('Prisma register lookup warning:', e.message);
    }

    if (pgConnected) {
      if (existingPrisma) {
        throw new ConflictError('Bu e-posta adresi ile zaten bir hesap mevcut.');
      }
    } else {
      const existingLocal = db.findUserByEmail(cleanEmail);
      if (existingLocal) {
        throw new ConflictError('Bu e-posta adresi ile zaten bir hesap mevcut.');
      }
    }

    // GÜVENLİK: Doğrulama tamamlanmadan veritabanına kesinlikle kayıt yazılmaz.
    // Arka plan konum/bölge uyum kontrolü (kaydı bloklamaz, yalnızca arka planda doğrular ve loglar)
    try {
      const regQuote = await getDeliveryQuote({
        address,
        neighborhood,
        orderAmount: 0,
        lat: Number.isFinite(rawLat) ? rawLat : null,
        lng: Number.isFinite(rawLng) ? rawLng : null
      });
      const rc = regQuote?.regionCheck;
      const hasMismatch = rc?.status === 'mismatch_gps' || rc?.status === 'mismatch_address';
      if (rc) {
        logUserActivity({
          user: { name, email: cleanEmail, roleName: 'Yeni Üye' },
          action: hasMismatch ? 'REGISTER_LOCATION_MISMATCH' : 'REGISTER_LOCATION_CHECK',
          category: 'USER',
          level: hasMismatch ? 'WARN' : 'INFO',
          message: hasMismatch
            ? `Kayıt konum/bölge uyuşmazlığı: Seçilen "${rc.selectedNeighborhood}", Tespit edilen "${rc.detectedNeighborhood}"${regQuote?.distanceKm ? ` (~${regQuote.distanceKm} km)` : ''}`
            : `Kayıt bölge doğrulaması tamamlandı: "${rc.selectedNeighborhood || neighborhood || 'Belirtilmedi'}"${regQuote?.distanceKm ? ` (~${regQuote.distanceKm} km)` : ''}`,
          details: {
            selectedNeighborhood: rc.selectedNeighborhood,
            detectedNeighborhood: rc.detectedNeighborhood,
            gpsNeighborhood: rc.gpsNeighborhood,
            addressNeighborhood: rc.addressNeighborhood,
            distanceKm: regQuote?.distanceKm ?? null,
            effectiveMinOrder: regQuote?.effectiveMinOrder ?? null
          },
          req: request
        }).catch(() => {});
      }
    } catch {}

    const passHash = hashPassword(pass);
    const verificationMethod = body.verificationMethod === 'whatsapp' ? 'whatsapp' : 'email';

    if (verificationMethod === 'email') {
      const otpKey = `verify:${cleanEmail}`;
      const otpCode = String(crypto.randomInt(100000, 999999));
      const otpHash = hashOtp(otpKey, otpCode);

      const emailRes = await sendEmailVerificationCode({
        toEmail: cleanEmail,
        userName: name,
        verificationCode: otpCode
      });

      if (!emailRes?.success) {
        throw new ValidationError(getMailFailureMessage(emailRes?.reason));
      }

      const pendingToken = signPendingRegistration({
        name,
        email: cleanEmail,
        phone: phone || '',
        address: address || '',
        passHash,
        otpHash
      });

      return jsonSuccess({
        message: 'Doğrulama kodunuz e-posta adresinize gönderildi! Kodu girerek üyeliğinizi tamamlayabilirsiniz.',
        pendingApproval: true,
        verificationMethod: 'email',
        requiresEmailVerification: true,
        emailSent: true,
        pendingToken,
        data: {
          user: {
            name,
            email: cleanEmail,
            phone: phone || ''
          }
        }
      });
    }

    const pendingToken = signPendingRegistration({
      name,
      email: cleanEmail,
      phone: phone || '',
      address: address || '',
      passHash,
      otpHash: ''
    });

    return jsonSuccess({
      message:
        'Son adım! WhatsApp onay talebi butonuna bastığınızda talebiniz yöneticiye iletilir ve mesajınız açılır.',
      pendingApproval: true,
      verificationMethod: 'whatsapp',
      requiresEmailVerification: false,
      emailSent: false,
      pendingToken,
      data: {
        user: {
          name,
          email: cleanEmail,
          phone: phone || ''
        }
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/auth/register', request);
  }
}
