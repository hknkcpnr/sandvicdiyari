import { NextResponse } from 'next/server';
import { rawPrisma } from '@/lib/prisma';
import { checkRateLimit, getOptionalAuthFromRequest, requireAnyAdminPermission } from '@/lib/security/auth';
import { handleApiError, ValidationError } from '@/lib/security/errors';
import { sanitizeText } from '@/lib/security/validation';
import { getOrderPauseState } from '@/lib/orderPause';
import { DEFAULT_DELIVERY_SETTINGS, normalizeDeliverySettings } from '@/lib/deliveryPricing';
import { DEFAULT_SEO_SETTINGS, SEO_SETTING_KEYS, normalizeSeoSettings } from '@/lib/seoSettings';
import { clearDeliveryCaches } from '@/lib/deliveryDistance';
import {
  getCachedAdminSettings,
  setCachedAdminSettings,
  invalidateAdminSettingsCache
} from '@/lib/productCache';

export const dynamic = 'force-dynamic';

const SETTING_KEY = 'admin_system_settings';

const DEFAULT_SETTINGS = {
  courierModuleEnabled: false,
  fontSize: 'medium',
  density: 'comfortable',
  storeName: 'Sandviç Diyarı',
  storeAddress: 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR',
  storePhone: '0232 856 81 21 / 0552 104 55 35',
  whatsappApprovalPhone: '0552 104 55 35',
  legalBusinessTitle: 'Sandviç Diyarı',
  legalTaxOffice: 'Torbalı Vergi Dairesi',
  legalTaxNumber: '',
  legalMersisNumber: '',
  legalEmail: 'aykuttkanal@gmail.com',
  receiptFooter: 'Bizi Tercih Ettiğiniz İçin Teşekkür Ederiz! Afiyet Olsun - sandwichdiyari.com',
  showPricesOnReceipt: true,
  showPhoneOnReceipt: true,
  autoPrintOnApproval: true,
  receiptPaperWidth: '80mm',
  receiptCopies: 1,
  receiptShowNotes: true,
  receiptFontFamily: 'arial',
  receiptFontSize: 15,
  ordersPaused: false,
  ordersPausedUntil: null,
  ordersPausedReason: '',
  ...DEFAULT_DELIVERY_SETTINGS,
  ...DEFAULT_SEO_SETTINGS
};

let memorySettings = null;

async function getAdminSettings(forceFresh = false) {
  if (!forceFresh) {
    const cached = getCachedAdminSettings();
    if (cached) return cached;
  }

  try {
    if (rawPrisma && rawPrisma.systemSetting) {
      const rec = await rawPrisma.systemSetting.findUnique({
        where: { key: SETTING_KEY }
      });
      if (rec && rec.value && typeof rec.value === 'object') {
        const merged = { ...DEFAULT_SETTINGS, ...rec.value };
        memorySettings = merged;
        setCachedAdminSettings(merged);
        return merged;
      }
    }
  } catch (err) {
    console.warn('Prisma admin settings read warning:', err.message);
  }
  const fallback = memorySettings || DEFAULT_SETTINGS;
  setCachedAdminSettings(fallback);
  return fallback;
}

const PUBLIC_SETTING_KEYS = new Set([
  'courierModuleEnabled',
  'storeName',
  'storeAddress',
  'storePhone',
  'whatsappApprovalPhone',
  'legalBusinessTitle',
  'legalTaxOffice',
  'legalTaxNumber',
  'legalMersisNumber',
  'legalEmail',
  'ordersPaused',
  'ordersPausedUntil',
  'ordersPausedReason',
  ...Object.keys(DEFAULT_DELIVERY_SETTINGS)
]);

function withComputedState(settings, isAdmin = false) {
  const computedPause = getOrderPauseState(settings);
  if (isAdmin) {
    return { ...settings, orderPause: computedPause };
  }
  const publicSafe = {};
  for (const key of PUBLIC_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) {
      publicSafe[key] = settings[key];
    }
  }
  return { ...publicSafe, orderPause: computedPause };
}

export async function GET(request) {
  try {
    const auth = getOptionalAuthFromRequest(request);
    const isAdmin = Boolean(auth && auth.type === 'admin');
    const settings = await getAdminSettings();
    return NextResponse.json({ success: true, data: withComputedState(settings, isAdmin) });
  } catch (e) {
    return NextResponse.json(
      { success: false, data: withComputedState(DEFAULT_SETTINGS, false) },
      { status: 500 }
    );
  }
}

const ALLOWED_SETTING_KEYS = new Set([
  'courierModuleEnabled',
  'fontSize',
  'density',
  'soundEnabled',
  'soundType',
  'soundVolume',
  'customSounds',
  'autoRefreshInterval',
  'storeName',
  'storeAddress',
  'storePhone',
  'whatsappApprovalPhone',
  'legalBusinessTitle',
  'legalTaxOffice',
  'legalTaxNumber',
  'legalMersisNumber',
  'legalEmail',
  'receiptFooter',
  'showPricesOnReceipt',
  'showPhoneOnReceipt',
  'autoPrintOnApproval',
  'receiptPaperWidth',
  'receiptCopies',
  'receiptShowNotes',
  'receiptFontFamily',
  'receiptFontSize',
  'ordersPaused',
  'ordersPausedUntil',
  'ordersPausedReason',
  'themeColor',
  'customThemeHex',
  ...Object.keys(DEFAULT_DELIVERY_SETTINGS),
  ...SEO_SETTING_KEYS
]);

const ORDER_PAUSE_ONLY_KEYS = new Set([
  'ordersPaused',
  'ordersPausedUntil',
  'ordersPausedReason'
]);

// Ayarları yalnızca yetkili yönetim panelleri değiştirebilir.
export async function POST(request) {
  try {
    checkRateLimit(request, {
      keyPrefix: 'POST:/api/admin/settings',
      maxRequests: 30,
      windowMs: 60 * 1000
    });

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new ValidationError('Geçersiz ayar verisi.');
    }

    // Hesaplanan ve izin verilmeyen alanlar saklanmasın (Mass Assignment koruması)
    const { orderPause: _ignoredComputed, ...rawIncoming } = body;
    const incoming = {};
    for (const [key, value] of Object.entries(rawIncoming)) {
      if (ALLOWED_SETTING_KEYS.has(key)) {
        incoming[key] = value;
      }
    }

    const incomingKeys = Object.keys(incoming);
    const isPauseOnlyUpdate =
      incomingKeys.length > 0 && incomingKeys.every((k) => ORDER_PAUSE_ONLY_KEYS.has(k));

    requireAnyAdminPermission(
      request,
      isPauseOnlyUpdate ? ['settings', 'orders'] : ['settings'],
      '/api/admin/settings'
    );

    const current = await getAdminSettings(true);
    const updated = {
      ...current,
      ...incoming,
      courierModuleEnabled:
        typeof incoming.courierModuleEnabled === 'boolean'
          ? incoming.courierModuleEnabled
          : current.courierModuleEnabled === true
    };

    // Sipariş alımı durdurma alanlarını doğrula
    if (typeof incoming.ordersPaused !== 'undefined') {
      updated.ordersPaused = incoming.ordersPaused === true;
      if (!updated.ordersPaused) {
        updated.ordersPausedUntil = null;
        updated.ordersPausedReason = '';
      }
    }
    if (typeof incoming.ordersPausedUntil !== 'undefined' && updated.ordersPaused) {
      const ms = incoming.ordersPausedUntil ? new Date(incoming.ordersPausedUntil).getTime() : NaN;
      updated.ordersPausedUntil = Number.isFinite(ms) ? new Date(ms).toISOString() : null;
    }
    if (typeof incoming.ordersPausedReason !== 'undefined' && updated.ordersPaused) {
      updated.ordersPausedReason = incoming.ordersPausedReason
        ? sanitizeText(incoming.ordersPausedReason, 160, 'ordersPausedReason', '/api/admin/settings')
        : '';
    }

    // WhatsApp onay telefonunu doğrula / temizle
    if (typeof incoming.whatsappApprovalPhone !== 'undefined') {
      const cleanedWa = String(incoming.whatsappApprovalPhone || '')
        .replace(/[^\d\s+()-]/g, '')
        .trim()
        .slice(0, 24);
      const digitCount = cleanedWa.replace(/\D/g, '').length;
      if (cleanedWa && digitCount < 10) {
        throw new ValidationError('WhatsApp onay telefonu en az 10 haneli geçerli bir telefon numarası olmalıdır.');
      }
      updated.whatsappApprovalPhone = cleanedWa || DEFAULT_SETTINGS.whatsappApprovalPhone;
    }

    // Yasal işletme künyesi alanlarını doğrula / temizle (6563 ETK)
    if (typeof incoming.legalBusinessTitle !== 'undefined') {
      updated.legalBusinessTitle = incoming.legalBusinessTitle
        ? sanitizeText(incoming.legalBusinessTitle, 140, 'legalBusinessTitle', '/api/admin/settings')
        : DEFAULT_SETTINGS.legalBusinessTitle;
    }
    if (typeof incoming.legalTaxOffice !== 'undefined') {
      updated.legalTaxOffice = incoming.legalTaxOffice
        ? sanitizeText(incoming.legalTaxOffice, 80, 'legalTaxOffice', '/api/admin/settings')
        : '';
    }
    if (typeof incoming.legalTaxNumber !== 'undefined') {
      updated.legalTaxNumber = String(incoming.legalTaxNumber || '')
        .replace(/[^\d\s-]/g, '')
        .trim()
        .slice(0, 20);
    }
    if (typeof incoming.legalMersisNumber !== 'undefined') {
      updated.legalMersisNumber = String(incoming.legalMersisNumber || '')
        .replace(/[^\d\s-]/g, '')
        .trim()
        .slice(0, 24);
    }
    if (typeof incoming.legalEmail !== 'undefined') {
      const cleanLegalEmail = String(incoming.legalEmail || '').trim().slice(0, 120);
      if (cleanLegalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanLegalEmail)) {
        throw new ValidationError('Yasal künye e-posta adresi geçersiz.');
      }
      updated.legalEmail = cleanLegalEmail || DEFAULT_SETTINGS.legalEmail;
    }

    // Fiş yazı tipi ve boyutunu doğrula
    const allowedReceiptFonts = ['arial', 'tahoma', 'segoe', 'verdana', 'courier'];
    if (typeof updated.receiptFontFamily !== 'string' || !allowedReceiptFonts.includes(updated.receiptFontFamily)) {
      updated.receiptFontFamily = 'arial';
    }
    const parsedReceiptSize = Number(updated.receiptFontSize);
    updated.receiptFontSize = Number.isFinite(parsedReceiptSize)
      ? Math.max(11, Math.min(24, Math.round(parsedReceiptSize)))
      : 15;

    // Teslimat ve SEO ayarlarını doğrula / sınırla
    Object.assign(updated, normalizeDeliverySettings(updated));
    Object.assign(updated, normalizeSeoSettings(updated));
    if (
      updated.storeLat !== current.storeLat ||
      updated.storeLng !== current.storeLng ||
      JSON.stringify(updated.customRegions || []) !== JSON.stringify(current.customRegions || []) ||
      JSON.stringify(updated.removedRegions || []) !== JSON.stringify(current.removedRegions || [])
    ) {
      clearDeliveryCaches();
    }

    memorySettings = updated;
    invalidateAdminSettingsCache();
    setCachedAdminSettings(updated);

    try {
      if (rawPrisma && rawPrisma.systemSetting) {
        await rawPrisma.systemSetting.upsert({
          where: { key: SETTING_KEY },
          update: { value: updated },
          create: { key: SETTING_KEY, value: updated }
        });
      }
    } catch (err) {
      console.warn('Prisma admin settings write warning:', err.message);
    }

    return NextResponse.json({
      success: true,
      message: 'Sistem ayarları kaydedildi.',
      data: withComputedState(updated, true)
    });
  } catch (error) {
    return handleApiError(error, '/api/admin/settings', request);
  }
}
