/**
 * Xprinter 80mm Termal Adisyon & Paket Servis Fiş Yazdırma Modülü
 * 80mm (72-80mm efektif baskı alanı) standart termal POS yazıcıları için tasarlanmıştır.
 */

export const RECEIPT_FONT_OPTIONS = [
  {
    id: 'arial',
    label: 'Arial (Kalın & Net)',
    css: "Arial, Helvetica, 'Liberation Sans', sans-serif",
    desc: 'Termal yazıcıda en koyu ve okunaklı görünüm',
  },
  {
    id: 'tahoma',
    label: 'Tahoma (POS Standart)',
    css: "Tahoma, 'Segoe UI', Geneva, Verdana, sans-serif",
    desc: 'Dar kağıtlarda net harf aralığı',
  },
  {
    id: 'segoe',
    label: 'Segoe UI (Modern)',
    css: "'Segoe UI', Roboto, Arial, sans-serif",
    desc: 'Yumuşak ve modern adisyon stili',
  },
  {
    id: 'verdana',
    label: 'Verdana (Geniş & Büyük)',
    css: "Verdana, Geneva, Tahoma, sans-serif",
    desc: 'Geniş harfli, uzaktan okunması en kolay',
  },
  {
    id: 'courier',
    label: 'Courier New (Klasik Fiş)',
    css: "'Courier New', Courier, 'Lucida Console', monospace",
    desc: 'Geleneksel sabit genişlikli fiş yazı tipi',
  },
];

export const DEFAULT_RECEIPT_FONT_FAMILY = 'arial';
export const DEFAULT_RECEIPT_FONT_SIZE = 15;

export function resolveReceiptFontCss(fontId) {
  const found = RECEIPT_FONT_OPTIONS.find((f) => f.id === fontId);
  return found ? found.css : RECEIPT_FONT_OPTIONS[0].css;
}

export function resolveReceiptBaseFontSize(rawSize, isNarrow = false) {
  const parsed = Number(rawSize);
  const clamped = Number.isFinite(parsed)
    ? Math.max(11, Math.min(24, Math.round(parsed)))
    : DEFAULT_RECEIPT_FONT_SIZE;
  return isNarrow ? Math.max(10, clamped - 2) : clamped;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeReceiptLine(text) {
  return String(text || '')
    .replace(/\((\d+)\s*adet\)/gi, '($1x)')
    .replace(/\+(\d+)\s*adet\b/gi, '+$1x')
    .replace(/\b(\d+)\s*adet\b/gi, '$1x')
    .replace(/\badet\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Sipariş ürün detaylarını fiş ve panel önizlemesi için okunaklı satırlara ayırır.
 * Çoklu menü ürünlerinde ("1. Ürün", "2. Ürün"...) Çıkartılanlar / Soslar / Ekstralar
 * gruplanarak her ürün ayrı satırda (örn: "1. Ürün : [Turşu]") gösterilir.
 */
export function formatReceiptDetailLines(rawDetails) {
  const rawParts = String(rawDetails || '')
    .split(/\s*\|\s*|\n/)
    .map((p) => sanitizeReceiptLine(p))
    .filter(Boolean);

  if (rawParts.length === 0) return [];

  const hasMultiSlot = rawParts.some((p) => /^\[\d+\.\s*(?:Ürün|Urun|Menü)\]/i.test(p));
  if (!hasMultiSlot) {
    return rawParts.map((text) => ({ type: 'line', text }));
  }

  const removedRows = [];
  const sauceRows = [];
  const extraRows = [];
  const otherRows = [];

  rawParts.forEach((part) => {
    const slotMatch = part.match(/^\[(\d+)\.\s*(?:Ürün|Urun|Menü)\]\s*(.+)$/i);
    if (!slotMatch) {
      otherRows.push(part);
      return;
    }
    const slotNum = Number(slotMatch[1]) || 1;
    const slotLabel = `${slotNum}. Ürün`;
    const body = slotMatch[2].trim();
    const lowerBody = body.toLocaleLowerCase('tr-TR');

    if (lowerBody.startsWith('çıkartılanlar:') || lowerBody.startsWith('çıkarılanlar:')) {
      const value = body.slice(body.indexOf(':') + 1).trim();
      if (value) removedRows.push({ slotNum, text: `${slotLabel} : [${value}]` });
    } else if (lowerBody.startsWith('soslar:')) {
      const value = body.slice(body.indexOf(':') + 1).trim();
      if (value) sauceRows.push({ slotNum, text: `${slotLabel} : ${value}` });
    } else if (lowerBody.startsWith('ekstralar:')) {
      const value = body.slice(body.indexOf(':') + 1).trim();
      if (value) extraRows.push({ slotNum, text: `${slotLabel} : ${value}` });
    } else {
      otherRows.push(`${slotLabel} : ${body}`);
    }
  });

  const bySlot = (a, b) => a.slotNum - b.slotNum;
  const lines = [];

  if (removedRows.length > 0) {
    lines.push({ type: 'heading', text: 'Çıkartılanlar:' });
    removedRows.sort(bySlot).forEach((r) => lines.push({ type: 'slot', text: r.text }));
  }
  if (sauceRows.length > 0) {
    lines.push({ type: 'heading', text: 'Soslar:' });
    sauceRows.sort(bySlot).forEach((r) => lines.push({ type: 'slot', text: r.text }));
  }
  if (extraRows.length > 0) {
    lines.push({ type: 'heading', text: 'Ekstralar:' });
    extraRows.sort(bySlot).forEach((r) => lines.push({ type: 'slot', text: r.text }));
  }
  otherRows.forEach((text) => lines.push({ type: 'line', text }));

  return lines;
}

export function generateReceiptHtml(order, settings = {}, isCopy = false) {
  const storeName = escapeHtml(settings?.storeName || 'Sandviç Diyarı');
  const storeAddress = escapeHtml(settings?.storeAddress || 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR');
  const storePhone = escapeHtml(settings?.storePhone || '0232 856 81 21 / 0552 104 55 35');
  const receiptFooter = escapeHtml(settings?.receiptFooter || 'Bizi Tercih Ettiğiniz İçin Teşekkür Ederiz! Afiyet Olsun');
  const showPrices = settings?.showPricesOnReceipt !== false;
  const showPhone = settings?.showPhoneOnReceipt !== false;
  const showNotes = settings?.receiptShowNotes !== false;
  const isNarrow = settings?.receiptPaperWidth === '58mm';
  const paperWidth = isNarrow ? '54mm' : '76mm';
  const fontFamilyCss = resolveReceiptFontCss(settings?.receiptFontFamily || DEFAULT_RECEIPT_FONT_FAMILY);
  const base = resolveReceiptBaseFontSize(settings?.receiptFontSize, isNarrow);
  const fs = {
    body: base,
    title: base + 6,
    sub: Math.max(10, base - 2),
    badge: base + 1,
    info: Math.max(11, base - 1),
    orderNo: base + 3,
    customer: base + 1,
    phone: base,
    address: Math.max(11, base - 1),
    tableHead: Math.max(10, base - 2),
    item: base + 1,
    qty: base + 1,
    extras: Math.max(11, base - 1),
    note: base,
    total: base + 5,
    payment: base,
    footer: Math.max(10, base - 2),
    footerEnd: Math.max(10, base - 3),
  };

  const orderNum = escapeHtml(order?.orderNumber || (order?.id ? String(order.id).slice(-6) : '---'));
  const orderDate = escapeHtml(order?.createdAt
    ? new Date(order.createdAt).toLocaleString('tr-TR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('tr-TR'));

  const customerName = escapeHtml(order?.customerName || order?.userName || order?.fullName || order?.name || 'Misafir Müşteri');
  const customerPhone = escapeHtml(order?.phone || order?.userPhone || order?.phoneNumber || '-');
  const customerAddress = escapeHtml(order?.address || order?.deliveryAddress || 'Adres bilgisi yok');
  const serviceType = escapeHtml(order?.serviceType || order?.orderType || 'Paket Servis (Adrese Teslim)');
  const paymentMethod = escapeHtml(order?.paymentMethod || 'Kapıda Nakit');
  const paymentStatus = escapeHtml(order?.paymentStatus || (order?.isPaid ? 'Ödendi' : 'Kapıda Tahsilat'));
  const courierName = escapeHtml(order?.courierName || '');
  const cleanedRawOrderNote = String(order?.notes || order?.note || order?.orderNote || '')
    .replace(/\[MİSAFİR[^\]]*\]/gi, '')
    .replace(/\[ONAY TERCİHİ:[^\]]*\]/gi, '')
    .replace(/\[MESAFE[^\]]*\]/gi, '')
    .replace(/\[KONUM[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const orderNote = escapeHtml(cleanedRawOrderNote);

  // Items normalize (string / JSON / array)
  let rawItems = [];
  if (Array.isArray(order?.items)) {
    rawItems = order.items;
  } else if (typeof order?.items === 'string') {
    try {
      const parsed = JSON.parse(order.items);
      if (Array.isArray(parsed)) rawItems = parsed;
      else rawItems = [{ name: order.items, quantity: 1, price: order?.total || 0 }];
    } catch {
      rawItems = String(order.items)
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const m = s.match(/^(\d+)x\s+(.+)$/i);
          return m ? { name: m[2].trim(), quantity: Number(m[1]), price: 0 } : { name: s, quantity: 1, price: 0 };
        });
    }
  }

  // Tüm ürünleri tek tek alt alta aç (her ürün ayrı satırda 1x olarak yazılır, adet yazmaz)
  const items = [];
  rawItems.forEach((raw) => {
    let item = raw;
    if (typeof raw === 'string') {
      const m = raw.match(/^(\d+)x\s+(.+)$/i);
      item = m ? { name: m[2].trim(), quantity: Number(m[1]), price: 0 } : { name: raw, quantity: 1, price: 0 };
    }
    const qty = Math.max(1, Math.min(100, Math.floor(Number(item?.quantity || item?.qty || 1))));
    const name = String(item?.name || item?.title || 'Ürün').trim();
    const price = Number(item?.price) || 0;
    const rawDetails =
      item?.details ||
      item?.notes ||
      item?.description ||
      (Array.isArray(item?.selectedOptions) && item.selectedOptions.length > 0
        ? item.selectedOptions.join(' | ')
        : item?.options
        ? Array.isArray(item.options)
          ? item.options.join(' | ')
          : String(item.options)
        : '');
    const detailsStr = String(rawDetails || '').trim();
    const category = String(item?.category || '').toLowerCase();

    for (let i = 0; i < qty; i++) {
      items.push({
        name,
        quantity: 1,
        price,
        details: detailsStr,
        category,
      });
    }
  });

  // Ürün Notlarını aşağıda listelemek için ayrıştır
  const itemNotesList = [];

  items.forEach((it) => {
    const parts = it.details
      ? it.details.split(/\s*\|\s*|\n/).map((p) => p.trim()).filter(Boolean)
      : [];

    parts.forEach((part) => {
      const noteMatch = part.match(/^Not\s*:\s*(.+)$/i);
      if (noteMatch) {
        const cleanNote = noteMatch[1].replace(/^["']|["']$/g, '').trim();
        if (cleanNote) {
          itemNotesList.push({ itemName: it.name, note: cleanNote });
        }
      }
    });
  });

  const subtotal = Number(order?.subtotal) || Number(order?.total) || 0;
  const deliveryFee = Number(order?.deliveryFee) || 0;
  const total = Number(order?.total) || (subtotal + deliveryFee);
  const discount =
    Number(order?.discount) ||
    Math.max(0, Math.round((subtotal + deliveryFee - total) * 100) / 100);

  return `
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <title>Fiş #${orderNum} - ${storeName}</title>
  <style>
    @page {
      size: ${settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm'} auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: ${fontFamilyCss};
      font-size: ${fs.body}px;
      line-height: 1.38;
      font-weight: 700;
    }
    .ticket {
      width: ${paperWidth};
      max-width: ${paperWidth};
      margin: 0 auto;
      padding: 6px 3px 24px 3px;
    }
    .text-center { text-align: center; }
    .text-left { text-align: left; }
    .text-right { text-align: right; }
    .bold { font-weight: 900; }
    .uppercase { text-transform: uppercase; }
    
    .store-title {
      font-size: ${fs.title}px;
      font-weight: 900;
      letter-spacing: 0.5px;
      margin-bottom: 3px;
    }
    .store-sub {
      font-size: ${fs.sub}px;
      font-weight: 700;
      line-height: 1.3;
    }
    .divider {
      border-top: 1px dashed #000;
      margin: 7px 0;
    }
    .double-divider {
      border-top: 2px dashed #000;
      margin: 8px 0;
    }
    .solid-divider {
      border-top: 2px solid #000;
      margin: 8px 0;
    }
    .badge-box {
      border: 2px solid #000;
      padding: 5px 6px;
      margin: 6px 0;
      text-align: center;
      font-size: ${fs.badge}px;
      font-weight: 900;
      background: #000;
      color: #fff;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin: 3px 0;
      font-size: ${fs.info}px;
    }
    .info-label {
      font-weight: 800;
      width: 34%;
      flex-shrink: 0;
    }
    .info-val {
      font-weight: 700;
      width: 66%;
      text-align: right;
      word-break: break-word;
    }
    .note-box {
      border: 2px solid #000;
      background: #f4f4f4;
      padding: 7px 8px;
      margin: 8px 0;
      font-size: ${fs.note}px;
      font-weight: 900;
      line-height: 1.38;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0;
    }
    .items-table th {
      border-bottom: 1px dashed #000;
      font-size: ${fs.tableHead}px;
      font-weight: 900;
      padding: 4px 0;
      text-align: left;
    }
    .items-table td {
      padding: 6px 0 5px 0;
      vertical-align: top;
      font-size: ${fs.item}px;
      font-weight: 800;
      border-bottom: 1px dotted #999;
    }
    .qty-badge {
      display: inline-block;
      border: 1.5px solid #000;
      padding: 0 4px;
      margin-left: 4px;
      font-size: ${fs.extras}px;
      font-weight: 900;
      background: #000;
      color: #fff;
      white-space: nowrap;
    }
    .item-extras {
      font-size: ${fs.extras}px;
      font-weight: 800;
      color: #000;
      padding-left: 4px;
      line-height: 1.35;
      margin-top: 2px;
    }
    .summary-section {
      border: 2px solid #000;
      padding: 7px 8px;
      margin: 8px 0;
      background: #fff;
    }
    .summary-title {
      font-size: ${fs.note}px;
      font-weight: 900;
      text-transform: uppercase;
      border-bottom: 1px dashed #000;
      padding-bottom: 3px;
      margin-bottom: 4px;
    }
    .summary-line {
      font-size: ${fs.note}px;
      font-weight: 800;
      line-height: 1.38;
      margin: 2px 0;
    }
    .total-banner {
      font-size: ${fs.total}px;
      font-weight: 900;
      display: flex;
      justify-content: space-between;
      margin: 5px 0;
    }
    .footer-text {
      font-size: ${fs.footer}px;
      font-weight: 700;
      text-align: center;
      margin-top: 8px;
      line-height: 1.35;
    }
    .cut-spacing {
      height: 45px;
    }
    @media print {
      body { width: ${paperWidth}; }
      .cut-spacing { height: 50px; }
    }
  </style>
</head>
<body>
  <div class="ticket">
    <!-- MAĞAZA BAŞLIĞI -->
    <div class="text-center">
      <div class="store-title uppercase">${storeName}</div>
      <div class="store-sub">${storeAddress}</div>
      <div class="store-sub">Tel: ${storePhone}</div>
      ${isCopy ? '<div style="margin-top:4px; font-size:11px; font-weight:900;">*** (2. KOPYA - KASA/KURYE) ***</div>' : ''}
    </div>

    <div class="double-divider"></div>

    <!-- SİPARİŞ KİMLİĞİ VE SERVİS TİPİ -->
    <div class="badge-box uppercase">
      ${serviceType}
    </div>

    <div class="info-row">
      <span class="info-label">SİPARİŞ NO:</span>
      <span class="info-val bold" style="font-size:${fs.orderNo}px;">#${orderNum}</span>
    </div>
    <div class="info-row">
      <span class="info-label">TARİH/SAAT:</span>
      <span class="info-val">${orderDate}</span>
    </div>
    ${courierName ? `
    <div class="info-row">
      <span class="info-label">KURYE:</span>
      <span class="info-val bold">🛵 ${courierName}</span>
    </div>` : ''}

    <div class="divider"></div>

    <!-- MÜŞTERİ BİLGİLERİ -->
    <div class="info-row">
      <span class="info-label">MÜŞTERİ:</span>
      <span class="info-val bold" style="font-size:${fs.customer}px;">${customerName}</span>
    </div>
    ${showPhone ? `
    <div class="info-row">
      <span class="info-label">TELEFON:</span>
      <span class="info-val bold" style="font-size:${fs.phone}px;">${customerPhone}</span>
    </div>` : ''}
    <div class="info-row" style="margin-top:3px;">
      <span class="info-label">ADRES:</span>
      <span class="info-val" style="text-align:left; padding-left:6px; font-size:${fs.address}px; line-height:1.35;">
        ${customerAddress}
      </span>
    </div>

    <div class="solid-divider"></div>

    <!-- SİPARİŞ KALEMLERİ (TÜM ÜRÜNLER TEK TEK ALT ALTA 1x) -->
    <table class="items-table">
      <thead>
        <tr>
          <th style="width: 14%;"></th>
          <th style="width: ${showPrices ? '58%' : '86%'};">ÜRÜN</th>
          ${showPrices ? '<th style="width: 28%; text-align:right;">TUTAR</th>' : ''}
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => {
          const name = escapeHtml(item.name || 'Ürün');
          const price = Number(item.price) || 0;
          const detailLines = formatReceiptDetailLines(item.details);

          return `
          <tr>
            <td class="bold" style="font-size:${fs.qty}px; white-space:nowrap;">1x</td>
            <td>
              <div class="bold" style="font-size:${fs.item}px; line-height:1.32;">${name}</div>
              ${detailLines
                .map((line) => {
                  const safeText = escapeHtml(line.text);
                  if (line.type === 'heading') {
                    return `<div class="item-extras" style="font-weight:900; margin-top:3px;">${safeText}</div>`;
                  }
                  if (line.type === 'slot') {
                    return `<div class="item-extras" style="padding-left:10px;">${safeText}</div>`;
                  }
                  return `<div class="item-extras">↳ ${safeText}</div>`;
                })
                .join('')}
            </td>
            ${showPrices ? `<td class="text-right bold" style="font-size:${fs.item}px; white-space:nowrap;">₺${price.toFixed(2)}</td>` : ''}
          </tr>`;
        }).join('')}
      </tbody>
    </table>

    <!-- AŞAĞIDA: ÜRÜN & MÜŞTERİ NOTLARI -->
    ${showNotes && (orderNote || itemNotesList.length > 0) ? `
    <div class="note-box">
      <div style="font-size:${fs.note}px; text-decoration:underline; margin-bottom:4px;">⚠️ NOTLAR &amp; ÖZEL İSTEKLER:</div>
      ${itemNotesList.map((n) => `
        <div style="margin-bottom:3px;">1x <strong>${escapeHtml(n.itemName)}:</strong> "${escapeHtml(n.note)}"</div>
      `).join('')}
      ${orderNote ? `
        <div style="margin-top:${itemNotesList.length > 0 ? '4px; padding-top:4px; border-top:1px dashed #000;' : '0'}">
          <strong>MÜŞTERİ NOTU:</strong> "${orderNote}"
        </div>
      ` : ''}
    </div>` : ''}

    <div class="solid-divider"></div>

    <!-- FİNANSAL DETAYLAR -->
    ${showPrices ? `
    <div class="info-row">
      <span>Ara Toplam:</span>
      <span class="bold">₺${subtotal.toFixed(2)}</span>
    </div>
    ${discount > 0 ? `
    <div class="info-row">
      <span>İndirim / Kupon:</span>
      <span class="bold">-₺${discount.toFixed(2)}</span>
    </div>` : ''}
    ${deliveryFee > 0 ? `
    <div class="info-row">
      <span>Getirme Ücreti:</span>
      <span class="bold">₺${deliveryFee.toFixed(2)}</span>
    </div>` : ''}
    
    <div class="divider"></div>
    <div class="total-banner">
      <span>GENEL TOPLAM:</span>
      <span>₺${total.toFixed(2)}</span>
    </div>
    <div class="divider"></div>
    ` : ''}

    <!-- ÖDEME BİLGİSİ -->
    <div class="info-row" style="font-size:${fs.payment}px;">
      <span class="info-label" style="width:36%;">ÖDEME TÜRÜ:</span>
      <span class="info-val bold uppercase">${paymentMethod}</span>
    </div>
    <div class="info-row" style="font-size:${fs.payment}px;">
      <span class="info-label" style="width:36%;">DURUM:</span>
      <span class="info-val bold" style="color:#000;">[ ${paymentStatus.toUpperCase()} ]</span>
    </div>

    <div class="double-divider"></div>

    <!-- ALT BİLGİ VE AFİYET OLSUN MESAJI -->
    <div class="footer-text">
      ${receiptFooter}
    </div>
    <div class="text-center" style="margin-top:6px; font-size:${fs.footerEnd}px; font-weight:800; letter-spacing:1px;">
      *** AFİYET OLSUN ***
    </div>

    <!-- YAZICI OTOMATİK KESİM BOŞLUĞU -->
    <div class="cut-spacing"></div>
  </div>
</body>
</html>
  `.trim();
}

/**
 * Termal Yazıcıya Fiş Gönderici
 * Sayfayı yenilemeden, gizli iframe üzerinden doğrudan yazdırır.
 * Chrome kiosk modunda (--kiosk-printing) onay kutusu çıkmadan anında Xprinter'a basar.
 */
export function printThermalReceipt(order, settings = {}) {
  if (typeof window === 'undefined') return false;

  try {
    const copies = Math.max(1, Math.min(3, Number(settings?.receiptCopies) || 1));
    
    for (let c = 0; c < copies; c++) {
      const isCopy = c > 0;
      const htmlContent = generateReceiptHtml(order, settings, isCopy);

      const iframeId = `thermal_printer_frame_${c}`;
      let iframe = document.getElementById(iframeId);
      if (iframe) {
        iframe.remove();
      }

      iframe = document.createElement('iframe');
      iframe.id = iframeId;
      iframe.name = iframeId;
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.border = 'none';
      iframe.style.opacity = '0.01';
      iframe.style.pointerEvents = 'none';
      iframe.style.zIndex = '-9999';
      document.body.appendChild(iframe);

      const frameDoc = iframe.contentWindow || iframe.contentDocument;
      const targetDoc = frameDoc.document || frameDoc;

      targetDoc.open();
      targetDoc.write(htmlContent);
      targetDoc.close();

      setTimeout(() => {
        try {
          const win = iframe.contentWindow;
          if (win) {
            win.focus();
            win.print();
          }
        } catch (printErr) {
          console.warn('Iframe print tetiklenemedi, fallback açılıyor:', printErr);
          const win = window.open('', '_blank', 'width=380,height=600');
          if (win) {
            win.document.open();
            win.document.write(htmlContent);
            win.document.close();
            win.focus();
            setTimeout(() => {
              win.print();
              win.close();
            }, 300);
          }
        }
      }, 250 + c * 350);
    }

    return true;
  } catch (error) {
    console.error('printThermalReceipt hatası:', error);
    return false;
  }
}

/**
 * Ayarlar ekranında Xprinter 80mm'yi test ve önizleme etmek için örnek fiş verisi
 */
export function getSampleThermalOrder() {
  return {
    id: 'TEST-001',
    orderNumber: 'TEST-001',
    createdAt: new Date().toISOString(),
    customerName: 'Test Müşteri (Ahmet Bey)',
    phone: '0555 123 45 67',
    address: 'Torbalı Mah. 5000 Sok. No:10 Daire:4 Torbalı/İZMİR',
    serviceType: 'Paket Servis (Adrese Teslim)',
    courierName: 'Kurye Mehmet',
    notes: 'Zili çalmayın lütfen bebek uyuyor, kapıya asın.',
    items: [
      {
        name: '1 Kişilik Maxi Karışık Menü',
        quantity: 3,
        price: 450,
        details: 'İçecek: Kutu Kola 330ml | Soslar: Sarımsaklı Mayonez (1x), Ketçap (1x) | Ekstralar: Bol Kaşar | Not: "Acısız olsun"',
      },
      {
        name: 'Patates Kızartması (Özel Baharatlı)',
        quantity: 2,
        price: 65,
        details: 'Soslar: Ketçap (1x), Mayonez (1x)',
      },
      {
        name: 'Ayran 300ml',
        quantity: 2,
        price: 35,
        category: 'drink',
        details: 'Soğuk',
      },
    ],
    subtotal: 1550,
    discount: 0,
    deliveryFee: 0,
    total: 1550,
    paymentMethod: 'Kapıda Kredi Kartı (POS)',
    paymentStatus: 'Kapıda Tahsilat',
  };
}

/**
 * Ayarlar ekranında Xprinter 80mm'yi test etmek için örnek fiş
 */
export function printTestThermalReceipt(settings = {}) {
  const sampleOrder = {
    ...getSampleThermalOrder(),
    id: 'TEST-' + Math.floor(1000 + Math.random() * 9000),
  };

  return printThermalReceipt(sampleOrder, settings);
}
