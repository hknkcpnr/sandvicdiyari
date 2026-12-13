'use client';

import { useEffect } from 'react';

function isChunkLoadError(err) {
  const msg = String(err?.message || err || '');
  const name = String(err?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /Loading chunk [\w-]+ failed/i.test(msg) ||
    /CSS_CHUNK_LOAD_FAILED/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg)
  );
}

/**
 * Next.js Global Root Error Boundary
 * Root layout çökmelerinde devreye girer; yeni deploy sonrası chunk hatalarında otomatik yeniler.
 */
export default function GlobalError({ error }) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error('Kök Düzen Hatası (Global Root Exception):', error);

    if (chunkError && typeof window !== 'undefined') {
      try {
        const lastReload = Number(sessionStorage.getItem('sd_chunk_reload_ts') || 0);
        if (!lastReload || Date.now() - lastReload > 12000) {
          sessionStorage.setItem('sd_chunk_reload_ts', String(Date.now()));
          window.location.reload();
        }
      } catch {
        window.location.reload();
      }
    }
  }, [error, chunkError]);

  const handleReload = () => {
    try {
      sessionStorage.removeItem('sd_chunk_reload_ts');
    } catch {}
    window.location.reload();
  };

  return (
    <html lang="tr">
      <body
        className="min-h-screen flex items-center justify-center bg-stone-50 p-4 font-sans text-stone-800"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#fafaf9',
          padding: '16px',
          margin: 0,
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
          <div style={{ marginBottom: '16px' }}>
            <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#1c1917', margin: '0 0 8px' }}>
              Sandviç Diyarı
            </h1>
            <p style={{ fontSize: '14px', color: '#78716c', lineHeight: 1.5, margin: 0 }}>
              {chunkError
                ? 'Site güncellendiği için yeni sürüm yükleniyor. Otomatik yenilenmezse aşağıdaki butona tıklayın.'
                : 'Sayfa yüklenirken geçici bir kesinti oluştu. Lütfen sayfayı yenileyiniz.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleReload}
            style={{
              width: '100%',
              backgroundColor: '#d97706',
              color: '#ffffff',
              fontWeight: 700,
              padding: '12px 20px',
              borderRadius: '14px',
              border: 'none',
              fontSize: '14px',
              cursor: 'pointer'
            }}
          >
            Sayfayı Yenile
          </button>
        </div>
      </body>
    </html>
  );
}

