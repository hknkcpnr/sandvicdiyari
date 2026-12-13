import { db } from '@/lib/db';
import { rawPrisma } from '@/lib/prisma';
import { orm } from '@/lib/orm/postgresEngine';
import {
  AuthenticationError,
  ValidationError,
  handleApiError,
  jsonSuccess,
  parseJsonBody
} from '@/lib/security/errors';
import {
  buildAuthCookieHeader,
  buildClearCookieHeader,
  checkRateLimit,
  hashPassword,
  isPasswordHashed,
  signJwtToken,
  verifyPassword
} from '@/lib/security/auth';
import { signPendingRegistration } from '@/lib/pendingRegistration';
import { sanitizeEmailOrUsername } from '@/lib/security/validation';
import { buildTurkishPhoneLookupVariants } from '@/lib/phoneUtils';

export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/auth/login',
      maxRequests: 8,
      windowMs: 60 * 1000,
      blockDurationMs: 60 * 1000
    });

    const body = await parseJsonBody(request);
    const rawInput = String(body.email || body.phone || body.username || '').trim();
    const identifier = sanitizeEmailOrUsername(rawInput, true, '/api/auth/login');
    const email = identifier.includes('@') ? identifier : `${identifier}@sandwichdiyari.com`;
    const pass = String(body.pass || body.password || '');

    if (!pass) {
      throw new ValidationError('E-posta / telefon numarası ve şifre zorunludur.');
    }

    let user = null;
    let pgCustomerChecked = false;

    // 1. Prisma (PostgreSQL) müşteri sorgusu
    try {
      if (rawPrisma && rawPrisma.user) {
        const phoneLookup = buildTurkishPhoneLookupVariants(rawInput);
        let pgUsers = await rawPrisma.user.findMany({
          where: {
            OR: [
              { email: { equals: email, mode: 'insensitive' } },
              { email: { equals: identifier, mode: 'insensitive' } },
              { name: { equals: rawInput, mode: 'insensitive' } },
              ...(phoneLookup ? phoneLookup.prismaOrClauses : [])
            ]
          },
          take: 10
        });

        // Standart dışı biçimde kaydedilmiş telefon numaraları için (örn: "(0532) 1234567") rakam bazlı yedek arama
        if (pgUsers.length === 0 && phoneLookup && typeof rawPrisma.$queryRaw === 'function') {
          const matchedRows = await rawPrisma.$queryRaw`
            SELECT "id" FROM "users"
            WHERE regexp_replace(COALESCE("phone", ''), '[^0-9]', '', 'g') LIKE ${`%${phoneLookup.last10}`}
            LIMIT 10
          `;
          const ids = Array.isArray(matchedRows) ? matchedRows.map((r) => r?.id).filter(Boolean) : [];
          if (ids.length > 0) {
            pgUsers = await rawPrisma.user.findMany({
              where: { id: { in: ids } },
              take: 10
            });
          }
        }

        pgCustomerChecked = true;

        const matchingUsers = pgUsers.filter((candidate) => verifyPassword(pass, candidate.passHash));
        // Aynı telefona sahip eski/doğrulanmamış bir kayıt varsa aktif & onaylı hesabı önceliklendir
        matchingUsers.sort((a, b) => {
          const scoreA = (a.phoneVerified ? 2 : 0) + (a.isBlocked ? 0 : 1);
          const scoreB = (b.phoneVerified ? 2 : 0) + (b.isBlocked ? 0 : 1);
          return scoreB - scoreA;
        });

        const pgUser = matchingUsers[0] || null;
        if (pgUser) {
          let activePassHash = pgUser.passHash;
          if (!isPasswordHashed(pgUser.passHash)) {
            activePassHash = hashPassword(pass);
            rawPrisma.user
              .update({
                where: { id: pgUser.id },
                data: { passHash: activePassHash }
              })
              .catch(() => {});
          }

          user = {
            id: pgUser.id,
            name: pgUser.name,
            email: pgUser.email,
            phone: pgUser.phone || '',
            address: pgUser.address || '',
            passHash: activePassHash,
            phoneVerified: Boolean(pgUser.phoneVerified),
            phoneVerifiedAt: pgUser.phoneVerifiedAt || null,
            isBlocked: Boolean(pgUser.isBlocked),
            blockReason: pgUser.blockReason || '',
            notifications: Array.isArray(pgUser.notifications) ? pgUser.notifications : []
          };
        }
      }
    } catch (pgErr) {
      // Fallback
    }

    // 2. Yerel DB müşteri sorgusu (yalnızca PostgreSQL erişilemezse)
    if (!user && !pgCustomerChecked) {
      user = orm.executePrepared(
        'User',
        'SELECT',
        'SELECT * FROM "users" WHERE "email" = $1 OR "email" = $2 LIMIT 1',
        [email, identifier],
        () => db.authenticateUser(rawInput, pass) || db.authenticateUser(identifier, pass) || db.authenticateUser(email, pass)
      );
    }

    if (!user) {
      throw new AuthenticationError('E-posta, telefon numarası veya şifre hatalı.');
    }

    if (user.isBlocked) {
      throw new AuthenticationError(
        `Hesabınız yönetici tarafından engellenmiştir. Sebep: ${user.blockReason || 'Kullanım şartları ihlali.'}`
      );
    }

    const isAdmin = user.type === 'admin';

    const isApproved = Boolean(user.phoneVerified ?? user.phone_verified);

    if (!isAdmin && !isApproved) {
      const pendingPassHash = String(user.passHash || user.pass || hashPassword(pass));
      const pendingToken = signPendingRegistration({
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        address: user.address || '',
        passHash: pendingPassHash,
        otpHash: ''
      });

      return jsonSuccess({
        message: 'Hesabınız henüz doğrulanmamış. E-posta adresinize gelen 6 haneli doğrulama kodunu girerek hesabınızı hemen aktif edebilirsiniz.',
        pendingApproval: true,
        requiresEmailVerification: true,
        pendingToken,
        data: {
          user: {
            name: user.name,
            email: user.email,
            phone: user.phone
          }
        }
      });
    }

    const { pass: _, passHash: __, ...userSafe } = user;
    const customerHours = isAdmin ? 24 : 2;
    const token = signJwtToken(
      {
        sub: String(user.id || user.email),
        email: user.email,
        name: user.name,
        type: user.type === 'admin' ? 'admin' : 'customer'
      },
      customerHours
    );

    const response = jsonSuccess({
      message: 'Giriş başarılı!',
      data: {
        user: userSafe,
        token
      }
    });
    response.headers.append('Set-Cookie', buildAuthCookieHeader(token, 'sd_auth_token', 2 * 3600));
    if (isAdmin) {
      response.headers.append('Set-Cookie', buildAuthCookieHeader(token, 'sd_admin_token'));
    }
    return response;
  } catch (error) {
    return handleApiError(error, '/api/auth/login', request);
  }
}

export async function DELETE() {
  const response = jsonSuccess({ message: 'Oturum güvenli şekilde kapatıldı.' });
  response.headers.append('Set-Cookie', buildClearCookieHeader('sd_auth_token'));
  response.headers.append('Set-Cookie', buildClearCookieHeader('sd_admin_token'));
  return response;
}
