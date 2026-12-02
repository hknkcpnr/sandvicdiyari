import { AuthenticationError, ValidationError, logSecurityEvent } from '@/lib/security/errors';
import { formatTurkishPhoneInput, isValidTurkishPhone } from '@/lib/phoneUtils';
import { getMinOrderAmountForAddress, MIN_ORDER_AMOUNT } from '@/lib/openingHours';
import { calculateCouponDiscount } from '@/lib/coupons';
import type { OrderItem, Product } from '@/types/database';

// ============================================================================
// 1. XSS SANITIZATION & SQL INJECTION DETECTION
// ============================================================================

const SQL_INJECTION_PATTERNS: RegExp[] = [
  /(\b(UNION\s+ALL\s+SELECT|UNION\s+SELECT|DROP\s+TABLE|DROP\s+DATABASE|TRUNCATE\s+TABLE|ALTER\s+TABLE|INSERT\s+INTO\s+\w+\s+VALUES|DELETE\s+FROM\s+\w+\s+WHERE\s+1\s*=\s*1)\b)/i,
  /(--\s|\/\*[\s\S]*?\*\/|;\s*(DROP|ALTER|TRUNCATE|EXEC|SHUTDOWN))/i,
  /(\bOR\b\s+['"]?\d+['"]?\s*=\s*['"]?\d+['"]?)/i,
  /(SLEEP\s*\(\s*\d+\s*\)|BENCHMARK\s*\()/i
];

const XSS_PATTERNS: RegExp[] = [
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /javascript\s*:/gi,
  /vbscript\s*:/gi,
  /data\s*:\s*text\/html/gi,
  /on(load|error|click|mouseover|focus|blur|submit|change|keydown|keyup)\s*=/gi,
  /<(iframe|object|embed|applet|meta|link|style|form|base)\b[^>]*>/gi
];

/**
 * Checks input for SQL Injection payloads and logs + blocks if detected
 */
export function assertNoSqlInjection(value: unknown, fieldName = 'input', endpoint = '/api'): void {
  if (typeof value !== 'string' || !value) return;
  for (const regex of SQL_INJECTION_PATTERNS) {
    if (regex.test(value)) {
      logSecurityEvent({
        level: 'CRITICAL',
        category: 'SQL_INJECTION',
        endpoint,
        message: `"${fieldName}" alanında olası SQL Injection girişimi engellendi.`,
        details: { fieldName, sample: value.slice(0, 80) }
      });
      throw new ValidationError(`Güvenlik ihlali: "${fieldName}" alanında geçersiz ifadeler tespit edildi.`);
    }
  }
}

/**
 * Sanitizes string input by stripping dangerous XSS vectors, scripts, and HTML tags
 */
export function sanitizeText(
  input: unknown,
  maxLength = 500,
  fieldName = 'alan',
  endpoint = '/api'
): string {
  if (input === null || typeof input === 'undefined') return '';
  let str = String(input).trim();

  assertNoSqlInjection(str, fieldName, endpoint);

  for (const xssRegex of XSS_PATTERNS) {
    if (xssRegex.test(str)) {
      logSecurityEvent({
        level: 'WARN',
        category: 'XSS',
        endpoint,
        message: `"${fieldName}" alanında XSS script etiketi temizlendi.`,
        details: { fieldName }
      });
      str = str.replace(xssRegex, '');
    }
  }

  // Strip angle brackets to prevent arbitrary HTML injection
  str = str.replace(/[<>]/g, '').trim();

  if (str.length > maxLength) {
    str = str.slice(0, maxLength);
  }
  return str;
}

/**
 * Validates and normalizes an email or staff username
 */
export function sanitizeEmailOrUsername(
  input: unknown,
  allowUsername = false,
  endpoint = '/api/auth'
): string {
  const clean = sanitizeText(input, 191, 'email', endpoint).toLowerCase();
  if (!clean) {
    throw new ValidationError('Kullanıcı adı veya e-posta adresi zorunludur.');
  }
  if (allowUsername && !clean.includes('@')) {
    if (!/^[\p{L}\p{N}._\s-]{2,64}$/u.test(clean)) {
      throw new ValidationError('Geçersiz kullanıcı adı formatı.');
    }
    return clean;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(clean)) {
    throw new ValidationError('Lütfen geçerli bir e-posta adresi giriniz.');
  }
  return clean;
}

/**
 * Validates and cleans a Turkish phone number into "05XX XXX XX XX" format
 */
export function sanitizePhone(input: unknown, required = true): string {
  const raw = sanitizeText(input, 32, 'telefon');
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    if (required) throw new ValidationError('Telefon numarası zorunludur.');
    return '';
  }
  if (!isValidTurkishPhone(raw)) {
    throw new ValidationError('Lütfen geçerli bir telefon numarası giriniz (Örn: 0532 123 45 67).');
  }
  return formatTurkishPhoneInput(raw);
}

// ============================================================================
// 2. SERVER-SIDE ORDER VALIDATION & PRICE TAMPERING PROTECTION
// ============================================================================

export interface ValidatedOrderInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  orderNote: string;
  paymentMethod: string;
  userEmail: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
}

/**
 * Parses currency-formatted option price additions like "(+₺20)", "(+₺5.00)", or "(+25 TL)"
 * while ignoring non-price numbers such as "(+1x Ekstra Sos)" or free-text customer notes.
 */
function extractOptionExtraPrice(selectedOptions?: string[], selectedExtras?: unknown): number {
  let extra = 0;
  let hasEkstralarSegment = false;
  let foundEkstralarCurrency = false;

  if (Array.isArray(selectedOptions)) {
    for (const opt of selectedOptions) {
      const str = String(opt || '').trim();
      if (!str) continue;

      const lower = str.toLocaleLowerCase('tr-TR');
      if (lower.startsWith('not:') || lower.startsWith('çıkarılanlar:')) {
        continue;
      }

      const isEkstralarSeg = lower.startsWith('ekstralar:');
      if (isEkstralarSeg) hasEkstralarSegment = true;

      const regex = /\+\s*(?:₺\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:₺|TL))/gi;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(str)) !== null) {
        const numStr = match[1] || match[2];
        if (numStr) {
          const val = parseFloat(numStr.replace(',', '.'));
          if (!Number.isNaN(val) && val > 0 && val <= 500) {
            extra += val;
            if (isEkstralarSeg) foundEkstralarCurrency = true;
          }
        }
      }
    }
  }

  // Backward-compatible fallback: sum structured selectedExtras prices when details string lacked (+₺X)
  if (hasEkstralarSegment && !foundEkstralarCurrency && Array.isArray(selectedExtras)) {
    for (const ex of selectedExtras) {
      if (ex && typeof ex === 'object') {
        const p = Number((ex as Record<string, unknown>).price);
        if (!Number.isNaN(p) && p > 0 && p <= 500) {
          extra += p;
        }
      }
    }
  }

  return Math.round(extra * 100) / 100;
}

/**
 * Validates incoming order payload AND recalculates prices from the database
 * so malicious clients cannot manipulate `item.price` or `total`.
 */
export function validateAndPriceOrderPayload(
  body: Record<string, unknown>,
  catalogProducts: Product[],
  endpoint = '/api/orders'
): ValidatedOrderInput {
  const isGuest = Boolean(body.isGuest);
  let userEmail = body.userEmail
    ? sanitizeText(body.userEmail, 191, 'E-posta', endpoint).toLowerCase()
    : null;

  if (!userEmail && isGuest) {
    const rawDigits = String(body.customerPhone || body.phone || '').replace(/\D/g, '');
    userEmail = `misafir_${rawDigits.slice(-10) || Date.now()}@sandwichdiyari.com`;
  }

  // STRICT MEMBERSHIP OR GUEST CHECKOUT REQUIREMENT
  if (!userEmail) {
    throw new AuthenticationError(
      'Lütfen önce üye girişi yapın veya misafir olarak devam edin.'
    );
  }

  const customerName = sanitizeText(body.customerName || body.name, 120, 'Ad Soyad', endpoint);
  const customerPhone = sanitizePhone(body.customerPhone || body.phone, true);
  const customerAddress = sanitizeText(
    body.customerAddress || body.address,
    400,
    'Teslimat Adresi',
    endpoint
  );
  const rawNote = sanitizeText(
    body.orderNote || body.notes || '',
    350,
    'Sipariş Notu',
    endpoint
  );
  const confMethod = String(body.confirmationMethod || '').trim().toLowerCase();
  const confTag =
    confMethod === 'phone'
      ? '[MİSAFİR • E-POSTA ONAYLI • 📞 ARANMAK İSTİYOR]'
      : confMethod === 'whatsapp'
        ? '[MİSAFİR • E-POSTA ONAYLI • 💬 WHATSAPP ONAY]'
        : isGuest
          ? '[MİSAFİR • E-POSTA ONAYLI]'
          : '';
  const orderNote = confTag
    ? rawNote
      ? `${confTag} ${rawNote}`.slice(0, 350)
      : confTag
    : rawNote;
  const paymentMethod = sanitizeText(
    body.paymentMethod || 'Kapıda Nakit',
    64,
    'Ödeme Yöntemi',
    endpoint
  );

  if (!customerName || customerName.length < 2) {
    throw new ValidationError('Lütfen geçerli bir Ad Soyad giriniz.');
  }
  if (!customerAddress || customerAddress.length < 5) {
    throw new ValidationError('Lütfen açık teslimat adresinizi eksiksiz giriniz.');
  }

  const rawItems = body.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ValidationError('Sipariş sepeti boş olamaz. En az 1 ürün seçilmelidir.');
  }
  if (rawItems.length > 50) {
    throw new ValidationError('Tek seferde en fazla 50 kalem ürün sipariş edilebilir.');
  }

  let calculatedSubtotal = 0;
  const validatedItems: OrderItem[] = [];
  const cumulativeQtyByProductId = new Map<string, { product: Product; totalQty: number }>();

  for (const rawItem of rawItems) {
    if (!rawItem || typeof rawItem !== 'object') {
      throw new ValidationError('Geçersiz sipariş kalemi formatı.');
    }
    const itemObj = rawItem as Record<string, unknown>;
    const rawQty = Number(itemObj.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 99) {
      throw new ValidationError('Ürün adedi 1 ile 99 arasında tam sayı olmalıdır.');
    }

    const itemName = sanitizeText(itemObj.name, 191, 'Ürün Adı', endpoint);
    const byId =
      typeof itemObj.id !== 'undefined'
        ? catalogProducts.find((p) => String(p.id) === String(itemObj.id))
        : undefined;
    const byName = itemName
      ? catalogProducts.find((p) => p.name.toLowerCase() === itemName.toLowerCase())
      : undefined;
    const dbProduct =
      byId && (!itemName || byId.name.toLowerCase() === itemName.toLowerCase())
        ? byId
        : byName || byId;

    const sanitizedOptions: string[] = Array.isArray(itemObj.selectedOptions) && itemObj.selectedOptions.length > 0
      ? itemObj.selectedOptions
        .slice(0, 20)
        .map(opt => sanitizeText(opt, 120, 'Seçenek', endpoint))
        .filter(Boolean)
      : (typeof itemObj.details === 'string' && itemObj.details.trim())
        ? itemObj.details.split('|').map(s => sanitizeText(s.trim(), 200, 'Detay', endpoint)).filter(Boolean)
        : [];

    if (catalogProducts.length > 0 && !dbProduct) {
      throw new ValidationError(
        `"${itemName || 'Bilinmeyen Ürün'}" menüde bulunamadı. Lütfen sepetinizi güncelleyin.`
      );
    }

    let authoritativeUnitPrice: number;
    if (dbProduct) {
      if (dbProduct.isAvailable === false) {
        throw new ValidationError(`"${dbProduct.name}" şu anda satışa kapalıdır.`);
      }
      const prodKey = String(dbProduct.id);
      const prevEntry = cumulativeQtyByProductId.get(prodKey);
      const nextTotalQty = (prevEntry ? prevEntry.totalQty : 0) + rawQty;
      cumulativeQtyByProductId.set(prodKey, { product: dbProduct, totalQty: nextTotalQty });

      if (
        dbProduct.trackStock !== false &&
        typeof dbProduct.stock === 'number' &&
        dbProduct.stock < nextTotalQty
      ) {
        throw new ValidationError(
          `"${dbProduct.name}" için yeterli stok bulunmuyor (Mevcut: ${Math.max(0, dbProduct.stock)}, İstenen: ${nextTotalQty}).`
        );
      }

      const basePrice = Number(dbProduct.price) || 0;
      const optionExtra = extractOptionExtraPrice(sanitizedOptions, itemObj.selectedExtras);
      const clientSentPrice = Number(itemObj.price) || 0;

      // Require basePrice + parsed paid option extras; prevent tampering option prices down
      const minExpectedPrice = Number((basePrice + optionExtra).toFixed(2));
      const maxExpectedPrice = Number((basePrice + optionExtra + 500).toFixed(2));

      if (clientSentPrice < minExpectedPrice * 0.95) {
        logSecurityEvent({
          level: 'CRITICAL',
          category: 'PRICE_TAMPER',
          endpoint,
          message: `Fiyat manipülasyonu engellendi! Ürün: "${dbProduct.name}" (İstemci: ₺${clientSentPrice}, Gerçek: ₺${minExpectedPrice})`,
          details: {
            productId: dbProduct.id,
            clientSentPrice,
            authoritativePrice: minExpectedPrice
          }
        });
        authoritativeUnitPrice = minExpectedPrice;
      } else if (clientSentPrice >= minExpectedPrice && clientSentPrice <= maxExpectedPrice) {
        authoritativeUnitPrice = Number(clientSentPrice.toFixed(2));
      } else {
        authoritativeUnitPrice = minExpectedPrice;
      }
    } else {
      logSecurityEvent({
        level: 'CRITICAL',
        category: 'PRICE_TAMPER',
        endpoint,
        message: `Katalog dışı ürünle sipariş girişimi engellendi: "${itemName || 'Bilinmeyen Ürün'}" (ID: ${String(itemObj.id ?? '-')})`
      });
      throw new ValidationError(
        `"${itemName || 'Seçilen ürün'}" güncel menü kataloğunda bulunamadı. Lütfen sepetinizi güncelleyip tekrar deneyiniz.`
      );
    }

    calculatedSubtotal += authoritativeUnitPrice * rawQty;

    validatedItems.push({
      id: dbProduct ? dbProduct.id : (itemObj.id as string | number | undefined),
      name: dbProduct ? dbProduct.name : itemName,
      price: authoritativeUnitPrice,
      quantity: rawQty,
      ...(itemObj.details ? { details: sanitizeText(itemObj.details as string, 400, 'Ürün Detayı', endpoint) } : {}),
      ...(itemObj.image ? { image: sanitizeText(itemObj.image as string, 500, 'Görsel', endpoint) } : {}),
      ...(sanitizedOptions.length > 0 ? { selectedOptions: sanitizedOptions } : {})
    });
  }

  // Teslimat ücreti /api/orders içinde sunucu tarafında (araç yolu mesafesine göre) hesaplanıp buraya iletilir.
  const deliveryFee = Math.max(0, Math.min(2000, Number(body.deliveryFee) || 0));
  const subtotal = Number(calculatedSubtotal.toFixed(2));
  const rawCouponCode =
    typeof body.couponCode === 'string'
      ? sanitizeText(body.couponCode, 32, 'Kupon Kodu', endpoint)
      : '';
  const { coupon: appliedCoupon, discountAmount } = calculateCouponDiscount(subtotal, rawCouponCode);
  const total = Number(Math.max(0, subtotal - discountAmount + deliveryFee).toFixed(2));

  const finalOrderNote =
    appliedCoupon && discountAmount > 0
      ? `[KUPON: ${appliedCoupon.code} (-₺${discountAmount.toFixed(2)})]${orderNote ? ` ${orderNote}` : ''}`.slice(0, 350)
      : orderNote;

  const requiredMin =
    getMinOrderAmountForAddress(String(body.neighborhood || ''), customerAddress) || MIN_ORDER_AMOUNT;
  // Minimum sepet tutarı kontrolü teslimat ücreti hariç ürün tutarı üzerinden yapılır
  const productTotal = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
  if (productTotal < requiredMin) {
    throw new ValidationError(
      `Seçilen bölge için minimum sipariş tutarı ₺${requiredMin.toFixed(2)}'dir (Sepetiniz: ₺${productTotal.toFixed(2)}).`
    );
  }

  return {
    customerName,
    customerPhone,
    customerAddress,
    orderNote: finalOrderNote,
    paymentMethod,
    userEmail,
    items: validatedItems,
    subtotal,
    deliveryFee,
    total
  };
}

// ============================================================================
// 3. BINARY IMAGE MAGIC-BYTE VERIFICATION (UPLOAD SECURITY)
// ============================================================================

/**
 * Verifies that an uploaded image buffer has authentic binary magic bytes
 * (JPEG, PNG, GIF, WEBP) to prevent disguised script/HTML/PHP uploads.
 */
export function validateImageMagicBytes(buffer: Buffer, ext: string): boolean {
  if (!buffer || buffer.length < 12) return false;

  // JPEG: FF D8 FF
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  // GIF: 47 49 46 38 ("GIF8")
  const isGif =
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38;
  // WEBP: "RIFF" .... "WEBP"
  const isWebp =
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50;

  if (ext === '.jpg' || ext === '.jpeg') return isJpeg;
  if (ext === '.png') return isPng;
  if (ext === '.gif') return isGif;
  if (ext === '.webp') return isWebp;

  return false;
}

