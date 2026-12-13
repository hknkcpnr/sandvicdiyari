/**
 * Sandwich Diyarı - Telefon Numarası Formatlama ve Doğrulama Yardımcıları
 * Desteklenen girişler: "0532 123 45 67", "5321234567", "+90 532 123 45 67", "905321234567"
 * Standart Çıktı: "05XX XXX XX XX"
 */

export function normalizeTurkishPhoneDigits(input: string = ''): string {
  let digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';

  // 00900532... -> 0532...
  if (digits.startsWith('00900') && digits.length >= 15) {
    digits = '0' + digits.slice(5);
  }
  // 0090532... -> 0532...
  else if (digits.startsWith('0090') && digits.length >= 14) {
    digits = '0' + digits.slice(4);
  }
  // 900532... -> 0532...
  else if (digits.startsWith('900') && digits.length === 13) {
    digits = '0' + digits.slice(3);
  }
  // 90532... -> 0532...
  else if (digits.startsWith('90') && digits.length === 12) {
    digits = '0' + digits.slice(2);
  }
  // 532... (başında 0 olmadan yazıldıysa otomatik 0 ekle)
  else if (!digits.startsWith('0') && digits.length <= 10) {
    digits = '0' + digits;
  }

  return digits.slice(0, 11);
}

export interface TurkishPhoneLookupVariants {
  digits11: string;
  last10: string;
  formatted: string;
  spacedLast10: string;
  dashedLast10: string;
  prismaOrClauses: Array<{ phone: { equals: string } } | { phone: { contains: string } }>;
}

/**
 * Giriş ekranında farklı biçimlerde yazılan telefon numaralarını
 * ("0532 123 45 67", "05321234567", "5321234567", "+90 532 123 45 67", "(0532) 123-45-67")
 * PostgreSQL'de boşluklu/boşluksuz kayıtlarla eşleştirmek için arama varyantları üretir.
 */
export function buildTurkishPhoneLookupVariants(input: string = ''): TurkishPhoneLookupVariants | null {
  const rawTrimmed = String(input || '').trim();
  const rawDigits = rawTrimmed.replace(/\D/g, '');
  if (rawDigits.length < 10) return null;

  const normalized = normalizeTurkishPhoneDigits(rawDigits);
  const last10 =
    normalized.length === 11 && normalized.startsWith('0')
      ? normalized.slice(1)
      : rawDigits.slice(-10);
  if (last10.length !== 10) return null;

  const digits11 = `0${last10}`;
  const formatted = formatTurkishPhoneInput(digits11); // "0532 123 45 67"
  const spacedLast10 = formatted.startsWith('0') ? formatted.slice(1) : formatted; // "532 123 45 67"
  const dashedLast10 = `${last10.slice(0, 3)}-${last10.slice(3, 6)}-${last10.slice(6, 8)}-${last10.slice(8, 10)}`;

  const prismaOrClauses: Array<{ phone: { equals: string } } | { phone: { contains: string } }> = [
    { phone: { equals: formatted } },
    { phone: { equals: digits11 } },
    { phone: { contains: spacedLast10 } },
    { phone: { contains: last10 } },
    { phone: { contains: dashedLast10 } }
  ];

  if (rawTrimmed && rawTrimmed !== formatted && rawTrimmed !== digits11) {
    prismaOrClauses.push({ phone: { equals: rawTrimmed } });
  }

  return {
    digits11,
    last10,
    formatted,
    spacedLast10,
    dashedLast10,
    prismaOrClauses
  };
}

/**
 * Kullanıcı yazarken canlı olarak "05XX XXX XX XX" formatına dönüştürür
 */
export function formatTurkishPhoneInput(input: string = ''): string {
  const raw = String(input || '');
  const rawDigits = raw.replace(/\D/g, '');
  if (!rawDigits) return '';

  // Eğer kullanıcı sadece "0" yazdıysa "0" bırak (silme işlemini engellememek için)
  if (rawDigits === '0') return '0';

  const d = normalizeTurkishPhoneDigits(rawDigits);

  if (d.length <= 4) return d;
  if (d.length <= 7) return `${d.slice(0, 4)} ${d.slice(4)}`;
  if (d.length <= 9) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9, 11)}`;
}

/**
 * Telefon numarasının geçerli bir 10/11 haneli Türkiye numarası olup olmadığını kontrol eder
 */
export function isValidTurkishPhone(input: string = ''): boolean {
  const d = normalizeTurkishPhoneDigits(input);
  return d.length === 11 && d.startsWith('0');
}

/**
 * WhatsApp API ve wa.me bağlantıları için "905XXXXXXXXX" (12 hane) formatına çevirir
 */
export function toWhatsAppPhone(input: string = ''): string {
  const d = normalizeTurkishPhoneDigits(input);
  if (d.length === 11 && d.startsWith('0')) {
    return '9' + d; // 905XXXXXXXXX
  }
  const rawDigits = String(input || '').replace(/\D/g, '');
  if (rawDigits.startsWith('90') && rawDigits.length === 12) {
    return rawDigits;
  }
  if (rawDigits.length === 10) {
    return '90' + rawDigits;
  }
  return rawDigits;
}

/**
 * Admin Panelinden müşteriye 1-tıkla WhatsApp Sipariş Onay Mesajı Linki Üretir
 */
export function buildWhatsAppOrderConfirmUrl(order: any): string {
  if (!order || !order.phone) return '';
  const waPhone = toWhatsAppPhone(order.phone);
  if (!waPhone) return '';

  const orderNum = order.orderNumber || order.id || '';
  const customerName = order.customerName || 'Değerli Müşterimiz';

  // Ürün listesini biçimlendir
  let parsedItems: any = order.items;
  if (typeof parsedItems === 'string') {
    const trimmed = parsedItems.trim();
    if (trimmed.startsWith('[')) {
      try {
        parsedItems = JSON.parse(trimmed);
      } catch (e) {}
    }
  }

  let itemsText = '';
  if (Array.isArray(parsedItems)) {
    itemsText = parsedItems
      .map((i: any) => {
        if (typeof i === 'string') return `• ${i}`;
        const name = i.name || i.title || 'Ürün';
        const qty = i.quantity || i.qty || 1;
        const details = i.details ? ` (${i.details})` : '';
        const price = i.price ? ` - ₺${(Number(i.price) * qty).toFixed(2)}` : '';
        return `• ${qty}x ${name}${price}${details}`;
      })
      .join('\n');
  } else if (parsedItems) {
    itemsText = `• ${String(parsedItems)}`;
  }

  const total = Number(order.total || order.subtotal || 0).toFixed(2);
  const paymentMethod = order.paymentMethod || 'Kapıda Nakit';
  const address = order.address || '';
  const notes = order.notes ? `\n📝 *Not:* ${order.notes}` : '';

  const message = `🥪 *SANDVİÇ DİYARI - SİPARİŞ ONAYI*

Merhaba Sayın *${customerName}*,

*#${orderNum}* numaralı siparişiniz sistemimize ulaştı:

📋 *Sipariş Detayı:*
${itemsText}

💰 *Toplam Tutar:* ₺${total}
💳 *Ödeme Yöntemi:* ${paymentMethod}
📍 *Teslimat Adresi:* ${address}${notes}

---------------------------------------
✅ *Siparişinizi onaylıyor musunuz?*
Siparişinizin mutfağa iletilip hemen hazırlanması için lütfen bu mesaja *"EVET"* veya *"ONAYLIYORUM"* şeklinde yanıt veriniz.`;

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}


