'use client';

import { useEffect, useState } from 'react';

function isChunkLoadError(err) {
  const msg = String(err?.message || err || '');
  const name = String(err?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /CSS_CHUNK_LOAD_FAILED/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg)
  );
}

/**
 * Next.js Global Page Error Boundary
 * Yeni deploy sonrası eski chunk/önbellek çakışmalarında sayfayı otomatik olarak
 * güvenli biçimde yeniler; CSS yüklenmemiş olsa bile düzgün görünür.
 */
export default function ErrorBoundary({ error, reset }) {
  const chunkError = isChunkLoadError(error);
  const [autoReloading, setAutoReloading] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error('İstemci Çalışma Zamanı Hatası (Client-side Exception):', error);

    if (chunkError && typeof window !== 'undefined') {
      try {
        const lastReload = Number(sessionStorage.getItem('sd_chunk_reload_ts') || 0);
        if (!lastReload || Date.now() - lastReload > 12000) {
          sessionStorage.setItem('sd_chunk_reload_ts', String(Date.now()));
          setAutoReloading(true);
          window.location.reload();
        }
      } catch {
        window.location.reload();
      }
    }
  }, [error, chunkError]);

  const handleFullReset = () => {
    try {
      sessionStorage.removeItem('sd_chunk_reload_ts');
      localStorage.removeItem('sd_dismissed_banner');
    } catch {}

    if (chunkError) {
      window.location.reload();
      return;
    }

    if (typeof reset === 'function') {
      try {
        reset();
        return;
      } catch {}
    }
    window.location.reload();
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-stone-50 p-4 font-sans text-stone-800 selection:bg-brand-500 selection:text-white"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#fafaf9',
        padding: '16px',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        color: '#292524'
      }}
    >
      <div
        className="bg-white max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl border border-stone-200 text-center space-y-5"
        style={{
          backgroundColor: '#ffffff',
          maxWidth: '420px',
          width: '100%',
          borderRadius: '24px',
          padding: '28px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.08)',
          border: '1px solid #e7e5e4',
          textAlign: 'center'
        }}
      >
        <div
          className="w-16 h-16 bg-amber-50 text-amber-500 rounded-2xl flex items-center justify-center mx-auto text-3xl shadow-inner border border-amber-200/60"
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '16px',
            backgroundColor: '#fffbeb',
            color: '#d97706',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
            fontSize: '24px',
            border: '1px solid #fde68a'
          }}
        >
          <i className="fa-solid fa-rotate-right"></i>
        </div>

        <div className="space-y-2" style={{ marginBottom: '16px' }}>
          <h1
            className="text-xl sm:text-2xl font-black text-stone-900 tracking-tight"
            style={{ fontSize: '22px', fontWeight: 800, color: '#1c1917', margin: '0 0 8px' }}
          >
            {autoReloading ? 'Yeni Sürüm Yükleniyor...' : 'Sayfa Yenileniyor'}
          </h1>
          <p
            className="text-sm text-stone-500 leading-relaxed"
            style={{ fontSize: '14px', color: '#78716c', lineHeight: 1.5, margin: 0 }}
          >
            {chunkError
              ? 'Site az önce güncellendiği için tarayıcı yeni dosyaları yüklüyor. Sayfa otomatik yenilenmezse aşağıdaki butona tıklayın.'
              : 'Tarayıcınızdaki eski önbellek veya geçici bağlantı nedeniyle sayfa yüklenemedi. Aşağıdaki butona tıklayarak hemen yeniden başlatabilirsiniz.'}
          </p>
        </div>

        {error?.message && !chunkError && (
          <div
            className="text-[11px] bg-stone-50 text-stone-600 p-3 rounded-xl border border-stone-200 text-left font-mono break-all max-h-24 overflow-y-auto"
            style={{
              fontSize: '11px',
              backgroundColor: '#fafaf9',
              color: '#57534e',
              padding: '10px 12px',
              borderRadius: '12px',
              border: '1px solid #e7e5e4',
              textAlign: 'left',
              marginBottom: '16px',
              wordBreak: 'break-word'
            }}
          >
            {error.message}
          </div>
        )}

        <div
          className="flex flex-col sm:flex-row gap-2.5 pt-2"
          style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px' }}
        >
          <button
            type="button"
            onClick={handleFullReset}
            className="flex-1 bg-brand-500 hover:bg-brand-600 text-white font-bold py-3 px-5 rounded-2xl text-sm transition-all duration-200 cursor-pointer shadow-lg shadow-brand-500/25 active:scale-98 flex items-center justify-center gap-2"
            style={{
              flex: 1,
              backgroundColor: '#d97706',
              color: '#ffffff',
              fontWeight: 700,
              padding: '12px 18px',
              borderRadius: '14px',
              border: 'none',
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            <i className="fa-solid fa-arrows-rotate text-xs"></i>
            <span>Sayfayı Yenile</span>
          </button>

          <button
            type="button"
            onClick={() => {
              window.location.href = '/';
            }}
            className="bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold py-3 px-4 rounded-2xl text-sm transition-colors cursor-pointer"
            style={{
              backgroundColor: '#f5f5f4',
              color: '#44403c',
              fontWeight: 600,
              padding: '12px 16px',
              borderRadius: '14px',
              border: '1px solid #e7e5e4',
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            Ana Sayfa
          </button>
        </div>
      </div>
    </div>
  );
}

