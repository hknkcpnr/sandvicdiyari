'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import AdminPagination from './AdminPagination';
import {
  getBrowserCache,
  invalidateBrowserCache,
  isBrowserCacheStale,
  fetchWithBrowserCache,
  CACHE_TTL_SHORT
} from '@/lib/browserDataCache';

const CATEGORY_TABS = [
  { id: 'ALL', label: 'Tüm İşlemler', icon: 'fa-solid fa-list-ul', statKey: 'total' },
  { id: 'ORDER', label: 'Sipariş & Operasyon', icon: 'fa-solid fa-bell-concierge', statKey: 'orders' },
  { id: 'MENU', label: 'Menü & Ürünler', icon: 'fa-solid fa-burger', statKey: 'menu' },
  { id: 'USER', label: 'Kullanıcı & Yetkiler', icon: 'fa-solid fa-user-shield', statKey: 'users' },
  { id: 'SYSTEM', label: 'Sistem & Giriş', icon: 'fa-solid fa-shield-halved', statKey: 'system' },
];

const LEVEL_STYLES = {
  INFO: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    icon: 'fa-solid fa-check text-emerald-600',
  },
  WARN: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    icon: 'fa-solid fa-triangle-exclamation text-amber-600',
  },
  CRITICAL: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
    icon: 'fa-solid fa-skull-crossbones text-rose-600',
  },
  ERROR: {
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
    icon: 'fa-solid fa-circle-xmark text-rose-600',
  },
};

function formatRelativeTime(isoString) {
  try {
    const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (diff < 5) return 'Az önce';
    if (diff < 60) return `${diff} sn önce`;
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `${mins} dk önce`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} sa önce`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} gün önce`;
    return new Date(isoString).toLocaleDateString('tr-TR');
  } catch {
    return 'Bilinmiyor';
  }
}

function resolveTotalCount(data) {
  if (Number.isFinite(Number(data?.pagination?.totalItems))) {
    return Number(data.pagination.totalItems);
  }
  if (Number.isFinite(Number(data?.stats?.total))) {
    return Number(data.stats.total);
  }
  return Array.isArray(data?.logs) ? data.logs.length : 0;
}

export default function ActivityLogsTab({ showToast, currentAdmin }) {
  const DEFAULT_PAGE_SIZE = 20;
  const initialCached = getBrowserCache('activity_logs_ALL_p1_s20')?.data;
  const [logs, setLogs] = useState(
    Array.isArray(initialCached?.logs) ? initialCached.logs : []
  );
  const [stats, setStats] = useState(
    initialCached?.stats || { total: 0, orders: 0, menu: 0, users: 0, system: 0 }
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalItems, setTotalItems] = useState(resolveTotalCount(initialCached));
  const [loading, setLoading] = useState(!initialCached);
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [isClearing, setIsClearing] = useState(false);
  const listTopRef = useRef(null);

  // Arama kutusu için 300ms debounce (her harfte API'yi yormasın)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Kategori veya arama değişince 1. sayfaya dön
  useEffect(() => {
    setCurrentPage(1);
    setExpandedLogId(null);
  }, [activeCategory, debouncedSearch]);

  const fetchLogs = useCallback(async (force = false, { silent = false } = {}) => {
    const isDefaultView =
      activeCategory === 'ALL' &&
      !debouncedSearch &&
      currentPage === 1 &&
      pageSize === DEFAULT_PAGE_SIZE;
    const cacheKey = 'activity_logs_ALL_p1_s20';

    if (!silent) setLoading(true);
    try {
      if (isDefaultView) {
        const cached = getBrowserCache(cacheKey);
        if (!force && cached?.data && !isBrowserCacheStale(cacheKey, CACHE_TTL_SHORT)) {
          setLogs(cached.data.logs || []);
          if (cached.data.stats) setStats(cached.data.stats);
          setTotalItems(resolveTotalCount(cached.data));
          setLoading(false);
          return;
        }
        const res = await fetchWithBrowserCache(
          cacheKey,
          `/api/admin/logs?page=1&pageSize=${DEFAULT_PAGE_SIZE}`,
          {
            force: force === true,
            maxAgeMs: CACHE_TTL_SHORT,
            persist: true,
            extract: (json) => json.data
          }
        );
        if (res.ok && res.data) {
          setLogs(res.data.logs || []);
          if (res.data.stats) setStats(res.data.stats);
          setTotalItems(resolveTotalCount(res.data));
        }
        return;
      }

      const params = new URLSearchParams();
      params.set('page', String(currentPage));
      params.set('pageSize', String(pageSize));
      if (activeCategory !== 'ALL') params.set('category', activeCategory);
      if (debouncedSearch) params.set('search', debouncedSearch);

      const res = await fetch(`/api/admin/logs?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success && json.data) {
        setLogs(json.data.logs || []);
        if (json.data.stats) setStats(json.data.stats);
        if (json.data.pagination) {
          setTotalItems(Number(json.data.pagination.totalItems) || 0);
          if (json.data.pagination.page && json.data.pagination.page !== currentPage) {
            setCurrentPage(json.data.pagination.page);
          }
        } else {
          setTotalItems((json.data.logs || []).length);
        }
      }
    } catch (err) {
      console.warn('Log verisi alınamadı:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeCategory, debouncedSearch, currentPage, pageSize]);

  useEffect(() => {
    const isDefaultView =
      activeCategory === 'ALL' &&
      !debouncedSearch &&
      currentPage === 1 &&
      pageSize === DEFAULT_PAGE_SIZE;
    const cached = isDefaultView ? getBrowserCache('activity_logs_ALL_p1_s20') : null;
    if (cached?.data) {
      setLogs(cached.data.logs || []);
      if (cached.data.stats) setStats(cached.data.stats);
      setTotalItems(resolveTotalCount(cached.data));
      setLoading(false);
      if (isBrowserCacheStale('activity_logs_ALL_p1_s20', CACHE_TTL_SHORT)) {
        fetchLogs(true, { silent: true });
      }
    } else {
      fetchLogs(false);
    }
  }, [fetchLogs, activeCategory, debouncedSearch, currentPage, pageSize]);

  const handlePageChange = (nextPage) => {
    setCurrentPage(nextPage);
    setExpandedLogId(null);
    if (listTopRef.current) {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Canlı Otomatik Yenileme (Sekme açıkken 45 saniyede bir - kota dostu)
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchLogs(true, { silent: true });
    }, 45000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  // Logları Temizle
  const handleClearLogs = async () => {
    if (!confirm('Tüm kullanıcı işlem geçmişi silinecektir. Devam etmek istiyor musunuz?')) return;
    setIsClearing(true);
    try {
      const res = await fetch('/api/admin/logs', { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setLogs([]);
        setTotalItems(0);
        setCurrentPage(1);
        setStats({ total: 0, orders: 0, menu: 0, users: 0, system: 0 });
        invalidateBrowserCache('activity_logs_');
        if (showToast) showToast('İşlem logları temizlendi.', 'success');
      } else {
        if (showToast) showToast(json.error || 'Temizlenemedi.', 'error');
      }
    } catch {
      if (showToast) showToast('Bağlantı hatası oluştu.', 'error');
    } finally {
      setIsClearing(false);
    }
  };

  // Dışa Aktar (JSON İndir)
  const handleExportJson = () => {
    try {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `islem_loglari_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      if (showToast) showToast('İşlem logları JSON olarak indirildi.', 'success');
    } catch {
      if (showToast) showToast('Dışa aktarma başarısız.', 'error');
    }
  };

  return (
    <div className="space-y-3 w-full min-w-0 font-poppins">
      {/* 1. KOMPAKT ÜST İSTATİSTİK KARTLARI */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">Toplam İşlem</span>
            <p className="text-lg sm:text-xl font-black text-stone-900">{stats.total || logs.length}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-stone-100 flex items-center justify-center text-xs text-stone-700 shrink-0">
            <i className="fa-solid fa-clock-rotate-left"></i>
          </span>
        </div>

        <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Sipariş</span>
            <p className="text-lg sm:text-xl font-black text-stone-900">{stats.orders || 0}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200/60 flex items-center justify-center text-xs text-amber-700 shrink-0">
            <i className="fa-solid fa-bell-concierge"></i>
          </span>
        </div>

        <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">Menü &amp; Fiyat</span>
            <p className="text-lg sm:text-xl font-black text-stone-900">{stats.menu || 0}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-200/60 flex items-center justify-center text-xs text-rose-700 shrink-0">
            <i className="fa-solid fa-burger"></i>
          </span>
        </div>

        <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">Güvenlik</span>
            <p className="text-lg sm:text-xl font-black text-stone-900">{(stats.users || 0) + (stats.system || 0)}</p>
          </div>
          <span className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200/60 flex items-center justify-center text-xs text-indigo-700 shrink-0">
            <i className="fa-solid fa-user-shield"></i>
          </span>
        </div>
      </div>

      {/* 2. EYLEM & FİLTRELEME ÇUBUĞU */}
      <div className="bg-white p-2.5 rounded-xl border border-stone-200/90 shadow-2xs space-y-2.5">
        {/* Üst Satır: Arama Kutusu ve Aksiyon Butonları */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Arama Inputu */}
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Kullanıcı, işlem veya sipariş ara..."
              className="w-full bg-stone-50 border border-stone-200 rounded-xl pl-8 pr-7 py-2 text-xs focus:outline-none focus:border-stone-900 focus:bg-white font-medium transition-all"
            />
            <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 text-xs"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>

          {/* Sağ: Yenile, Canlı Takip, Dışa Aktar, Temizle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Yenile */}
            <button
              type="button"
              onClick={() => fetchLogs(true)}
              title="Listeyi Yenile"
              className="p-2 rounded-xl text-stone-600 hover:text-stone-900 bg-stone-50 hover:bg-stone-100 border border-stone-200 transition-colors cursor-pointer"
            >
              <i className={`fa-solid fa-arrows-rotate text-xs ${loading ? 'fa-spin' : ''}`}></i>
            </button>

            {/* Otomatik Yenileme Toggle */}
            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh)}
              title={autoRefresh ? 'Canlı Takip Aktif (15 sn)' : 'Canlı Takip Kapalı'}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                autoRefresh
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-stone-50 text-stone-500 border-stone-200'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400'}`}></span>
              <span>{autoRefresh ? 'Canlı Akış' : 'Statik'}</span>
            </button>

            {/* Dışa Aktar */}
            <button
              type="button"
              onClick={handleExportJson}
              title="JSON İndir"
              className="px-3 py-2 rounded-xl text-xs font-bold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <i className="fa-solid fa-download text-stone-500"></i>
              <span className="hidden sm:inline">Dışa Aktar</span>
            </button>

            {/* Logları Temizle */}
            <button
              type="button"
              disabled={isClearing || logs.length === 0}
              onClick={handleClearLogs}
              title="Tüm Logları Temizle"
              className="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <i className="fa-solid fa-trash-can text-rose-600"></i>
              <span className="hidden sm:inline">Temizle</span>
            </button>
          </div>
        </div>

        {/* Alt Satır: Kategori Filtre Butonları (Tam Genişlikte, Sıkışmadan ve Sayıcı Rozetleriyle) */}
        <div className="pt-2.5 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORY_TABS.map((tab) => {
              const isActive = activeCategory === tab.id;
              const count = tab.statKey === 'total'
                ? (stats.total || logs.length)
                : (stats[tab.statKey] || 0);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-stone-900 text-white shadow-2xs'
                      : 'text-stone-600 hover:text-stone-950 bg-stone-100 hover:bg-stone-200/80 border border-transparent hover:border-stone-200'
                  }`}
                >
                  <i className={`${tab.icon} ${isActive ? 'text-amber-400' : 'text-stone-400'}`}></i>
                  <span>{tab.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      isActive ? 'bg-stone-800 text-stone-200' : 'bg-stone-200/90 text-stone-700'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. LOG LİSTESİ */}
      <div ref={listTopRef} className="bg-white rounded-2xl border border-stone-200/90 shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3 bg-stone-50/80 border-b border-stone-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-extrabold text-stone-900">İşlem Günlüğü</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-200 text-stone-700">
              {totalItems} Kayıt
            </span>
            {totalItems > pageSize && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80">
                Sayfa {currentPage} / {Math.max(1, Math.ceil(totalItems / pageSize))}
              </span>
            )}
          </div>
          <span className="text-[11px] text-stone-500 hidden sm:inline">
            Kim, ne zaman, hangi işlemi gerçekleştirdi
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center text-2xl mx-auto shadow-2xs">
              <i className="fa-solid fa-clipboard-list"></i>
            </div>
            <h4 className="text-sm font-extrabold text-stone-900">Henüz Kayıtlı İşlem Bulunmuyor</h4>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Personeller sipariş sildiğinde, durumu güncellediğinde, ürün veya fiyat değiştirdiğinde tüm hareketler burada canlı listelenecektir.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {logs.map((log) => {
              const level = LEVEL_STYLES[log.level] || LEVEL_STYLES.INFO;
              const isExpanded = expandedLogId === log.id;
              const hasDetails = log.details && Object.keys(log.details).length > 0;

              return (
                <div
                  key={log.id}
                  className="p-3.5 sm:p-4 hover:bg-stone-50/70 transition-colors flex flex-col gap-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    {/* Sol: İkon + Kullanıcı + Mesaj */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {/* Seviye & Kategori Rozeti */}
                      <div className="w-8 h-8 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-xs shrink-0 mt-0.5 shadow-2xs">
                        <i
                          className={
                            log.category === 'ORDER'
                              ? 'fa-solid fa-bell-concierge text-amber-600'
                              : log.category === 'MENU'
                              ? 'fa-solid fa-burger text-rose-600'
                              : log.category === 'USER'
                              ? 'fa-solid fa-user-shield text-indigo-600'
                              : 'fa-solid fa-shield-halved text-stone-700'
                          }
                        ></i>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          {/* Kullanıcı Adı */}
                          <span className="font-extrabold text-xs text-stone-900">
                            {log.user?.name || 'Sistem'}
                          </span>

                          {/* Rol Rozeti */}
                          {log.user?.role && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 border border-stone-200/60">
                              {log.user.role}
                            </span>
                          )}

                          {/* Kategori Rozeti */}
                          <span className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded border ${level.badge}`}>
                            {log.category}
                          </span>

                          {/* Action Etiketi */}
                          {log.action && (
                            <span className="text-[10px] font-mono text-stone-400">
                              #{log.action}
                            </span>
                          )}
                        </div>

                        {/* Açıklama Metni */}
                        <p className="text-xs text-stone-800 font-medium leading-relaxed">
                          {log.message}
                        </p>
                      </div>
                    </div>

                    {/* Sağ: Zaman & IP */}
                    <div className="flex items-center gap-2 self-start sm:self-center shrink-0 text-right">
                      <div className="text-[11px] text-stone-500 font-medium">
                        <span className="font-bold text-stone-700">{formatRelativeTime(log.timestamp)}</span>
                        <span className="block text-[10px] text-stone-400 font-mono">
                          {new Date(log.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      </div>

                      {hasDetails && (
                        <button
                          type="button"
                          onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                          className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-200/50 cursor-pointer text-xs"
                          title="Detayları Göster / Gizle"
                        >
                          <i className={`fa-solid ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Genişletilebilir Detay Paneli */}
                  {isExpanded && hasDetails && (
                    <div className="mt-2 bg-stone-900 text-emerald-400 font-mono text-[11px] p-3 rounded-xl overflow-x-auto shadow-inner border border-stone-800">
                      <pre>{JSON.stringify(log.details, null, 2)}</pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. SAYFALAMA ÇUBUĞU */}
      <AdminPagination
        currentPage={currentPage}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={handlePageChange}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setCurrentPage(1);
          setExpandedLogId(null);
        }}
        pageSizeOptions={[10, 20, 50, 100]}
        itemLabel="kayıt"
      />
    </div>
  );
}
