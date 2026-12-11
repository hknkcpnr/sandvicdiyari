import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { rawPrisma } from '@/lib/prisma';
import { logSecurityEvent, getClientIp } from '@/lib/security/errors';
import { getOptionalAuthFromRequest } from '@/lib/security/auth';

const logsDir = path.resolve(process.cwd(), 'data');
const logsPath = path.resolve(logsDir, 'activity_logs.json');
const dbPath = path.resolve(logsDir, 'db.json');

function readLogs() {
  try {
    if (fs.existsSync(logsPath)) {
      const raw = fs.readFileSync(logsPath, 'utf8');
      const data = JSON.parse(raw);
      if (Array.isArray(data)) return data;
      if (Array.isArray(data.activityLogs)) return data.activityLogs;
    }
  } catch {}

  try {
    if (fs.existsSync(dbPath)) {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const data = JSON.parse(raw);
      if (Array.isArray(data.activityLogs) && data.activityLogs.length > 0) {
        return data.activityLogs;
      }
    }
  } catch {}

  return [];
}

function writeLogs(logs) {
  const cleanLogs = Array.isArray(logs) ? logs.slice(0, 500) : [];
  try {
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    fs.writeFileSync(logsPath, JSON.stringify(cleanLogs, null, 2), 'utf8');
  } catch {}

  try {
    if (fs.existsSync(dbPath)) {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const dbData = JSON.parse(raw);
      dbData.activityLogs = cleanLogs;
      fs.writeFileSync(dbPath, JSON.stringify(dbData, null, 2), 'utf8');
    }
  } catch {}
}

/**
 * Kullanıcı İşlem Logu Kaydetme Fonksiyonu
 * @param {Object} params
 * @param {Object} [params.user] - İşlemi yapan kullanıcı { id, name, email, role, roleName }
 * @param {string} params.action - İşlem kodu (Örn: 'ORDER_DELETE', 'ORDER_STATUS_UPDATE', 'PRODUCT_UPDATE', vb.)
 * @param {string} params.category - 'ORDER' | 'MENU' | 'USER' | 'FINANCE' | 'SYSTEM'
 * @param {string} params.level - 'INFO' | 'WARN' | 'CRITICAL'
 * @param {string} params.message - Net ve anlaşılır Türkçe açıklama
 * @param {Object} [params.details] - Ek veri nesnesi
 * @param {Request} [params.req] - İstek nesnesi (IP, auth cookie/token ve endpoint tespiti için)
 */
export async function logUserActivity({
  user = null,
  action = 'SYSTEM_ACTION',
  category = 'SYSTEM',
  level = 'INFO',
  message = '',
  details = null,
  req = null,
}) {
  const logId = `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const timestamp = new Date().toISOString();
  const ip = req ? getClientIp(req) : '127.0.0.1';
  let endpoint = '/panel';
  try {
    if (req?.url) {
      endpoint = new URL(req.url, 'http://localhost').pathname;
    }
  } catch {}

  let auth = null;
  try {
    if (req) {
      auth = getOptionalAuthFromRequest(req);
    }
  } catch {}

  const userName =
    user?.name ||
    user?.userName ||
    auth?.name ||
    user?.email ||
    auth?.email ||
    (auth?.type === 'admin' ? 'Yönetici' : 'Sistem / Otomatik');

  const userRole =
    user?.role ||
    user?.roleName ||
    auth?.role ||
    (auth?.email === 'admin' ? 'Süper Yönetici' : auth?.type === 'admin' ? 'Yönetici' : 'Personel');

  const userEmail = user?.email || auth?.email || '';
  const userId = user?.id || auth?.sub || '';

  const logEntry = {
    id: logId,
    timestamp,
    action,
    category: String(category).toUpperCase(),
    level: String(level).toUpperCase(),
    message,
    user: {
      id: userId,
      name: userName,
      role: userRole,
      email: userEmail,
    },
    ip,
    endpoint,
    details: details || null,
  };

  // 1. PostgreSQL (Supabase) Prisma SecurityAuditLog tablosuna güvenle kaydet
  try {
    if (rawPrisma?.securityAuditLog?.create) {
      await rawPrisma.securityAuditLog.create({
        data: {
          id: logId,
          timestamp: new Date(),
          level: logEntry.level,
          category: logEntry.category,
          endpoint,
          ip,
          message: `[${userName} - ${userRole}] ${message}`,
          details: {
            action,
            user: logEntry.user,
            details: details || null,
          },
        },
      });
    }
  } catch (pgErr) {
    console.warn('Prisma securityAuditLog create warning:', pgErr?.message);
  }

  // 2. Yerel data/activity_logs.json'a kaydet (hızlı yerel yedek)
  try {
    const existingLogs = readLogs();
    existingLogs.unshift(logEntry);
    writeLogs(existingLogs);
  } catch (err) {}

  // 3. Ring buffer error memory log
  try {
    logSecurityEvent({
      level: logEntry.level === 'CRITICAL' ? 'ERROR' : logEntry.level === 'WARN' ? 'WARN' : 'INFO',
      category: logEntry.category,
      endpoint,
      ip,
      message: `[${userName} - ${userRole}] ${message}`,
      details: logEntry.details,
    });
  } catch {}

  return logEntry;
}

function mapPgLogRow(row) {
  const detailsObj = typeof row.details === 'object' && row.details !== null ? row.details : {};
  const userObj = detailsObj.user || {
    name: 'Yetkili',
    role: 'Yönetici',
    email: '',
  };

  let cleanMessage = row.message || '';
  const bracketMatch = cleanMessage.match(/^\[(.*?)\]\s*(.*)$/);
  if (bracketMatch) {
    cleanMessage = bracketMatch[2];
  }

  return {
    id: row.id,
    timestamp: row.timestamp instanceof Date ? row.timestamp.toISOString() : String(row.timestamp),
    action: detailsObj.action || 'SYSTEM_ACTION',
    category: (row.category || 'SYSTEM').toUpperCase(),
    level: (row.level || 'INFO').toUpperCase(),
    message: cleanMessage,
    user: userObj,
    ip: row.ip || '127.0.0.1',
    endpoint: row.endpoint || '/panel',
    details: detailsObj.details || detailsObj,
  };
}

/**
 * Sayfalanmış işlem logları + kategori istatistikleri (PostgreSQL öncelikli, yerel JSON yedekli)
 */
export async function getPaginatedActivityLogs({
  page = 1,
  pageSize = 20,
  category = 'ALL',
  search = '',
} = {}) {
  const safePageSize = Math.min(100, Math.max(5, parseInt(pageSize, 10) || 20));
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const cat = String(category || 'ALL').toUpperCase();
  const q = String(search || '').trim();

  // 1. Önce PostgreSQL üzerinden gerçek sunucu tarafı sayfalama (skip / take / count / groupBy)
  try {
    if (rawPrisma?.securityAuditLog?.findMany && rawPrisma?.securityAuditLog?.count) {
      const where = {};
      if (cat && cat !== 'ALL') {
        where.category = cat;
      }
      if (q) {
        where.OR = [
          { message: { contains: q, mode: 'insensitive' } },
          { endpoint: { contains: q, mode: 'insensitive' } },
          { ip: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { level: { contains: q, mode: 'insensitive' } },
        ];
      }

      const [totalItems, grouped] = await Promise.all([
        rawPrisma.securityAuditLog.count({ where }),
        rawPrisma.securityAuditLog.groupBy({
          by: ['category'],
          _count: { _all: true },
        }),
      ]);

      const stats = { total: 0, orders: 0, menu: 0, users: 0, finance: 0, system: 0 };
      for (const item of grouped || []) {
        const c = String(item.category || '').toUpperCase();
        const cnt = Number(item._count?._all || 0);
        stats.total += cnt;
        if (c === 'ORDER') stats.orders += cnt;
        else if (c === 'MENU') stats.menu += cnt;
        else if (c === 'USER') stats.users += cnt;
        else if (c === 'FINANCE') stats.finance += cnt;
        else if (c === 'SYSTEM') stats.system += cnt;
      }

      const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
      const clampedPage = Math.min(safePage, totalPages);

      const pgLogs = totalItems > 0
        ? await rawPrisma.securityAuditLog.findMany({
            where,
            orderBy: { timestamp: 'desc' },
            skip: (clampedPage - 1) * safePageSize,
            take: safePageSize,
          })
        : [];

      return {
        logs: pgLogs.map(mapPgLogRow),
        stats,
        pagination: {
          page: clampedPage,
          pageSize: safePageSize,
          totalItems,
          totalPages,
        },
      };
    }
  } catch (pgErr) {
    console.warn('Prisma securityAuditLog paginated fetch notice:', pgErr?.message);
  }

  // 2. Yerel JSON yedeği (PostgreSQL erişilemiyorsa)
  const allLocal = readLogs();
  const stats = {
    total: allLocal.length,
    orders: allLocal.filter((l) => l.category === 'ORDER').length,
    menu: allLocal.filter((l) => l.category === 'MENU').length,
    users: allLocal.filter((l) => l.category === 'USER').length,
    finance: allLocal.filter((l) => l.category === 'FINANCE').length,
    system: allLocal.filter((l) => l.category === 'SYSTEM').length,
  };

  let filtered = allLocal;
  if (cat && cat !== 'ALL') {
    filtered = filtered.filter((l) => String(l.category || '').toUpperCase() === cat);
  }
  if (q) {
    const qLower = q.toLowerCase();
    filtered = filtered.filter(
      (l) =>
        (l.message || '').toLowerCase().includes(qLower) ||
        (l.user?.name || '').toLowerCase().includes(qLower) ||
        (l.user?.role || '').toLowerCase().includes(qLower) ||
        (l.user?.email || '').toLowerCase().includes(qLower) ||
        (l.action || '').toLowerCase().includes(qLower) ||
        (l.endpoint || '').toLowerCase().includes(qLower) ||
        (l.ip || '').toLowerCase().includes(qLower)
    );
  }

  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const clampedPage = Math.min(safePage, totalPages);
  const start = (clampedPage - 1) * safePageSize;

  return {
    logs: filtered.slice(start, start + safePageSize),
    stats,
    pagination: {
      page: clampedPage,
      pageSize: safePageSize,
      totalItems,
      totalPages,
    },
  };
}

/**
 * Logları getirme fonksiyonu (Supabase PostgreSQL öncelikli, yerel disk yedekli)
 */
export async function getUserActivityLogs({ limit = 100, category = 'ALL', search = '' } = {}) {
  const result = await getPaginatedActivityLogs({
    page: 1,
    pageSize: Math.min(500, Math.max(1, Number(limit) || 100)),
    category,
    search,
  });
  return result.logs;
}

/**
 * Logları temizleme (Hem PostgreSQL hem yerel dosya)
 */
export async function clearAllActivityLogs() {
  try {
    if (rawPrisma?.securityAuditLog?.deleteMany) {
      await rawPrisma.securityAuditLog.deleteMany({});
    }
  } catch (err) {
    console.warn('Prisma clear logs warning:', err?.message);
  }
  writeLogs([]);
  return true;
}
