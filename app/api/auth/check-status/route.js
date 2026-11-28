import crypto from 'crypto';
import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import { jsonSuccess, handleApiError, ValidationError } from '@/lib/security/errors';
import { buildAuthCookieHeader, checkRateLimit, signJwtToken } from '@/lib/security/auth';
import { verifyPendingRegistration } from '@/lib/pendingRegistration';

function timingSafeStringMatch(a, b) {
  const s1 = String(a || '').trim();
  const s2 = String(b || '').trim();
  if (!s1 || !s2) return false;
  const h1 = crypto.createHash('sha256').update(s1).digest();
  const h2 = crypto.createHash('sha256').update(s2).digest();
  return crypto.timingSafeEqual(h1, h2);
}

export async function GET(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'GET:/api/auth/check-status',
      maxRequests: 30,
      windowMs: 60 * 1000
    });

    const { searchParams } = new URL(request.url);
    const pendingToken = String(searchParams.get('pendingToken') || '').trim();
    const pending = verifyPendingRegistration(pendingToken);

    if (!pending || !pending.email) {
      throw new ValidationError('Geçersiz veya süresi dolmuş onay oturumu. Lütfen tekrar giriş yapın.');
    }

    const cleanEmail = pending.email;

    // 1. Prisma / Supabase PostgreSQL
    let dbUser = null;
    let pgConnected = false;
    try {
      if (rawPrisma && rawPrisma.user) {
        dbUser = await rawPrisma.user.findFirst({
          where: {
            email: { equals: cleanEmail, mode: 'insensitive' }
          }
        });
        pgConnected = true;
      }
    } catch (e) {
      console.warn('Prisma check-status warning:', e.message);
    }

    // 2. Yerel DB yedeği (yalnızca Supabase erişilemezse)
    const localUser = !pgConnected && cleanEmail ? db.findUserByEmail(cleanEmail) : null;
    const user = dbUser || localUser;

    if (!user) {
      return jsonSuccess({
        approved: false,
        notFound: true,
        message: 'Kullanıcı kaydı bulunamadı.'
      });
    }

    if (user.isBlocked) {
      return jsonSuccess({
        approved: false,
        blocked: true,
        message: `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${user.blockReason || 'Yönetici kısıtlaması'}`
      });
    }

    const isApproved = Boolean(user.phoneVerified ?? user.phone_verified);

    if (!isApproved) {
      return jsonSuccess({
        approved: false,
        message: 'Restoran yöneticisi onayı bekleniyor.'
      });
    }

    const storedPassHash = user.passHash || user.pass || '';
    const passHashMatches = timingSafeStringMatch(pending.passHash, storedPassHash);

    if (!passHashMatches) {
      return jsonSuccess({
        approved: true,
        requiresLogin: true,
        message: 'Hesabınız onaylandı! Lütfen şifrenizle giriş yapınız.'
      });
    }

    const { pass: _, passHash: __, ...userSafe } = user;
    const token = signJwtToken(
      {
        sub: String(user.id || user.email),
        email: user.email,
        name: user.name,
        type: 'customer'
      },
      2
    );

    const response = jsonSuccess({
      approved: true,
      message: 'Hesabınız onaylandı! Oturum açılıyor.',
      data: {
        user: userSafe,
        token
      }
    });
    response.headers.append('Set-Cookie', buildAuthCookieHeader(token, 'sd_auth_token', 2 * 3600));
    return response;
  } catch (error) {
    return handleApiError(error, '/api/auth/check-status', request);
  }
}
