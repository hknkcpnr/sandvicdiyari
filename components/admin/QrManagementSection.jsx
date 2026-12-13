'use client';

import { useState, useMemo } from 'react';
import {
  encodeQrMatrix,
  generateQrSvg,
  normalizeQrTargetUrl,
  formatDisplayDomainUrl
} from '@/lib/qrCodeGenerator';

const DEFAULT_PUBLIC_DOMAIN = 'https://sandvicdiyarı.com.tr';

const PRESET_QR_ITEMS = [
  {
    id: 'menu',
    badge: 'MASA & BROŞÜR QR',
    title: 'Dijital Menü & Ürünler',
    subtitle: 'Kameranızla okutun, sıcak sandviç ve menülerimizi hemen inceleyin!',
    path: '/menu',
    accentHex: '#ea580c',
    darkHex: '#1c1917',
    bgSoftHex: '#fff7ed',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
    icon: 'fa-solid fa-utensils',
    fileSlug: 'sandvic-diyari-dijital-menu-qr'
  },
  {
    id: 'register',
    badge: 'HIZLI ÜYELİK QR',
    title: 'Hemen Kayıt Ol & Üye Ol',
    subtitle: 'QR kodu okutarak saniyeler içinde üye olun, hızlı sipariş ayrıcalığını yaşayın!',
    path: '/kayit',
    accentHex: '#059669',
    darkHex: '#064e3b',
    bgSoftHex: '#ecfdf5',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: 'fa-solid fa-user-plus',
    fileSlug: 'sandvic-diyari-kayit-ol-qr'
  },
  {
    id: 'menuler',
    badge: 'MENÜ PAKETLERİ QR',
    title: 'Avantajlı Menüler',
    subtitle: 'Doğrudan doyurucu menü paketlerimize ulaşmak ve sipariş vermek için okutun!',
    path: '/menuler',
    accentHex: '#e11d48',
    darkHex: '#1c1917',
    bgSoftHex: '#fff1f2',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: 'fa-solid fa-burger',
    fileSlug: 'sandvic-diyari-avantajli-menuler-qr'
  },
  {
    id: 'kampanyalar',
    badge: 'FIRSAT & İNDİRİM QR',
    title: 'Güncel Kampanyalar',
    subtitle: 'Size özel kampanya ve sıcak fırsat menülerimizi kaçırmayın!',
    path: '/kampanyalar',
    accentHex: '#4f46e5',
    darkHex: '#1e1b4b',
    bgSoftHex: '#eef2ff',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: 'fa-solid fa-tags',
    fileSlug: 'sandvic-diyari-kampanyalar-qr'
  }
];

const CUSTOM_ROUTE_OPTIONS = [
  { label: 'Tüm Dijital Menü (/menu)', path: '/menu' },
  { label: 'Kayıt Ol Penceresi (/kayit)', path: '/kayit' },
  { label: 'Sadece Menüler Sekmesi (/menuler)', path: '/menuler' },
  { label: 'Sadece Sandviçler (/menu?kategori=sandwich)', path: '/menu?kategori=sandwich' },
  { label: 'Atıştırmalıklar (/menu?kategori=snack)', path: '/menu?kategori=snack' },
  { label: 'İçecekler (/menu?kategori=drink)', path: '/menu?kategori=drink' },
  { label: 'Giriş Yap Penceresi (/giris)', path: '/giris' },
  { label: 'Kampanyalar Sayfası (/kampanyalar)', path: '/kampanyalar' },
  { label: 'Ana Sayfa (/)', path: '/' }
];

const COLOR_THEMES = [
  { id: 'brand', label: 'Turuncu', accentHex: '#ea580c', darkHex: '#1c1917', bgSoftHex: '#fff7ed' },
  { id: 'emerald', label: 'Zümrüt', accentHex: '#059669', darkHex: '#064e3b', bgSoftHex: '#ecfdf5' },
  { id: 'rose', label: 'Kırmızı', accentHex: '#e11d48', darkHex: '#1c1917', bgSoftHex: '#fff1f2' },
  { id: 'indigo', label: 'İndigo', accentHex: '#4f46e5', darkHex: '#1e1b4b', bgSoftHex: '#eef2ff' },
  { id: 'classic', label: 'Klasik Siyah', accentHex: '#1c1917', darkHex: '#0c0a09', bgSoftHex: '#fafaf9' }
];

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawQrMatrixOnCanvas(ctx, matrix, boxX, boxY, boxSize, darkHex, marginModules = 3) {
  const count = matrix.length;
  const totalModules = count + marginModules * 2;
  const cell = boxSize / totalModules;

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 28);
  ctx.fill();

  ctx.fillStyle = darkHex || '#1c1917';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!matrix[r][c]) continue;
      const px = boxX + (c + marginModules) * cell;
      const py = boxY + (r + marginModules) * cell;
      drawRoundedRect(ctx, px, py, cell + 0.35, cell + 0.35, cell * 0.2);
      ctx.fill();
    }
  }
}

export default function QrManagementSection({ storeName = 'Sandviç Diyarı', showToast }) {
  const [baseDomain, setBaseDomain] = useState(DEFAULT_PUBLIC_DOMAIN);
  const [copiedId, setCopiedId] = useState('');

  // Özel QR Oluşturucu Durumları
  const [customPath, setCustomPath] = useState('/menu');
  const [customBadge, setCustomBadge] = useState('SANDVİÇ DİYARI QR');
  const [customTitle, setCustomTitle] = useState('Menümüzü İnceleyin');
  const [customSubtitle, setCustomSubtitle] = useState(
    'Telefonunuzun kamerasını QR koda tutarak menümüze ve hızlı siparişe ulaşın.'
  );
  const [customThemeId, setCustomThemeId] = useState('brand');

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') {
      showToast(msg, type);
    }
  };

  const cleanBase = useMemo(() => {
    const raw = String(baseDomain || DEFAULT_PUBLIC_DOMAIN).trim().replace(/\/+$/, '');
    if (!raw) return DEFAULT_PUBLIC_DOMAIN;
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }, [baseDomain]);

  const buildFullUrls = (pathPart) => {
    const cleanPath = String(pathPart || '/').startsWith('/')
      ? String(pathPart || '/')
      : `/${pathPart}`;
    const humanFull = `${cleanBase}${cleanPath === '/' ? '' : cleanPath}`;
    const encodedTarget = normalizeQrTargetUrl(humanFull);
    const displayLabel = formatDisplayDomainUrl(humanFull);
    return { humanFull, encodedTarget, displayLabel };
  };

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  // 1. Sade 1200x1200 PNG QR İndir
  const handleDownloadPlainPng = (item) => {
    try {
      const { encodedTarget } = buildFullUrls(item.path);
      const matrix = encodeQrMatrix(encodedTarget);
      const size = 1200;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      drawQrMatrixOnCanvas(ctx, matrix, 0, 0, size, item.darkHex || '#1c1917', 4);

      canvas.toBlob((blob) => {
        if (blob) {
          triggerBlobDownload(blob, `${item.fileSlug || 'sandvic-diyari-qr'}.png`);
          notify(`"${item.title}" sade PNG QR kodu indirildi.`);
        }
      }, 'image/png');
    } catch (err) {
      notify('QR PNG oluşturulamadı: ' + err.message, 'error');
    }
  };

  // 2. Hazır Tasarımlı Masa / Broşür Kartı PNG İndir (1200x1620px)
  const handleDownloadPosterPng = (item) => {
    try {
      const { encodedTarget, displayLabel } = buildFullUrls(item.path);
      const matrix = encodeQrMatrix(encodedTarget);
      const W = 1200;
      const H = 1620;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');

      // Arka plan
      ctx.fillStyle = item.bgSoftHex || '#fff7ed';
      ctx.fillRect(0, 0, W, H);

      // Dış dekoratif çerçeve
      ctx.strokeStyle = item.accentHex || '#ea580c';
      ctx.lineWidth = 16;
      drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 56);
      ctx.stroke();

      // Üst marka rozeti
      const brandLabel = String(item.badge || storeName || 'SANDVİÇ DİYARI').toUpperCase();
      ctx.font = '800 28px system-ui, -apple-system, Segoe UI, sans-serif';
      const pillW = Math.min(W - 200, Math.max(360, ctx.measureText(brandLabel).width + 96));
      const pillX = (W - pillW) / 2;
      ctx.fillStyle = item.accentHex || '#ea580c';
      drawRoundedRect(ctx, pillX, 110, pillW, 64, 32);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandLabel, W / 2, 143);

      // İşletme adı
      ctx.fillStyle = '#57534e';
      ctx.font = '700 30px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(storeName || 'Sandviç Diyarı', W / 2, 224);

      // Ana Başlık
      ctx.fillStyle = '#1c1917';
      ctx.font = '900 56px system-ui, -apple-system, Segoe UI, sans-serif';
      const titleLines = wrapCanvasText(ctx, item.title, W - 180).slice(0, 2);
      let cursorY = 295;
      for (const line of titleLines) {
        ctx.fillText(line, W / 2, cursorY);
        cursorY += 66;
      }

      // QR Kutusu Gölge + Çerçeve
      const qrBoxSize = 760;
      const qrBoxX = (W - qrBoxSize) / 2;
      const qrBoxY = 390;

      ctx.save();
      ctx.shadowColor = 'rgba(28, 25, 23, 0.12)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, qrBoxX - 20, qrBoxY - 20, qrBoxSize + 40, qrBoxSize + 40, 44);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = item.accentHex || '#ea580c';
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, qrBoxX - 20, qrBoxY - 20, qrBoxSize + 40, qrBoxSize + 40, 44);
      ctx.stroke();

      drawQrMatrixOnCanvas(ctx, matrix, qrBoxX, qrBoxY, qrBoxSize, item.darkHex || '#1c1917', 3);

      // Alt Açıklama
      ctx.fillStyle = '#44403c';
      ctx.font = '600 32px system-ui, -apple-system, Segoe UI, sans-serif';
      const subLines = wrapCanvasText(ctx, item.subtitle, W - 200).slice(0, 3);
      let subY = 1235;
      for (const line of subLines) {
        ctx.fillText(line, W / 2, subY);
        subY += 44;
      }

      // En Alt URL Barı
      const urlBarW = Math.min(W - 160, 880);
      const urlBarX = (W - urlBarW) / 2;
      const urlBarY = 1415;
      ctx.fillStyle = '#1c1917';
      drawRoundedRect(ctx, urlBarX, urlBarY, urlBarW, 82, 24);
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 32px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText(displayLabel, W / 2, urlBarY + 42);

      canvas.toBlob((blob) => {
        if (blob) {
          triggerBlobDownload(blob, `${item.fileSlug || 'sandvic-diyari-qr'}-baski-karti.png`);
          notify(`"${item.title}" hazır baskı kartı indirildi!`);
        }
      }, 'image/png');
    } catch (err) {
      notify('Baskı kartı oluşturulamadı: ' + err.message, 'error');
    }
  };

  // 3. Vektörel SVG İndir
  const handleDownloadSvg = (item) => {
    try {
      const { encodedTarget } = buildFullUrls(item.path);
      const svg = generateQrSvg(encodedTarget, {
        size: 1024,
        margin: 3,
        darkColor: item.darkHex || '#1c1917',
        lightColor: '#ffffff',
        rounded: true
      });
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      triggerBlobDownload(blob, `${item.fileSlug || 'sandvic-diyari-qr'}.svg`);
      notify(`"${item.title}" vektörel SVG dosyası indirildi.`);
    } catch (err) {
      notify('SVG oluşturulamadı: ' + err.message, 'error');
    }
  };

  // 4. Doğrudan Yazdır (Masa Kartı Şablonu)
  const handlePrintPoster = (item) => {
    try {
      const { encodedTarget, displayLabel } = buildFullUrls(item.path);
      const svg = generateQrSvg(encodedTarget, {
        size: 420,
        margin: 3,
        darkColor: item.darkHex || '#1c1917',
        lightColor: '#ffffff',
        rounded: true
      });

      const win = window.open('', '_blank', 'width=680,height=860');
      if (!win) {
        notify('Açılır pencere engellendi. Lütfen tarayıcıdan izin verin.', 'error');
        return;
      }

      const escapeHtml = (str) =>
        String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      win.document.write(`<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(item.title)} - QR Baskı</title>
<style>
  @page { size: A5 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    background: #f5f5f4;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
  }
  .card {
    width: 100%;
    max-width: 460px;
    background: ${item.bgSoftHex || '#fff7ed'};
    border: 5px solid ${item.accentHex || '#ea580c'};
    border-radius: 28px;
    padding: 28px 24px;
    text-align: center;
  }
  .badge {
    display: inline-block;
    background: ${item.accentHex || '#ea580c'};
    color: #fff;
    font-weight: 800;
    font-size: 12px;
    letter-spacing: 0.08em;
    padding: 6px 16px;
    border-radius: 999px;
    text-transform: uppercase;
  }
  .brand {
    margin-top: 10px;
    font-size: 13px;
    font-weight: 700;
    color: #57534e;
  }
  h1 {
    margin: 8px 0 18px;
    font-size: 24px;
    font-weight: 900;
    color: #1c1917;
    line-height: 1.2;
  }
  .qr-wrap {
    background: #fff;
    border: 3px solid ${item.accentHex || '#ea580c'};
    border-radius: 22px;
    padding: 12px;
    display: inline-block;
    box-shadow: 0 10px 25px rgba(0,0,0,0.08);
  }
  .qr-wrap svg {
    width: 250px;
    height: 250px;
    display: block;
  }
  .sub {
    margin: 18px auto 16px;
    font-size: 13.5px;
    font-weight: 600;
    color: #44403c;
    line-height: 1.45;
    max-width: 360px;
  }
  .url {
    display: inline-block;
    background: #1c1917;
    color: #fbbf24;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-weight: 800;
    font-size: 13px;
    padding: 8px 18px;
    border-radius: 12px;
  }
  @media print {
    body { background: #fff; padding: 0; min-height: auto; }
    .card { box-shadow: none; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <div class="card">
    <span class="badge">${escapeHtml(item.badge || 'SANDVİÇ DİYARI')}</span>
    <div class="brand">${escapeHtml(storeName || 'Sandviç Diyarı')}</div>
    <h1>${escapeHtml(item.title)}</h1>
    <div class="qr-wrap">${svg}</div>
    <p class="sub">${escapeHtml(item.subtitle)}</p>
    <div class="url">${escapeHtml(displayLabel)}</div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 200);
    };
  </script>
</body>
</html>`);
      win.document.close();
    } catch (err) {
      notify('Yazdırma penceresi açılamadı: ' + err.message, 'error');
    }
  };

  const handleCopyUrl = async (item) => {
    const { humanFull } = buildFullUrls(item.path);
    try {
      await navigator.clipboard.writeText(humanFull);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(''), 2000);
      notify('Bağlantı panoya kopyalandı!');
    } catch {
      notify(humanFull, 'info');
    }
  };

  const customTheme = COLOR_THEMES.find((t) => t.id === customThemeId) || COLOR_THEMES[0];
  const customQrItem = {
    id: 'custom',
    badge: customBadge || 'SANDVİÇ DİYARI',
    title: customTitle || 'Menümüzü İnceleyin',
    subtitle: customSubtitle || '',
    path: customPath || '/menu',
    accentHex: customTheme.accentHex,
    darkHex: customTheme.darkHex,
    bgSoftHex: customTheme.bgSoftHex,
    fileSlug: 'sandvic-diyari-ozel-qr'
  };

  return (
    <div className="space-y-4">
      {/* ÜST ALAN ADI & BİLGİ KARTI */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-200 px-2.5 py-0.5 rounded-full">
              <i className="fa-solid fa-qrcode"></i>
              <span>QR Kod &amp; Masa Kartı Stüdyosu</span>
            </div>
            <h2 className="text-sm sm:text-base font-black text-stone-900">
              Menü, Kayıt Ol ve Kampanya QR Kodları
            </h2>
            <p className="text-xs text-stone-500 leading-relaxed">
              Tüm QR kodlar iPhone ve Android kameralarıyla %100 uyumlu üretilir, süresi asla dolmaz. İster <strong>hazır tasarımlı masa/broşür kartı</strong>, ister <strong>sade PNG/SVG</strong> olarak indirebilirsiniz.
            </p>
          </div>

          {/* Hedef Site Alan Adı */}
          <div className="w-full md:w-80 shrink-0 space-y-1">
            <label className="text-[11px] font-bold text-stone-700 flex items-center justify-between">
              <span>QR Hedef Site Adresi</span>
              {baseDomain !== DEFAULT_PUBLIC_DOMAIN && (
                <button
                  type="button"
                  onClick={() => setBaseDomain(DEFAULT_PUBLIC_DOMAIN)}
                  className="text-[10px] text-brand-600 hover:underline font-bold cursor-pointer"
                >
                  Varsayılana Dön
                </button>
              )}
            </label>
            <div className="relative">
              <i className="fa-solid fa-globe text-stone-400 text-xs absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input
                type="text"
                value={baseDomain}
                onChange={(e) => setBaseDomain(e.target.value)}
                placeholder="https://sandvicdiyarı.com.tr"
                className="w-full bg-stone-50 border border-stone-200 focus:border-brand-500 focus:bg-white rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-stone-800 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* HAZIR RESMİ QR KARTLARI (MENÜ, KAYIT OL, MENÜLER, KAMPANYALAR) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PRESET_QR_ITEMS.map((item) => {
          const { humanFull, encodedTarget, displayLabel } = buildFullUrls(item.path);
          const svgMarkup = generateQrSvg(encodedTarget, {
            size: 220,
            margin: 3,
            darkColor: item.darkHex,
            lightColor: '#ffffff',
            rounded: true
          });

          return (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-stone-200/90 shadow-sm hover:shadow-md transition-shadow p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                {/* Sol: Canlı QR Önizleme */}
                <div
                  className="p-2.5 rounded-2xl border-2 shrink-0 shadow-xs bg-white"
                  style={{ borderColor: item.accentHex }}
                >
                  <div
                    className="w-36 h-36 sm:w-40 sm:h-40 [&>svg]:w-full [&>svg]:h-full block"
                    dangerouslySetInnerHTML={{ __html: svgMarkup }}
                  />
                </div>

                {/* Sağ: Açıklama ve Hedef Link */}
                <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${item.badgeClass}`}
                  >
                    <i className={item.icon}></i>
                    <span>{item.badge}</span>
                  </span>

                  <h3 className="text-base font-black text-stone-900 leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-xs text-stone-500 leading-relaxed">
                    {item.subtitle}
                  </p>

                  <div className="pt-1 flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 bg-stone-100 border border-stone-200 text-stone-800 font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg max-w-full truncate">
                      <i className="fa-solid fa-link text-stone-400 text-[10px]"></i>
                      <span className="truncate">{displayLabel}</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => handleCopyUrl(item)}
                      className="h-7 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      title="Bağlantıyı Kopyala"
                    >
                      <i className={`fa-solid ${copiedId === item.id ? 'fa-check text-emerald-600' : 'fa-copy'}`}></i>
                      <span>{copiedId === item.id ? 'Kopyalandı' : 'Kopyala'}</span>
                    </button>

                    <a
                      href={humanFull}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                      title="Yeni Sekmede Test Et"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square text-[10px]"></i>
                      <span>Test Et</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* İndirme & Yazdırma Aksiyonları */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => handleDownloadPosterPng(item)}
                  style={{ backgroundColor: item.accentHex }}
                  className="col-span-2 sm:col-span-1 hover:opacity-90 text-white text-xs font-bold py-2 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer transition-opacity active:scale-95"
                  title="Başlıklı ve çerçeveli hazır masa/broşür kartı indir"
                >
                  <i className="fa-solid fa-id-card"></i>
                  <span>Baskı Kartı</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPlainPng(item)}
                  className="bg-stone-900 hover:bg-black text-white text-xs font-bold py-2 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                  title="1200x1200 yüksek çözünürlüklü sade PNG indir"
                >
                  <i className="fa-solid fa-download"></i>
                  <span>PNG İndir</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadSvg(item)}
                  className="bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 text-xs font-bold py-2 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                  title="Matbaa ve tabela baskısı için vektörel SVG indir"
                >
                  <i className="fa-solid fa-bezier-curve text-stone-500"></i>
                  <span>Vektör SVG</span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintPoster(item)}
                  className="bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white border border-sky-200 hover:border-sky-600 text-xs font-bold py-2 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-95"
                  title="Yazıcıdan masa kartı olarak hemen yazdır"
                >
                  <i className="fa-solid fa-print"></i>
                  <span>Yazdır</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ÖZEL QR KOD & MASA KARTI TASARLAYICI */}
      <div className="bg-white rounded-2xl border border-stone-200/90 shadow-sm p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div>
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
                <i className="fa-solid fa-wand-magic-sparkles text-brand-600"></i>
                <span>Özel QR Kod &amp; Masa Kartı Tasarla</span>
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Belirli bir kategoriye (örn. sadece Sandviçler veya İçecekler) ya da kendi başlığınızla özel baskı kartı hazırlayın.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Hedef Sayfa / Kategori</label>
                <select
                  value={CUSTOM_ROUTE_OPTIONS.some((o) => o.path === customPath) ? customPath : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') setCustomPath(e.target.value);
                  }}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-800 focus:outline-none focus:border-brand-500"
                >
                  {CUSTOM_ROUTE_OPTIONS.map((opt) => (
                    <option key={opt.path} value={opt.path}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">Özel Yol Gir...</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Sayfa Yolu (URL Uzantısı)</label>
                <input
                  type="text"
                  value={customPath}
                  onChange={(e) => setCustomPath(e.target.value)}
                  placeholder="/menu"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-stone-800 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Üst Rozet Yazısı</label>
                <input
                  type="text"
                  maxLength={32}
                  value={customBadge}
                  onChange={(e) => setCustomBadge(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-800 focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-stone-700 block">Kart Başlığı</label>
                <input
                  type="text"
                  maxLength={48}
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-800 focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-stone-700 block">Alt Açıklama Metni</label>
              <input
                type="text"
                maxLength={120}
                value={customSubtitle}
                onChange={(e) => setCustomSubtitle(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs text-stone-800 focus:outline-none focus:border-brand-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-stone-700 block">Kart &amp; QR Renk Teması</label>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCustomThemeId(t.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      customThemeId === t.id
                        ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                      style={{ backgroundColor: t.accentHex }}
                    />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sağ: Canlı Masa Kartı Önizlemesi */}
          <div className="lg:col-span-5 flex flex-col items-center">
            {(() => {
              const { encodedTarget, displayLabel } = buildFullUrls(customQrItem.path);
              const previewSvg = generateQrSvg(encodedTarget, {
                size: 200,
                margin: 3,
                darkColor: customQrItem.darkHex,
                lightColor: '#ffffff',
                rounded: true
              });

              return (
                <div
                  className="w-full max-w-[300px] rounded-3xl p-5 text-center border-4 shadow-md space-y-2.5"
                  style={{
                    backgroundColor: customQrItem.bgSoftHex,
                    borderColor: customQrItem.accentHex
                  }}
                >
                  <span
                    className="inline-block text-white text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full"
                    style={{ backgroundColor: customQrItem.accentHex }}
                  >
                    {customQrItem.badge}
                  </span>
                  <div className="text-[11px] font-bold text-stone-500">{storeName}</div>
                  <h4 className="text-base font-black text-stone-900 leading-tight">
                    {customQrItem.title}
                  </h4>

                  <div
                    className="bg-white p-2.5 rounded-2xl border-2 inline-block shadow-sm"
                    style={{ borderColor: customQrItem.accentHex }}
                  >
                    <div
                      className="w-36 h-36 [&>svg]:w-full [&>svg]:h-full block"
                      dangerouslySetInnerHTML={{ __html: previewSvg }}
                    />
                  </div>

                  {customQrItem.subtitle && (
                    <p className="text-[11px] font-semibold text-stone-600 leading-snug px-1">
                      {customQrItem.subtitle}
                    </p>
                  )}

                  <div className="bg-stone-900 text-amber-400 font-mono text-[10.5px] font-extrabold px-3 py-1.5 rounded-xl truncate">
                    {displayLabel}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadPosterPng(customQrItem)}
                      style={{ backgroundColor: customQrItem.accentHex }}
                      className="text-white text-[11px] font-bold py-2 px-2 rounded-xl cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      Kart İndir
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPlainPng(customQrItem)}
                      className="bg-stone-900 hover:bg-black text-white text-[11px] font-bold py-2 px-2 rounded-xl cursor-pointer"
                    >
                      Sade PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintPoster(customQrItem)}
                      className="bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 text-[11px] font-bold py-2 px-2 rounded-xl cursor-pointer"
                    >
                      Yazdır
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
