import { orm, getRecentSqlQueries } from '@/lib/orm/postgresEngine';
import { rawPrisma } from '@/lib/prisma';
import {
  getSecurityAuditLogs,
  handleApiError,
  jsonSuccess
} from '@/lib/security/errors';
import {
  checkRateLimit,
  getOptionalAuthFromRequest,
  isSuperAdminPayload,
  requireAnyAdminPermission
} from '@/lib/security/auth';

export async function GET(request: Request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'GET:/api/health/db',
      maxRequests: 30,
      windowMs: 60 * 1000
    });
    // Keep Supabase PostgreSQL active (prevents 7-day inactivity pause via Vercel Cron)
    let supabasePingOk = false;
    try {
      await rawPrisma.$queryRaw`SELECT 1`;
      supabasePingOk = true;
    } catch {
      supabasePingOk = false;
    }

    // Yetki kontrolü: Yalnızca yetkili yönetici detaylı SQL sorgularını ve güvenlik denetim kayıtlarını görebilir.
    // Kimliksiz dış izleyiciler/cron pingler yalnızca temel durum yanıtı alır (Information Disclosure engeli).
    const auth = getOptionalAuthFromRequest(request);
    const isAdmin =
      Boolean(auth && auth.type === 'admin') &&
      (isSuperAdminPayload(auth) ||
        (Array.isArray(auth?.permissions) &&
          (auth.permissions.includes('api') || auth.permissions.includes('settings'))));

    if (!isAdmin) {
      return jsonSuccess({
        message: 'Veritabanı sağlık kontrolü başarılı.',
        data: {
          connected: true,
          supabasePingOk,
          status: 'healthy',
          timestamp: new Date().toISOString()
        }
      });
    }

    const report = await orm.runFullDiagnostics();
    const recentQueries = getRecentSqlQueries(20);
    const auditLogs = getSecurityAuditLogs(30);

    return jsonSuccess({
      message: 'PostgreSQL 16 ORM, TypeScript ve Güvenlik Katmanı durum raporu oluşturuldu.',
      data: {
        ...report,
        supabasePingOk,
        recentQueries,
        auditLogs
      }
    });
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'statusCode' in error && (error as { statusCode?: number }).statusCode === 429) {
      return handleApiError(error, '/api/health/db', request);
    }
    console.error('Database health check GET error:', error);
    return jsonSuccess({
      message: 'Veritabanı sağlık kontrolü şu an yanıt veremiyor.',
      data: {
        connected: false,
        status: 'degraded',
        checkedAt: new Date().toISOString()
      }
    });
  }
}

export async function POST(request: Request) {
  try {
    // Sızma testi ve derin teşhis çalıştırma işlemi katı admin doğrulaması gerektirir
    requireAnyAdminPermission(request, ['api', 'settings'], '/api/health/db');

    const report = await orm.runFullDiagnostics();
    const recentQueries = getRecentSqlQueries(20);
    const auditLogs = getSecurityAuditLogs(30);

    return jsonSuccess({
      message: '6 aşamalı PostgreSQL 16 ORM ve Güvenlik Sızma Testi başarıyla çalıştırıldı.',
      data: {
        ...report,
        recentQueries,
        auditLogs
      }
    });
  } catch (error) {
    return handleApiError(error, '/api/health/db', request);
  }
}
