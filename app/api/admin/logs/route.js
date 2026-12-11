import { NextResponse } from 'next/server';
import { getPaginatedActivityLogs, clearAllActivityLogs } from '@/lib/activityLogger';
import { handleApiError } from '@/lib/security/errors';
import { checkRateLimit, requireAnyAdminPermission, requireSuperAdmin } from '@/lib/security/auth';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    requireAnyAdminPermission(request, ['settings', 'overview', 'users'], '/api/admin/logs');
    checkRateLimit(request, {
      keyPrefix: 'GET:/api/admin/logs',
      maxRequests: 60,
      windowMs: 60 * 1000
    });
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '1', 10) || 1;
    const rawPageSize = searchParams.get('pageSize') || searchParams.get('limit') || '20';
    const pageSize = Math.min(100, Math.max(5, parseInt(rawPageSize, 10) || 20));
    const category = searchParams.get('category') || 'ALL';
    const search = searchParams.get('search') || '';

    const { logs, stats, pagination } = await getPaginatedActivityLogs({
      page,
      pageSize,
      category,
      search,
    });

    return NextResponse.json({
      success: true,
      data: {
        logs,
        stats,
        pagination,
      },
    });
  } catch (error) {
    return handleApiError(error, '/api/admin/logs', request);
  }
}

export async function DELETE(request) {
  try {
    requireSuperAdmin(request, '/api/admin/logs');
    checkRateLimit(request, {
      keyPrefix: 'DELETE:/api/admin/logs',
      maxRequests: 5,
      windowMs: 5 * 60 * 1000
    });
    await clearAllActivityLogs();
    return NextResponse.json({
      success: true,
      message: 'İşlem geçmişi logları başarıyla temizlendi.',
    });
  } catch (error) {
    return handleApiError(error, '/api/admin/logs', request);
  }
}
