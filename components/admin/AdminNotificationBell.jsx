'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';

const ACK_STORAGE_KEY = 'sd_panel_acked_alert_ids_v1';
const DISMISSED_STORAGE_KEY = 'sd_panel_dismissed_alert_ids_v1';

function loadAckedIds() {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = sessionStorage.getItem(ACK_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveAckedIds(set) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-120)));
  } catch {}
}

function loadDismissedIds() {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveDismissedIds(set) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch {}
}

export default function AdminNotificationBell({
  products = [],
  orderPause = { paused: false },
  systemError = null,
  onNavigateTab,
  onOpenSettingsSubTab,
  onRefreshInventory,
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'stock' | 'system'
  const [isOnline, setIsOnline] = useState(true);
  const [dbHealth, setDbHealth] = useState({ ok: true, message: '' });
  const [diskInfo, setDiskInfo] = useState(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);
  const [ackedIds, setAckedIds] = useState(() => loadAckedIds());
  const [dismissedIds, setDismissedIds] = useState(() => loadDismissedIds());

  // Tarayıcı çevrimiçi/çevrimdışı takibi
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    setIsOnline(navigator.onLine !== false);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Hafif sistem sağlığı & disk kontrolü (DB + Disk)
  const checkSystemHealth = useCallback(async () => {
    if (typeof window === 'undefined' || navigator.onLine === false) return;
    setCheckingHealth(true);
    try {
      const [dbRes, storageRes] = await Promise.allSettled([
        fetch('/api/health/db', { cache: 'no-store' }),
        fetch('/api/admin/storage', { cache: 'no-store' }),
      ]);

      if (dbRes.status === 'fulfilled') {
        const res = dbRes.value;
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.ok === false || json.success === false) {
          setDbHealth({
            ok: false,
            message: json.error || json.message || `Veritabanı sağlık kontrolü başarısız (HTTP ${res.status}).`,
          });
        } else {
          setDbHealth({ ok: true, message: '' });
        }
      } else {
        setDbHealth({
          ok: false,
          message: 'Sunucu veritabanı sağlık uç noktasına ulaşılamadı.',
        });
      }

      if (storageRes.status === 'fulfilled' && storageRes.value.ok) {
        const sJson = await storageRes.value.json().catch(() => ({}));
        const disk = sJson?.data?.disk || null;
        if (disk && typeof disk.usedPercent === 'number') {
          setDiskInfo(disk);
        }
      }
      setLastCheckedAt(new Date());
    } catch {
      // Ağ kopukluğu zaten isOnline veya systemError ile yakalanır
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  // Açılışta 2 sn sonra ve ardından her 3 dakikada bir hafif sistem kontrolü
  useEffect(() => {
    const initialTimer = setTimeout(() => {
      checkSystemHealth();
    }, 2000);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkSystemHealth();
    }, 3 * 60 * 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [checkSystemHealth]);

  // Tüm stok ve sistem bildirimlerini derle
  const rawAlerts = useMemo(() => {
    const list = [];

    // 1. Çevrimdışı uyarısı (Kritik)
    if (!isOnline) {
      list.push({
        id: 'sys_offline',
        category: 'system',
        severity: 'critical',
        icon: 'fa-solid fa-wifi',
        title: 'İnternet Bağlantısı Kesildi',
        detail: 'Yeni siparişler ve stok güncellemeleri bağlantı gelene kadar senkronize edilemez.',
        actionLabel: null,
      });
    }

    // 2. Veritabanı bağlantı hatası (Kritik)
    if (!dbHealth.ok) {
      list.push({
        id: `sys_db_down_${dbHealth.message.slice(0, 24)}`,
        category: 'system',
        severity: 'critical',
        icon: 'fa-solid fa-database',
        title: 'Veritabanı Bağlantı Sorunu',
        detail: dbHealth.message || 'PostgreSQL veritabanı yanıt vermiyor.',
        actionLabel: 'Tekrar Kontrol Et',
        onAction: () => checkSystemHealth(),
      });
    }

    // 3. Canlı sipariş / ürün API senkron hatası (Kritik)
    if (systemError) {
      list.push({
        id: `sys_sync_err_${String(systemError).slice(0, 28)}`,
        category: 'system',
        severity: 'critical',
        icon: 'fa-solid fa-triangle-exclamation',
        title: 'Sunucu Senkronizasyon Hatası',
        detail: String(systemError),
        actionLabel: 'Yeniden Dene',
        onAction: () => {
          checkSystemHealth();
          if (typeof onRefreshInventory === 'function') onRefreshInventory();
        },
      });
    }

    // 4. Sunucu disk doluluk uyarısı (%85+ Uyarı, %92+ Kritik)
    if (diskInfo && typeof diskInfo.usedPercent === 'number' && diskInfo.usedPercent >= 85) {
      const isCrit = diskInfo.usedPercent >= 92;
      list.push({
        id: `sys_disk_${diskInfo.usedPercent >= 92 ? 'crit' : 'warn'}`,
        category: 'system',
        severity: isCrit ? 'critical' : 'warning',
        icon: 'fa-solid fa-hard-drive',
        title: isCrit
          ? `Sunucu Diski Kritik Seviyede (%${diskInfo.usedPercent})`
          : `Sunucu Disk Alanı Azalıyor (%${diskInfo.usedPercent})`,
        detail: `Kalan boş alan: ${diskInfo.freeGB || '?'} GB / ${diskInfo.totalGB || '?'} GB. Eski log veya önbellekleri temizlemeniz önerilir.`,
        actionLabel: 'Depolamayı Aç',
        onAction: () => {
          setOpen(false);
          if (typeof onOpenSettingsSubTab === 'function') {
            onOpenSettingsSubTab('system');
          } else if (typeof onNavigateTab === 'function') {
            onNavigateTab('settings');
          }
        },
      });
    }

    // 5. Sipariş alımı durduruldu bilgisi
    if (orderPause?.paused) {
      list.push({
        id: 'sys_orders_paused',
        category: 'system',
        severity: 'warning',
        icon: 'fa-solid fa-pause-circle',
        title: 'Online Sipariş Alımı Durduruldu',
        detail:
          orderPause.reason ||
          'Müşteriler şu an yeni sipariş oluşturamıyor. Yoğunluk bittiğinde tekrar açmayı unutmayın.',
        actionLabel: 'Ayarlara Git',
        onAction: () => {
          setOpen(false);
          if (typeof onNavigateTab === 'function') onNavigateTab('settings');
        },
      });
    }

    // 6. Stok uyarıları (Tükenen & Azalan ürünler)
    const safeProducts = Array.isArray(products) ? products : [];
    const outOfStockItems = [];
    const lowStockItems = [];

    for (const p of safeProducts) {
      const trackStock = p?.trackStock !== false;
      const stockNum = typeof p?.stock === 'number' ? p.stock : Number(p?.stock);
      const threshold = Number(p?.criticalThreshold) > 0 ? Number(p.criticalThreshold) : 5;
      const isOut =
        p?.status === 'out_of_stock' ||
        p?.isAvailable === false ||
        (trackStock && Number.isFinite(stockNum) && stockNum <= 0);
      const isLow =
        !isOut &&
        trackStock &&
        (p?.status === 'low_stock' || (Number.isFinite(stockNum) && stockNum <= threshold));

      if (isOut) outOfStockItems.push(p);
      else if (isLow) lowStockItems.push(p);
    }

    for (const p of outOfStockItems) {
      const stockNum = Number.isFinite(Number(p.stock)) ? Number(p.stock) : 0;
      list.push({
        id: `stock_out_${p.id}_${stockNum}_${p.isAvailable === false ? 'off' : 'on'}`,
        category: 'stock',
        severity: 'critical',
        icon: 'fa-solid fa-box-open',
        title: `${p.name} — Stok Tükendi / Kapalı`,
        detail:
          p.isAvailable === false
            ? `Ürün şu an satışa kapalı (Mevcut stok: ${stockNum}).`
            : `Stok 0'a düştü, müşteriler bu ürünü sipariş edemiyor.`,
        actionLabel: 'Stok Yönetimine Git',
        onAction: () => {
          setOpen(false);
          if (typeof onNavigateTab === 'function') onNavigateTab('inventory');
        },
      });
    }

    for (const p of lowStockItems) {
      const stockNum = Number.isFinite(Number(p.stock)) ? Number(p.stock) : 0;
      const threshold = Number(p?.criticalThreshold) > 0 ? Number(p.criticalThreshold) : 5;
      list.push({
        id: `stock_low_${p.id}_${stockNum}`,
        category: 'stock',
        severity: 'warning',
        icon: 'fa-solid fa-boxes-stacked',
        title: `${p.name} — Stok Azalıyor (${stockNum} adet)`,
        detail: `Kritik eşik (${threshold} adet) altında. Tükenmeden stok eklemeniz önerilir.`,
        actionLabel: 'Stok Ekle',
        onAction: () => {
          setOpen(false);
          if (typeof onNavigateTab === 'function') onNavigateTab('inventory');
        },
      });
    }

    return list;
  }, [
    isOnline,
    dbHealth,
    systemError,
    diskInfo,
    orderPause,
    products,
    checkSystemHealth,
    onNavigateTab,
    onOpenSettingsSubTab,
    onRefreshInventory,
  ]);

  const alerts = useMemo(
    () => rawAlerts.filter((a) => !dismissedIds.has(a.id)),
    [rawAlerts, dismissedIds]
  );

  const dismissedActiveCount = rawAlerts.length - alerts.length;

  const unreadAlerts = useMemo(
    () => alerts.filter((a) => !ackedIds.has(a.id)),
    [alerts, ackedIds]
  );

  const criticalUnreadCount = useMemo(
    () => unreadAlerts.filter((a) => a.severity === 'critical').length,
    [unreadAlerts]
  );

  const stockCount = useMemo(
    () => alerts.filter((a) => a.category === 'stock').length,
    [alerts]
  );

  const systemCount = useMemo(
    () => alerts.filter((a) => a.category === 'system').length,
    [alerts]
  );

  const visibleAlerts = useMemo(() => {
    if (filter === 'stock') return alerts.filter((a) => a.category === 'stock');
    if (filter === 'system') return alerts.filter((a) => a.category === 'system');
    return alerts;
  }, [alerts, filter]);

  const handleAckAll = () => {
    const next = new Set(ackedIds);
    alerts.forEach((a) => next.add(a.id));
    setAckedIds(next);
    saveAckedIds(next);
  };

  const handleDismissOne = (id) => {
    const next = new Set(dismissedIds);
    next.add(id);
    setDismissedIds(next);
    saveDismissedIds(next);
  };

  const handleClearVisible = () => {
    if (visibleAlerts.length === 0) return;
    const nextDismissed = new Set(dismissedIds);
    const nextAcked = new Set(ackedIds);
    visibleAlerts.forEach((a) => {
      nextDismissed.add(a.id);
      nextAcked.add(a.id);
    });
    setDismissedIds(nextDismissed);
    saveDismissedIds(nextDismissed);
    setAckedIds(nextAcked);
    saveAckedIds(nextAcked);
  };

  const handleRestoreDismissed = () => {
    const empty = new Set();
    setDismissedIds(empty);
    saveDismissedIds(empty);
  };

  const badgeCount = unreadAlerts.length;
  const hasCritical = criticalUnreadCount > 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative h-9 w-9 rounded-xl border text-xs font-extrabold flex items-center justify-center transition-all cursor-pointer shadow-2xs active:scale-95 ${
          open
            ? 'bg-brand-600 border-brand-600 text-white'
            : hasCritical
            ? 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-600'
            : badgeCount > 0
            ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-700'
            : 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
        }`}
        aria-label="Sistem ve Stok Bildirimleri"
        title={
          alerts.length > 0
            ? `${alerts.length} aktif uyarı (${stockCount} stok, ${systemCount} sistem)`
            : 'Bildirim Merkezi — Tüm sistemler normal'
        }
      >
        <i
          className={`fa-solid fa-bell text-sm ${
            hasCritical && !open ? 'animate-bounce' : ''
          }`}
        ></i>
        {badgeCount > 0 ? (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center ring-2 ring-white shadow-xs ${
              hasCritical ? 'bg-rose-600 animate-pulse' : 'bg-amber-500'
            }`}
          >
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        ) : alerts.length > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white"></span>
        ) : null}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-2 z-50 w-[340px] sm:w-[380px] max-w-[calc(100vw-1.5rem)] bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            {/* Başlık */}
            <div className="px-4 py-3 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                    hasCritical
                      ? 'bg-rose-100 text-rose-600'
                      : alerts.length > 0
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <i className="fa-solid fa-bell"></i>
                </span>
                <div className="min-w-0">
                  <h4 className="text-xs font-black text-stone-900 truncate">
                    Bildirim Merkezi
                  </h4>
                  <p className="text-[10px] text-stone-500 truncate">
                    {alerts.length > 0
                      ? `${alerts.length} aktif uyarı izleniyor`
                      : 'Tüm stoklar ve sistemler normal'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAckAll}
                    className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 cursor-pointer transition-colors"
                    title="Tümünü görüldü işaretle"
                  >
                    Görüldü
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    checkSystemHealth();
                    if (typeof onRefreshInventory === 'function') onRefreshInventory();
                  }}
                  disabled={checkingHealth}
                  className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                  title="Sistem ve stokları şimdi kontrol et"
                >
                  <i
                    className={`fa-solid fa-arrows-rotate text-[11px] ${
                      checkingHealth ? 'fa-spin text-brand-600' : ''
                    }`}
                  ></i>
                </button>
              </div>
            </div>

            {/* Kategori Filtresi */}
            <div className="px-3 py-2 border-b border-stone-100 flex items-center gap-1.5 bg-white">
              {[
                { id: 'all', label: 'Tümü', count: alerts.length },
                { id: 'stock', label: 'Stok', count: stockCount },
                { id: 'system', label: 'Sistem', count: systemCount },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    filter === t.id
                      ? 'bg-brand-600 text-white shadow-2xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`min-w-[18px] h-[16px] px-1 rounded-full text-[9.5px] font-black flex items-center justify-center ${
                      filter === t.id
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-stone-700'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Bildirim Listesi */}
            <div className="max-h-[340px] overflow-y-auto divide-y divide-stone-100">
              {visibleAlerts.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 mx-auto flex items-center justify-center text-lg">
                    <i className="fa-solid fa-circle-check"></i>
                  </div>
                  <p className="text-xs font-extrabold text-stone-800">
                    {filter === 'stock'
                      ? 'Kritik veya tükenen stok yok'
                      : filter === 'system'
                      ? 'Sistemsel bir sorun tespit edilmedi'
                      : 'Her şey yolunda!'}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Stoklar azaldığında veya bağlantı/sunucu sorunu oluştuğunda burada anında görünür.
                  </p>
                </div>
              ) : (
                visibleAlerts.map((alert) => {
                  const isCrit = alert.severity === 'critical';
                  const isUnread = !ackedIds.has(alert.id);
                  return (
                    <div
                      key={alert.id}
                      className={`p-3 flex items-start gap-2.5 transition-colors ${
                        isUnread
                          ? isCrit
                            ? 'bg-rose-50/55 hover:bg-rose-50'
                            : 'bg-amber-50/45 hover:bg-amber-50'
                          : 'bg-white hover:bg-stone-50'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs shrink-0 mt-0.5 border ${
                          isCrit
                            ? 'bg-rose-100 text-rose-600 border-rose-200'
                            : 'bg-amber-100 text-amber-700 border-amber-200'
                        }`}
                      >
                        <i className={alert.icon}></i>
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <p className="text-xs font-extrabold text-stone-900 leading-snug">
                            {alert.title}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase ${
                                isCrit
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isCrit ? 'Kritik' : 'Uyarı'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDismissOne(alert.id)}
                              className="w-5 h-5 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                              title="Bu bildirimi sil"
                              aria-label="Bu bildirimi sil"
                            >
                              <i className="fa-solid fa-xmark text-[10px]"></i>
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-stone-600 leading-relaxed">
                          {alert.detail}
                        </p>
                        {alert.actionLabel && typeof alert.onAction === 'function' && (
                          <button
                            type="button"
                            onClick={alert.onAction}
                            className="inline-flex items-center gap-1 text-[11px] font-extrabold text-brand-700 hover:text-brand-800 cursor-pointer pt-0.5"
                          >
                            <span>{alert.actionLabel}</span>
                            <i className="fa-solid fa-arrow-right text-[9px]"></i>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Alt Özet Çubuğu & Temizle Butonu */}
            <div className="px-3.5 py-2.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between gap-2 text-[10px] text-stone-500">
              <div className="flex flex-col min-w-0">
                <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isOnline && dbHealth.ok ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'
                    }`}
                  ></span>
                  <span className="truncate">
                    {!isOnline
                      ? 'Çevrimdışı'
                      : !dbHealth.ok
                      ? 'DB Bağlantı Hatası'
                      : diskInfo
                      ? `Sistem Normal • Disk %${diskInfo.usedPercent}`
                      : 'Sistem Normal'}
                  </span>
                </span>
                {lastCheckedAt && (
                  <span className="text-[9.5px] text-stone-400 pl-3.5">
                    Son kontrol:{' '}
                    {lastCheckedAt.toLocaleTimeString('tr-TR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {dismissedActiveCount > 0 && visibleAlerts.length === 0 && (
                  <button
                    type="button"
                    onClick={handleRestoreDismissed}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-100 text-[10.5px] font-bold transition-colors cursor-pointer"
                    title="Temizlenen aktif uyarıları tekrar göster"
                  >
                    <i className="fa-solid fa-rotate-left text-[9.5px]"></i>
                    <span>Geri Al ({dismissedActiveCount})</span>
                  </button>
                )}
                {visibleAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearVisible}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10.5px] font-extrabold transition-colors cursor-pointer"
                    title="Listelenen bildirimleri temizle"
                  >
                    <i className="fa-solid fa-trash-can text-[10px]"></i>
                    <span>Temizle</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
