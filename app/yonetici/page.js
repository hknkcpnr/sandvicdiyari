'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import UsersRolesTab from '@/components/admin/UsersRolesTab';
import ActivityLogsTab from '@/components/admin/ActivityLogsTab';
import SiteContentEditorTab from '@/components/admin/SiteContentEditorTab';
import SettingsTab from '@/components/admin/SettingsTab';
import ThemeColorPicker from '@/components/admin/ThemeColorPicker';
import AdminNotificationBell from '@/components/admin/AdminNotificationBell';
import { applyPanelTheme, clearPanelTheme, getSavedTheme } from '@/lib/themeColors';
import { fetchAdminUsersCached, invalidateAdminUsersCache } from '@/lib/adminUsersCache';

const ADMIN_SESSION_KEY = 'sandwich_admin_session';
const ADMIN_SETTINGS_KEY = 'sandwich_admin_settings';
const YONETICI_NAV_STORAGE_KEY = 'sd_yonetici_nav_state';
const VALID_YONETICI_TABS = ['overview', 'finance', 'users', 'logs', 'site_content', 'settings'];
const VALID_SETTINGS_SUBTABS = ['appearance', 'delivery', 'sound', 'receipt', 'qr', 'seo', 'system'];
const VALID_SITE_CONTENT_SUBTABS = ['hero', 'campaigns', 'newMenus', 'features', 'reviews', 'story', 'contact'];

const EXPENSE_CATEGORIES = [
  'Malzeme & Tedarik',
  'Personel Maaşı / Avans',
  'Kurye & Yakıt',
  'Kira & Fatura',
  'Bakım & Onarım',
  'Diğer Gider'
];

const INCOME_CATEGORIES = [
  'Kasa Açılış / Nakit Girişi',
  'Ek Gelir',
  'Tedarik İadesi',
  'Diğer Gelir'
];

export default function YoneticiPage() {
  const [adminUser, setAdminUser] = useState(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'finance' | 'users' | 'site_content' | 'settings'
  const [navHydrated, setNavHydrated] = useState(false);
  const [selectedSettingsSubTab, setSelectedSettingsSubTab] = useState('appearance');
  const [selectedSiteContentSubTab, setSelectedSiteContentSubTab] = useState('hero');
  const [openMenuSections, setOpenMenuSections] = useState({
    'Yönetim & Sistem': true,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const toggleMenuSection = useCallback((sectionKey) => {
    setOpenMenuSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  }, []);

  // Aktif sekme açılır-kapanır bir grubun içindeyse o grubu otomatik aç
  useEffect(() => {
    const tabToSection = {
      users: 'Yönetim & Sistem',
      logs: 'Yönetim & Sistem',
      site_content: 'Yönetim & Sistem',
      settings: 'Yönetim & Sistem',
    };
    const targetSection = tabToSection[activeTab];
    if (targetSection) {
      setOpenMenuSections((prev) => (prev[targetSection] ? prev : { ...prev, [targetSection]: true }));
    }
  }, [activeTab]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Finance & Overview states
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [staffUsers, setStaffUsers] = useState([]);
  const [systemSyncError, setSystemSyncError] = useState(null);
  const [visitorStats, setVisitorStats] = useState({
    todayCount: 0,
    yesterdayCount: 0,
    last7DaysCount: 0,
    last30DaysCount: 0,
    totalCount: 0
  });
  const [loadingFinance, setLoadingFinance] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState('today'); // 'today' | 'week' | 'month' | 'all'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'sales' | 'in' | 'out'
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const LEDGER_PAGE_SIZE = 10;
  const [chartPeriod, setChartPeriod] = useState('daily'); // 'daily' | 'weekly' | 'monthly'
  const [chartMetric, setChartMetric] = useState('count'); // 'count' | 'revenue'
  const [hoveredBar, setHoveredBar] = useState(null);
  const [hoveredTopProductId, setHoveredTopProductId] = useState(null);

  // New transaction form
  const [txType, setTxType] = useState('out');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [txPaymentSource, setTxPaymentSource] = useState('Nakit Kasa');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txDescription, setTxDescription] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // System settings (synced with /panel)
  const [adminSettings, setAdminSettings] = useState({
    courierModuleEnabled: false,
    soundEnabled: true,
    fontSize: 'normal',
    autoRefreshInterval: 60,
    autoPrintReceipt: false,
    receiptFooterNote: 'Afiyet olsun! Bizi tercih ettiğiniz için teşekkürler.'
  });

  const isCourierEnabled = adminSettings?.courierModuleEnabled === true;

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    try {
      applyPanelTheme(getSavedTheme());
      // Güvenlik: Eski kalıcı localStorage oturumunu temizle; /yonetici yalnızca sekme açıkken (sessionStorage) oturum tutar
      localStorage.removeItem(ADMIN_SESSION_KEY);
      const saved = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const isSuperAdmin =
          parsed &&
          (parsed.roleId === 'role_super_admin' ||
            parsed.role === 'Süper Yönetici' ||
            String(parsed.email || '').toLowerCase() === 'admin' ||
            String(parsed.email || '').toLowerCase() === 'admin@sandwichdiyari.com');
        if (parsed && parsed.name && isSuperAdmin) {
          setAdminUser(parsed);
        } else {
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
        }
      }
      const savedSettings = localStorage.getItem(ADMIN_SETTINGS_KEY);
      if (savedSettings) {
        setAdminSettings((prev) => ({ ...prev, ...JSON.parse(savedSettings) }));
      }
    } catch {}

    const handleStorageChange = () => {
      try {
        applyPanelTheme(getSavedTheme());
        const fresh = localStorage.getItem(ADMIN_SETTINGS_KEY);
        if (fresh) {
          setAdminSettings((prev) => ({ ...prev, ...JSON.parse(fresh) }));
        }
      } catch {}
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('sd_courier_module_updated', handleStorageChange);

    fetch('/api/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.success && j?.data) {
          const courierVal = j.data.courierModuleEnabled === true;
          setAdminSettings((prev) => ({ ...prev, courierModuleEnabled: courierVal }));
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('sd_courier_module_updated', handleStorageChange);
      clearPanelTheme();
    };
  }, []);

  // HttpOnly admin cookie oturumunu doğrula; geçersizse yerel oturumu kapat
  const adminUserId = adminUser?.id;
  useEffect(() => {
    if (!adminUserId) return;
    let cancelled = false;
    fetch('/api/admin/login', { cache: 'no-store' })
      .then((res) => {
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          try {
            sessionStorage.removeItem(ADMIN_SESSION_KEY);
            localStorage.removeItem(ADMIN_SESSION_KEY);
          } catch {}
          setAdminUser(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminUserId]);

  // Sayfa yenilendiğinde /yonetici aktif sekme & alt sekmeyi URL + sessionStorage ile koru
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get('tab');
      const urlSub = params.get('sub');
      const rawSaved = sessionStorage.getItem(YONETICI_NAV_STORAGE_KEY);
      const saved = rawSaved ? JSON.parse(rawSaved) : {};

      const resolvedTab = VALID_YONETICI_TABS.includes(urlTab)
        ? urlTab
        : VALID_YONETICI_TABS.includes(saved?.tab)
        ? saved.tab
        : null;

      if (resolvedTab) {
        setActiveTab(resolvedTab);
      }

      const resolvedSettingsSub =
        resolvedTab === 'settings' && VALID_SETTINGS_SUBTABS.includes(urlSub)
          ? urlSub
          : VALID_SETTINGS_SUBTABS.includes(saved?.settingsSub)
          ? saved.settingsSub
          : null;
      if (resolvedSettingsSub) {
        setSelectedSettingsSubTab(resolvedSettingsSub);
      }

      const resolvedSiteContentSub =
        resolvedTab === 'site_content' && VALID_SITE_CONTENT_SUBTABS.includes(urlSub)
          ? urlSub
          : VALID_SITE_CONTENT_SUBTABS.includes(saved?.siteContentSub)
          ? saved.siteContentSub
          : null;
      if (resolvedSiteContentSub) {
        setSelectedSiteContentSubTab(resolvedSiteContentSub);
      }
    } catch {}
    setNavHydrated(true);
  }, []);

  useEffect(() => {
    if (!navHydrated) return;
    try {
      sessionStorage.setItem(
        YONETICI_NAV_STORAGE_KEY,
        JSON.stringify({
          tab: activeTab,
          settingsSub: selectedSettingsSubTab,
          siteContentSub: selectedSiteContentSubTab,
        })
      );
      const url = new URL(window.location.href);
      url.searchParams.set('tab', activeTab);
      if (activeTab === 'settings' && selectedSettingsSubTab) {
        url.searchParams.set('sub', selectedSettingsSubTab);
      } else if (activeTab === 'site_content' && selectedSiteContentSubTab) {
        url.searchParams.set('sub', selectedSiteContentSubTab);
      } else {
        url.searchParams.delete('sub');
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
  }, [navHydrated, activeTab, selectedSettingsSubTab, selectedSiteContentSubTab]);

  const fetchFinanceData = async (forceUsers = false) => {
    setLoadingFinance(true);
    try {
      const [ordersRes, finRes, usersJson, visitorsRes, productsRes] = await Promise.all([
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/finance', { cache: 'no-store' }),
        fetchAdminUsersCached({ force: forceUsers === true, scope: 'staff' }),
        fetch('/api/visitors', { cache: 'no-store' }),
        fetch('/api/products', { cache: 'no-store' })
      ]);
      const ordersJson = await ordersRes.json();
      const finJson = await finRes.json();
      const visitorsJson = await visitorsRes.json().catch(() => ({}));
      const productsJson = await productsRes.json().catch(() => ({}));
      if (ordersJson.success && Array.isArray(ordersJson.data)) {
        setOrders(ordersJson.data);
      }
      if (productsJson?.success && Array.isArray(productsJson.data)) {
        setProducts(productsJson.data);
      }
      if (finJson.success && Array.isArray(finJson.data)) {
        setTransactions(finJson.data);
      }
      if (usersJson.success && Array.isArray(usersJson.data?.adminUsers)) {
        setStaffUsers(usersJson.data.adminUsers);
      }
      if (visitorsJson?.success && visitorsJson.data) {
        setVisitorStats(visitorsJson.data);
      }
      if (!ordersRes.ok || !productsRes.ok) {
        setSystemSyncError(`Sunucu veri senkronizasyonunda hata oluştu (HTTP ${!ordersRes.ok ? ordersRes.status : productsRes.status}).`);
      } else {
        setSystemSyncError(null);
      }
    } catch (e) {
      console.error('Finans verileri alınamadı:', e);
      setSystemSyncError('Yönetici sunucu bağlantısı kurulamadı. İnternet veya sunucu durumunu kontrol edin.');
    } finally {
      setLoadingFinance(false);
    }
  };

  useEffect(() => {
    if (!adminUser) return;
    fetchFinanceData();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchFinanceData();
    }, 60000);
    return () => clearInterval(timer);
  }, [adminUser]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
          portal: 'yonetici'
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setLoginError(json.error || 'Giriş bilgileri hatalı.');
        return;
      }
      const userObj = json.data?.admin || json.data?.user || json.data || json.user;
      const isSuperAdmin =
        userObj?.roleId === 'role_super_admin' ||
        userObj?.role === 'Süper Yönetici' ||
        String(userObj?.email || '').toLowerCase() === 'admin' ||
        String(userObj?.email || '').toLowerCase() === 'admin@sandwichdiyari.com';

      if (!isSuperAdmin) {
        setLoginError('Bu panel yalnızca Süper Yönetici (/yonetici) hesapları içindir. Restoran paneli için /panel adresini kullanın.');
        return;
      }

      sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(userObj));
      localStorage.removeItem(ADMIN_SESSION_KEY);
      setAdminUser(userObj);
      setLoginPassword('');
    } catch {
      setLoginError('Sunucuya bağlanılamadı.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    fetch('/api/admin/login', { method: 'DELETE' }).catch(() => {});
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    localStorage.removeItem(ADMIN_SESSION_KEY);
    try {
      sessionStorage.removeItem(YONETICI_NAV_STORAGE_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete('tab');
      url.searchParams.delete('sub');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
    invalidateAdminUsersCache();
    setAdminUser(null);
  };

  const handleAddTransaction = async (e) => {
    e.preventDefault();
    if (!txAmount || Number(txAmount) <= 0 || !txDescription.trim()) {
      showToast('Lütfen geçerli bir tutar ve açıklama giriniz.', 'error');
      return;
    }
    setSavingTx(true);
    try {
      const res = await fetch('/api/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: txType,
          amount: Number(txAmount),
          category: txCategory,
          paymentSource: txPaymentSource,
          date: txDate,
          description: txDescription.trim(),
          createdBy: adminUser?.name || 'Yönetici'
        })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setTransactions((prev) => [json.data, ...prev]);
        setTxAmount('');
        setTxDescription('');
        showToast(json.message || 'Kasa işlemi kaydedildi.');
      } else {
        showToast(json.error || 'İşlem kaydedilemedi.', 'error');
      }
    } catch {
      showToast('Bağlantı hatası oluştu.', 'error');
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTransaction = async (id) => {
    if (!confirm('Bu kasa kaydını silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch(`/api/finance?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (json.success) {
        setTransactions((prev) => prev.filter((item) => String(item.id) !== String(id)));
        showToast('Kasa kaydı silindi.');
      } else {
        showToast(json.error || 'Kayıt silinemedi.', 'error');
      }
    } catch {
      showToast('Silme sırasında bağlantı hatası oluştu.', 'error');
    }
  };

  const toLocalDateKey = (isoOrDate) => {
    if (!isoOrDate) return '';
    if (typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate.trim())) {
      return isoOrDate.trim();
    }
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) {
      return String(isoOrDate).slice(0, 10);
    }
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${da}`;
  };

  const matchesDateRange = (isoOrDateStr) => {
    if (dateFilter === 'all') return true;
    const raw = toLocalDateKey(isoOrDateStr);
    if (!raw || raw.length < 10) return false;
    const target = new Date(`${raw}T00:00:00`);
    const todayStr = toLocalDateKey(new Date());
    if (dateFilter === 'today') return raw === todayStr;
    const diffDays = (new Date(`${todayStr}T00:00:00`) - target) / (1000 * 60 * 60 * 24);
    if (dateFilter === 'week') return diffDays >= 0 && diffDays <= 7;
    if (dateFilter === 'month') return diffDays >= 0 && diffDays <= 30;
    return true;
  };

  const financeSummary = useMemo(() => {
    const deliveredOrders = orders.filter(
      (o) => o.status === 'Teslim Edildi' && matchesDateRange(o.deliveredAt || o.createdAt)
    );
    const orderRevenueTotal = deliveredOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const cashOrdersRevenue = deliveredOrders
      .filter((o) => (o.paymentMethod || '').toLowerCase().includes('nakit'))
      .reduce((s, o) => s + (Number(o.total) || 0), 0);
    const cardOrdersRevenue = deliveredOrders
      .filter((o) => {
        const m = (o.paymentMethod || '').toLowerCase();
        return m.includes('kart') || m.includes('pos');
      })
      .reduce((s, o) => s + (Number(o.total) || 0), 0);

    // Katalog ürün haritası (görsel & kategori eşleştirmesi için)
    const catalogById = new Map();
    const catalogByName = new Map();
    if (Array.isArray(products)) {
      products.forEach((p) => {
        if (p?.id != null) catalogById.set(String(p.id), p);
        if (p?.name) catalogByName.set(String(p.name).trim().toLowerCase(), p);
      });
    }

    const parseOrderItems = (rawItems) => {
      if (Array.isArray(rawItems)) return rawItems;
      if (typeof rawItems === 'string') {
        try {
          const parsed = JSON.parse(rawItems);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    };

    const getCategoryLabel = (cat) => {
      switch (cat) {
        case 'menu':
          return 'Menü';
        case 'sandwich':
          return 'Sandviç';
        case 'snack':
          return 'Atıştırmalık';
        case 'drink':
          return 'İçecek';
        default:
          return 'Ürün';
      }
    };

    // Teslim edilen siparişlerde satılan ürünleri grupla
    const soldMap = new Map();
    const orderSaleMovements = [];

    deliveredOrders.forEach((o) => {
      const orderItems = parseOrderItems(o.items);
      const seenKeysInOrder = new Set();

      orderItems.forEach((item) => {
        const rawName = String(item?.name || 'Ürün').trim();
        const rawPid = item?.productId != null ? String(item.productId) : item?.id != null ? String(item.id) : '';
        const catalogMatch =
          (rawPid && catalogById.get(rawPid)) ||
          catalogByName.get(rawName.toLowerCase()) ||
          null;
        const mapKey = catalogMatch ? `p_${catalogMatch.id}` : `n_${rawName.toLowerCase()}`;
        const qty = Math.max(1, Number(item?.quantity || item?.qty || 1));
        const unitPrice = Number(item?.price || item?.unitPrice || catalogMatch?.price || 0);
        const lineRevenue = unitPrice * qty;

        if (!soldMap.has(mapKey)) {
          soldMap.set(mapKey, {
            key: mapKey,
            name: catalogMatch?.name || rawName,
            category: getCategoryLabel(catalogMatch?.category || item?.category),
            image: catalogMatch?.image || item?.image || '/images/hero_banner.jpg',
            quantity: 0,
            orderCount: 0,
            revenue: 0
          });
        }
        const stat = soldMap.get(mapKey);
        stat.quantity += qty;
        stat.revenue += lineRevenue;
        if (!seenKeysInOrder.has(mapKey)) {
          stat.orderCount += 1;
          seenKeysInOrder.add(mapKey);
        }
      });

      const orderTsRaw = o.deliveredAt || o.createdAt;
      const sortTs = new Date(orderTsRaw || 0).getTime() || 0;
      const pmLower = String(o.paymentMethod || '').toLowerCase();
      const isCard = pmLower.includes('kart') || pmLower.includes('pos');
      const itemsSummary = orderItems
        .map((it) => `${Math.max(1, Number(it?.quantity || it?.qty || 1))}x ${String(it?.name || 'Ürün').trim()}`)
        .join(', ');

      orderSaleMovements.push({
        id: `ord_${o.id || o.orderNumber}`,
        isOrderSale: true,
        orderNumber: o.orderNumber || o.id,
        customerName: o.customerName || 'Müşteri',
        type: 'in',
        amount: Number(o.total) || 0,
        category: 'Sipariş Satışı',
        description: itemsSummary || `Sipariş #${o.orderNumber || o.id}`,
        itemsList: orderItems.map((it) => ({
          name: String(it?.name || 'Ürün').trim(),
          quantity: Math.max(1, Number(it?.quantity || it?.qty || 1)),
          price: Number(it?.price || it?.unitPrice || 0)
        })),
        paymentSource: isCard ? 'Banka / POS' : 'Nakit Kasa',
        paymentMethod: o.paymentMethod || 'Kapıda Nakit',
        date: toLocalDateKey(orderTsRaw),
        sortTs
      });
    });

    const soldProducts = Array.from(soldMap.values()).sort(
      (a, b) => b.revenue - a.revenue || b.quantity - a.quantity
    );
    const totalSoldUnits = soldProducts.reduce((s, p) => s + p.quantity, 0);
    const soldProductsRevenue = soldProducts.reduce((s, p) => s + p.revenue, 0);

    const rangeTx = transactions.filter((t) => matchesDateRange(t.date || t.createdAt));
    const manualIn = rangeTx
      .filter((t) => t.type === 'in')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const manualOut = rangeTx
      .filter((t) => t.type === 'out')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const expenseCount = rangeTx.filter((t) => t.type === 'out').length;

    const totalIn = orderRevenueTotal + manualIn;
    const totalOut = manualOut;
    const netCash = totalIn - totalOut;

    const normalizedManualTx = rangeTx.map((t) => ({
      ...t,
      isOrderSale: false,
      sortTs: new Date(t.createdAt || (t.date ? `${t.date}T12:00:00` : 0)).getTime() || 0
    }));

    const combinedLedger = [...orderSaleMovements, ...normalizedManualTx].sort(
      (a, b) => b.sortTs - a.sortTs
    );

    const cleanSearch = String(ledgerSearch || '').trim().toLocaleLowerCase('tr-TR');

    const filteredTx = combinedLedger.filter((t) => {
      if (typeFilter === 'sales' && t.isOrderSale !== true) return false;
      if (typeFilter === 'in' && t.type !== 'in') return false;
      if (typeFilter === 'out' && t.type !== 'out') return false;

      if (cleanSearch) {
        const haystack = [
          t.description,
          t.customerName,
          t.orderNumber ? `#${t.orderNumber}` : '',
          t.orderNumber,
          t.category,
          t.paymentMethod,
          t.paymentSource,
          t.date,
          t.amount != null ? String(t.amount) : ''
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase('tr-TR');
        if (!haystack.includes(cleanSearch)) return false;
      }
      return true;
    });

    const ledgerTotalPages = Math.max(1, Math.ceil(filteredTx.length / LEDGER_PAGE_SIZE));
    const safeLedgerPage = Math.min(Math.max(1, ledgerPage), ledgerTotalPages);
    const ledgerStartIdx = (safeLedgerPage - 1) * LEDGER_PAGE_SIZE;
    const paginatedTx = filteredTx.slice(ledgerStartIdx, ledgerStartIdx + LEDGER_PAGE_SIZE);

    return {
      deliveredCount: deliveredOrders.length,
      orderRevenueTotal,
      cashOrdersRevenue,
      cardOrdersRevenue,
      manualIn,
      manualOut,
      expenseCount,
      totalIn,
      totalOut,
      netCash,
      soldProducts,
      totalSoldUnits,
      soldProductsRevenue,
      filteredTx,
      paginatedTx,
      ledgerTotalPages,
      safeLedgerPage,
      ledgerStartIdx
    };
  }, [orders, products, transactions, dateFilter, typeFilter, ledgerSearch, ledgerPage]);

  useEffect(() => {
    setLedgerPage(1);
  }, [dateFilter, typeFilter, ledgerSearch]);

  const overviewData = useMemo(() => {
    const now = new Date();
    const toLocalDateStr = (d) => {
      const yr = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      return `${yr}-${mo}-${da}`;
    };
    const todayStr = toLocalDateStr(now);

    const validOrders = orders.filter((o) => o.status !== 'İptal Edildi');
    const isSameDay = (iso, targetStr) => {
      if (!iso) return false;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10) === targetStr;
      return toLocalDateStr(d) === targetStr;
    };

    const todayOrders = validOrders.filter((o) => isSameDay(o.createdAt, todayStr));
    const deliveredTodayOrders = validOrders.filter(
      (o) => o.status === 'Teslim Edildi' && isSameDay(o.deliveredAt || o.createdAt, todayStr)
    );
    const onRoadOrders = validOrders.filter((o) => o.status === 'Yolda');
    const kitchenOrders = validOrders.filter(
      (o) => o.status === 'Yeni' || o.status === 'Görüntülendi' || o.status === 'Onaylandı' || o.status === 'Hazırlanıyor'
    );
    const dispatchedTodayCount = onRoadOrders.length + deliveredTodayOrders.length;
    const todayRevenue = deliveredTodayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

    // Kuryeler & anlık sipariş ilişkileri
    const courierMap = new Map();
    staffUsers.forEach((u) => {
      const perms = Array.isArray(u.permissions) ? u.permissions : [];
      const isCourier =
        u.roleId === 'role_courier' ||
        perms.includes('courier_delivery') ||
        (u.role || '').toLowerCase().includes('kurye');
      if (isCourier && u.name) {
        courierMap.set(u.name, {
          name: u.name,
          activeOrders: [],
          deliveredToday: [],
          deliveredTodayRevenue: 0
        });
      }
    });

    onRoadOrders.forEach((o) => {
      const cName = (o.courierName || '').trim();
      if (!cName) return;
      if (!courierMap.has(cName)) {
        courierMap.set(cName, {
          name: cName,
          activeOrders: [],
          deliveredToday: [],
          deliveredTodayRevenue: 0
        });
      }
      courierMap.get(cName).activeOrders.push(o);
    });

    deliveredTodayOrders.forEach((o) => {
      const cName = (o.deliveredBy || o.courierName || '').trim();
      if (!cName) return;
      if (!courierMap.has(cName)) {
        courierMap.set(cName, {
          name: cName,
          activeOrders: [],
          deliveredToday: [],
          deliveredTodayRevenue: 0
        });
      }
      const entry = courierMap.get(cName);
      entry.deliveredToday.push(o);
      entry.deliveredTodayRevenue += Number(o.total) || 0;
    });

    const couriers = Array.from(courierMap.values()).sort(
      (a, b) => b.activeOrders.length - a.activeOrders.length || b.deliveredToday.length - a.deliveredToday.length
    );
    const activeCouriersCount = couriers.filter((c) => c.activeOrders.length > 0).length;
    const unassignedOrders = validOrders.filter(
      (o) => (o.status === 'Yeni' || o.status === 'Hazırlanıyor' || o.status === 'Yolda') && !(o.courierName || '').trim()
    );

    // Grafiksel veriler: Günlük (Saatlik), Haftalık (7 gün), Aylık (30 gün)
    let chartBars = [];
    if (chartPeriod === 'daily') {
      const hours = Array.from({ length: 24 }, (_, h) => ({
        label: `${String(h).padStart(2, '0')}:00`,
        shortLabel: `${String(h).padStart(2, '0')}`,
        count: 0,
        delivered: 0,
        revenue: 0
      }));
      todayOrders.forEach((o) => {
        const d = new Date(o.createdAt);
        if (!Number.isNaN(d.getTime())) {
          const h = d.getHours();
          hours[h].count += 1;
          if (o.status === 'Teslim Edildi') {
            hours[h].delivered += 1;
            hours[h].revenue += Number(o.total) || 0;
          }
        }
      });
      // Aktif çalışma saatlerini (09:00-23:00) veya sipariş olan saatleri göster
      chartBars = hours.filter((h, idx) => (idx >= 9 && idx <= 23) || h.count > 0);
    } else {
      const daysCount = chartPeriod === 'weekly' ? 7 : 30;
      const dayNames = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
      const buckets = [];
      const bucketByKey = new Map();
      for (let i = daysCount - 1; i >= 0; i -= 1) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = toLocalDateStr(d);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const bar = {
          key,
          label: chartPeriod === 'weekly' ? `${dayNames[d.getDay()]} (${dd}.${mm})` : `${dd}.${mm}`,
          shortLabel: chartPeriod === 'weekly' ? dayNames[d.getDay()] : dd,
          count: 0,
          delivered: 0,
          revenue: 0
        };
        buckets.push(bar);
        bucketByKey.set(key, bar);
      }
      validOrders.forEach((o) => {
        const d = new Date(o.createdAt);
        const key = Number.isNaN(d.getTime()) ? String(o.createdAt || '').slice(0, 10) : toLocalDateStr(d);
        const bucket = bucketByKey.get(key);
        if (bucket) {
          bucket.count += 1;
          if (o.status === 'Teslim Edildi') {
            bucket.delivered += 1;
            bucket.revenue += Number(o.total) || 0;
          }
        }
      });
      chartBars = buckets;
    }

    const maxBarValue = Math.max(
      ...chartBars.map((b) => (chartMetric === 'revenue' ? b.revenue : b.count)),
      chartMetric === 'revenue' ? 100 : 4
    );
    const periodTotalOrders = chartBars.reduce((s, b) => s + b.count, 0);
    const periodDeliveredOrders = chartBars.reduce((s, b) => s + b.delivered, 0);
    const periodRevenue = chartBars.reduce((s, b) => s + b.revenue, 0);

    return {
      todayOrdersCount: todayOrders.length,
      dispatchedTodayCount,
      deliveredTodayCount: deliveredTodayOrders.length,
      onRoadOrdersCount: onRoadOrders.length,
      kitchenOrdersCount: kitchenOrders.length,
      todayRevenue,
      couriers,
      activeCouriersCount,
      unassignedOrders,
      chartBars,
      maxBarValue,
      periodTotalOrders,
      periodDeliveredOrders,
      periodRevenue
    };
  }, [orders, staffUsers, chartPeriod, chartMetric]);

  // ----------------------------------------------------
  // ÜRÜN & STOK ÖNGÖRÜLERİ (Üye Tercihleri & Tahmini Stok Bitişi)
  // ----------------------------------------------------
  const productInsights = useMemo(() => {
    const validOrders = Array.isArray(orders) ? orders.filter((o) => o.status !== 'İptal Edildi') : [];
    
    // Üye ve misafir metrikleri
    let memberOrdersCount = 0;
    let memberRevenue = 0;
    let guestOrdersCount = 0;
    let guestRevenue = 0;

    // Ürün bazında satış & üye tercih haritası
    const productStatsMap = new Map();

    // Katalogdaki ürünleri başlangıç haritasına yükle
    if (Array.isArray(products)) {
      products.forEach((p) => {
        productStatsMap.set(String(p.id), {
          id: String(p.id),
          name: p.name,
          category: p.category || 'menu',
          price: Number(p.price) || 0,
          stock: Number(p.stock) || 0,
          isAvailable: p.isAvailable !== false,
          image: p.image || '/images/hero_banner.jpg',
          totalQuantity: 0,
          memberQuantity: 0,
          totalRevenue: 0,
          orderCount: 0,
          memberOrderCount: 0
        });
      });
    }

    // Siparişleri analiz et
    validOrders.forEach((o) => {
      const noteText = String(o.orderNote || o.notes || '');
      const hasGuestMarker =
        Boolean(o.isGuest) ||
        noteText.includes('[MİSAFİR') ||
        noteText.includes('[ONAY TERCİHİ:') ||
        String(o.userEmail || '').toLowerCase().startsWith('guest_') ||
        String(o.userEmail || '').toLowerCase().startsWith('misafir_');
      const isMemberOrder = Boolean(
        !hasGuestMarker && (o.isMember || o.userId || o.userEmail)
      );
      const orderTotal = Number(o.total) || 0;

      if (isMemberOrder) {
        memberOrdersCount += 1;
        memberRevenue += orderTotal;
      } else {
        guestOrdersCount += 1;
        guestRevenue += orderTotal;
      }

      // items listesi parse
      let items = [];
      if (Array.isArray(o.items)) {
        items = o.items;
      } else if (typeof o.items === 'string') {
        try {
          items = JSON.parse(o.items);
        } catch {
          items = [];
        }
      }

      items.forEach((item) => {
        const pid = String(item.productId || item.id || item.name || '');
        const qty = Number(item.quantity || item.qty || 1);
        const itemPrice = Number(item.price || item.unitPrice || 0);
        const itemTotal = itemPrice * qty;

        let stat = productStatsMap.get(pid);
        if (!stat) {
          // İsim ile eşleştirme dene
          const matchedByExactName = Array.from(productStatsMap.values()).find(
            (p) => p.name.trim().toLowerCase() === String(item.name || '').trim().toLowerCase()
          );
          if (matchedByExactName) {
            stat = matchedByExactName;
          } else {
            stat = {
              id: pid || `item_${item.name}`,
              name: item.name || 'Özel Ürün',
              category: item.category || 'menu',
              price: itemPrice,
              stock: 25,
              isAvailable: true,
              image: item.image || '/images/hero_banner.jpg',
              totalQuantity: 0,
              memberQuantity: 0,
              totalRevenue: 0,
              orderCount: 0,
              memberOrderCount: 0
            };
            productStatsMap.set(stat.id, stat);
          }
        }

        stat.totalQuantity += qty;
        stat.totalRevenue += itemTotal;
        stat.orderCount += 1;
        if (isMemberOrder) {
          stat.memberQuantity += qty;
          stat.memberOrderCount += 1;
        }
      });
    });

    const allStats = Array.from(productStatsMap.values());

    // 1. ÜYELERİN EN ÇOK TERCİH ETTİĞİ ÜRÜNLER (TOP SELLERS)
    const topProducts = [...allStats]
      .filter((p) => p.totalQuantity > 0 || p.orderCount > 0)
      .sort((a, b) => b.totalQuantity - a.totalQuantity || b.totalRevenue - a.totalRevenue)
      .slice(0, 6)
      .map((p, idx) => {
        const memberRatio = p.totalQuantity > 0 ? Math.round((p.memberQuantity / p.totalQuantity) * 100) : 0;
        return {
          ...p,
          rank: idx + 1,
          memberRatio
        };
      });

    // 2. SATIŞ HIZINA GÖRE TAHMİNİ STOK BİTİŞİ (RUNOUT FORECAST)
    // Siparişlerin yayılım süresi (varsayılan 14 gün)
    const nowMs = Date.now();
    const oldestOrderMs = validOrders.length > 0
      ? new Date(validOrders[validOrders.length - 1]?.createdAt || nowMs).getTime()
      : nowMs - 7 * 24 * 60 * 60 * 1000;
    const daysSpan = Math.max(2, Math.min(30, Math.ceil((nowMs - oldestOrderMs) / (1000 * 60 * 60 * 24))));

    const stockRunouts = allStats
      .map((p) => {
        const currentStock = Math.max(0, Number(p.stock) || 0);
        // Günlük satış hızı
        const dailyRunRate = p.totalQuantity > 0 ? p.totalQuantity / daysSpan : 0.2;
        const daysLeft = currentStock > 0 ? currentStock / dailyRunRate : 0;

        let statusKey = 'safe';
        let statusLabel = 'Yeterli Stok';
        let statusBadge = 'bg-emerald-50 text-emerald-800 border-emerald-300';
        let barColor = 'bg-emerald-500';
        let estimatedText = `${Math.ceil(daysLeft)} gün yeterli`;

        if (currentStock <= 0 || !p.isAvailable) {
          statusKey = 'out_of_stock';
          statusLabel = 'Tükendi / Kapalı';
          statusBadge = 'bg-stone-100 text-stone-600 border-stone-300';
          barColor = 'bg-stone-400';
          estimatedText = 'Mutfakta stok yok';
        } else if (daysLeft <= 1.2 || currentStock <= 3) {
          statusKey = 'critical';
          statusLabel = 'Kritik: Bugün Biter';
          statusBadge = 'bg-rose-50 text-rose-700 border-rose-300 animate-pulse';
          barColor = 'bg-rose-600';
          estimatedText = '< 24 saat içinde tükenir';
        } else if (daysLeft <= 3.5) {
          statusKey = 'warning';
          statusLabel = 'Azalıyor: ~2-3 Gün';
          statusBadge = 'bg-amber-50 text-amber-800 border-amber-300';
          barColor = 'bg-amber-500';
          estimatedText = `~${Math.ceil(daysLeft)} günde biter`;
        } else if (daysLeft <= 7) {
          statusKey = 'moderate';
          statusLabel = 'İzlenmeli: ~1 Hafta';
          statusBadge = 'bg-sky-50 text-sky-800 border-sky-300';
          barColor = 'bg-sky-500';
          estimatedText = `~${Math.ceil(daysLeft)} gün yeterli`;
        }

        return {
          ...p,
          currentStock,
          dailyRunRate: dailyRunRate.toFixed(1),
          daysLeft: Math.round(daysLeft),
          statusKey,
          statusLabel,
          statusBadge,
          barColor,
          estimatedText
        };
      })
      .sort((a, b) => {
        const orderWeight = { out_of_stock: 1, critical: 2, warning: 3, moderate: 4, safe: 5 };
        return (orderWeight[a.statusKey] || 99) - (orderWeight[b.statusKey] || 99) || a.daysLeft - b.daysLeft;
      })
      .slice(0, 6);

    const totalValidOrders = memberOrdersCount + guestOrdersCount;
    const memberOrderRate = totalValidOrders > 0 ? Math.round((memberOrdersCount / totalValidOrders) * 100) : 0;
    const guestOrderRate = totalValidOrders > 0 ? 100 - memberOrderRate : 0;
    const memberAvgBasket = memberOrdersCount > 0 ? memberRevenue / memberOrdersCount : 0;
    const guestAvgBasket = guestOrdersCount > 0 ? guestRevenue / guestOrdersCount : 0;
    const overallAvgBasket = totalValidOrders > 0 ? (memberRevenue + guestRevenue) / totalValidOrders : 0;
    const totalSoldItemsCount = allStats.reduce((s, p) => s + p.totalQuantity, 0);
    const avgItemsPerOrder = totalValidOrders > 0 ? totalSoldItemsCount / totalValidOrders : 0;
    const dailyAvgItems = daysSpan > 0 ? totalSoldItemsCount / daysSpan : 0;

    return {
      topProducts,
      stockRunouts,
      memberOrderRate,
      guestOrderRate,
      memberOrdersCount,
      guestOrdersCount,
      totalValidOrders,
      memberRevenue,
      guestRevenue,
      memberAvgBasket,
      guestAvgBasket,
      overallAvgBasket,
      totalSoldItemsCount,
      avgItemsPerOrder,
      dailyAvgItems,
      daysSpan
    };
  }, [orders, products]);

  // ----------------------------------------------------
  // LOGIN SCREEN (/panel ile birebir aynı tasarım)
  // ----------------------------------------------------
  if (!adminUser) {
    return (
      <div className="relative min-h-screen overflow-hidden flex items-center justify-center p-4 font-poppins text-stone-800 bg-stone-950">
        {/* Blurlu Arka Plan Görseli */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-cover bg-center scale-110 blur-[7px] brightness-[0.72]"
          style={{ backgroundImage: "url('/images/reviews_showcase.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-stone-950/65 via-stone-900/45 to-amber-950/55"
        />

        <div className="relative z-10 w-full max-w-sm bg-white/95 backdrop-blur-md rounded-2xl border border-white/60 p-8 shadow-2xl shadow-black/35 space-y-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png?v=2"
                alt="Sandviç Diyarı Logo"
                className="h-9 w-auto object-contain drop-shadow-sm shrink-0"
              />
              <div>
                <h1 className="font-extrabold text-stone-900 text-base leading-tight">Sandviç Diyarı</h1>
                <span className="text-[11px] text-amber-700 font-bold block">Yönetici Merkezi Portalı</span>
              </div>
            </div>
          </div>

          {loginError && (
            <div className="bg-red-50 text-red-600 text-xs p-3 rounded-xl border border-red-100 flex items-center gap-2">
              <i className="fa-solid fa-circle-exclamation shrink-0"></i>
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-stone-500 uppercase mb-1">
                Kullanıcı Adı, E-Posta veya Telefon
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Kullanıcı adı, e-posta veya telefon"
                className="w-full bg-stone-50/90 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-amber-500 focus:bg-white font-medium transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-500 uppercase mb-1">
                Şifre
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-stone-50/90 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-amber-500 focus:bg-white font-medium transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-stone-900 hover:bg-black text-white text-xs font-semibold py-3 rounded-xl transition-colors cursor-pointer mt-2 shadow-md shadow-stone-900/20"
            >
              {loginLoading ? 'Giriş Yapılıyor...' : 'Yönetime Giriş Yap'}
            </button>
          </form>

          <div className="pt-2 border-t border-stone-200/70 flex items-center justify-between text-xs">
            <a href="/panel" className="text-stone-500 hover:text-stone-800 transition-colors font-medium">
              &larr; Operasyon Paneli
            </a>
            <a href="/" className="text-stone-500 hover:text-stone-800 transition-colors font-medium">
              Müşteri Sitesi &rarr;
            </a>
          </div>
        </div>
      </div>
    );
  }

  const fontSizeClass =
    adminSettings?.fontSize === 'large'
      ? 'text-sm [&_.text-xs]:text-[13px] [&_.text-\\[10px\\]]:text-xs [&_.text-\\[11px\\]]:text-xs'
      : '';

  return (
    <div className={`panel-themed-root min-h-screen bg-brand-50/40 text-stone-800 font-poppins flex flex-col md:flex-row transition-colors duration-200 ${fontSizeClass}`}>
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR (/panel ile birebir aynı temalı arayüz) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-white border-r border-brand-200/60 flex flex-col justify-between shrink-0 transition-all duration-300 ease-in-out md:sticky md:top-0 md:h-screen md:translate-x-0 md:z-auto overflow-hidden no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
          mobileSidebarOpen ? 'translate-x-0 w-72 shadow-2xl' : '-translate-x-full'
        } ${sidebarCollapsed ? 'md:w-20' : 'md:w-64'}`}
      >
        <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* Brand Header */}
          <div
            className={`h-14 sm:h-16 px-3.5 border-b border-brand-100 bg-brand-50/60 flex items-center ${
              sidebarCollapsed ? 'md:justify-center md:px-2 justify-between' : 'justify-between gap-2'
            }`}
          >
            <button
              type="button"
              onClick={sidebarCollapsed ? () => setSidebarCollapsed(false) : undefined}
              className={`flex items-center gap-2.5 min-w-0 text-left ${
                sidebarCollapsed ? 'md:justify-center md:cursor-pointer md:hover:scale-105 transition-transform' : 'cursor-default'
              }`}
              title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Sandviç Diyarı Yönetici Merkezi'}
            >
              <img
                src="/logo.png?v=2"
                alt="Sandviç Diyarı Logo"
                className="h-7 w-auto object-contain drop-shadow-xs shrink-0"
              />
              <div className={`min-w-0 ${sidebarCollapsed ? 'md:hidden block' : 'block'}`}>
                <h1 className="font-extrabold text-stone-900 text-sm leading-tight truncate">Sandviç Diyarı</h1>
                <span className="text-[10px] text-brand-600 font-bold block truncate">Yönetici Merkezi</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="md:hidden w-8 h-8 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-sm cursor-pointer shrink-0"
              aria-label="Menüyü Kapat"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>

          {/* Navigation Items (/panel ile uyumlu kompakt ve açılır-kapanır gruplar) */}
          <nav className={`p-2 space-y-1.5 ${sidebarCollapsed ? 'md:px-2' : ''}`}>
            {[
              {
                category: 'İşletme & Finans',
                collapsible: false,
                items: [
                  {
                    id: 'overview',
                    label: 'Genel Bakış & Ciro',
                    icon: 'fa-solid fa-chart-pie',
                    iconColor: 'text-emerald-600 bg-emerald-50 group-hover:bg-emerald-100/80',
                    badge: overviewData.onRoadOrdersCount > 0 ? `${overviewData.onRoadOrdersCount} Yolda` : null,
                    badgeColor: 'bg-amber-500 text-white animate-pulse',
                  },
                  {
                    id: 'finance',
                    label: 'Kasa & Giren-Çıkan',
                    icon: 'fa-solid fa-wallet',
                    iconColor: 'text-amber-600 bg-amber-50 group-hover:bg-amber-100/80',
                  },
                ],
              },
              {
                category: 'Yönetim & Sistem',
                collapsible: true,
                icon: 'fa-solid fa-gear',
                sectionIconColor: 'text-violet-600 bg-violet-50',
                items: [
                  {
                    id: 'users',
                    label: 'Kullanıcılar & Roller',
                    icon: 'fa-solid fa-user-shield',
                    iconColor: 'text-indigo-600 bg-indigo-50 group-hover:bg-indigo-100/80',
                    badge: staffUsers.length > 0 ? staffUsers.length : null,
                    badgeColor: 'bg-stone-100 text-stone-600',
                  },
                  {
                    id: 'logs',
                    label: 'İşlem Logları',
                    icon: 'fa-solid fa-clock-rotate-left',
                    iconColor: 'text-violet-600 bg-violet-50 group-hover:bg-violet-100/80',
                    badge: 'Canlı',
                    badgeColor: 'bg-indigo-50 text-indigo-700 font-bold',
                  },
                  {
                    id: 'site_content',
                    label: 'Vitrin & Sayfa Düzeni',
                    icon: 'fa-solid fa-paintbrush',
                    iconColor: 'text-pink-600 bg-pink-50 group-hover:bg-pink-100/80',
                  },
                  {
                    id: 'settings',
                    label: 'Sistem Ayarları',
                    icon: 'fa-solid fa-sliders',
                    iconColor: 'text-cyan-600 bg-cyan-50 group-hover:bg-cyan-100/80',
                  },
                ],
              },
            ].map((section, sIdx) => {
              const isCollapsible = section.collapsible === true;
              const isSectionOpen = !isCollapsible || Boolean(openMenuSections[section.category]);
              const hasActiveChild = section.items.some((item) => activeTab === item.id);

              return (
                <div key={section.category || sIdx} className="space-y-0.5">
                  {/* Kategori Başlığı: İşletme & Finans sabit açık, Yönetim & Sistem açılır-kapanır */}
                  {isCollapsible ? (
                    <button
                      type="button"
                      onClick={() => toggleMenuSection(section.category)}
                      aria-expanded={isSectionOpen}
                      className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
                        sidebarCollapsed ? 'md:hidden' : ''
                      } ${
                        hasActiveChild && !isSectionOpen
                          ? 'bg-brand-50/80 text-brand-700 hover:bg-brand-100/70'
                          : 'text-stone-500 hover:text-stone-800 hover:bg-stone-100/90'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {section.icon && (
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              section.sectionIconColor || 'text-stone-500 bg-stone-100'
                            }`}
                          >
                            <i className={`${section.icon} text-[10px]`}></i>
                          </span>
                        )}
                        <span className="text-[10px] font-bold uppercase tracking-wider truncate">
                          {section.category}
                        </span>
                      </span>
                      <i
                        className={`fa-solid fa-chevron-down text-[9.5px] transition-transform duration-200 ${
                          isSectionOpen ? 'rotate-180 text-stone-600' : 'text-stone-400'
                        }`}
                      ></i>
                    </button>
                  ) : (
                    <div className={`px-2 pt-1 pb-0.5 flex items-center justify-between ${sidebarCollapsed ? 'md:hidden' : ''}`}>
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-stone-400 select-none">
                        {section.category}
                      </span>
                    </div>
                  )}

                  {/* Daraltılmış Sidebar İnce Ayrım Çizgisi */}
                  {sIdx > 0 && sidebarCollapsed && (
                    <div className="hidden md:block my-1.5 mx-2 border-t border-stone-200/70" />
                  )}

                  {/* Menü Elemanları (Açılır/Kapanır Yumuşak Geçişli) */}
                  <div
                    className={
                      isCollapsible
                        ? `grid transition-all duration-200 ease-in-out ${
                            isSectionOpen
                              ? 'grid-rows-[1fr] opacity-100'
                              : `grid-rows-[0fr] opacity-0 ${sidebarCollapsed ? 'md:grid-rows-[1fr] md:opacity-100' : ''}`
                          }`
                        : ''
                    }
                  >
                    <div className={`${isCollapsible ? 'overflow-hidden' : ''} ${isCollapsible && !sidebarCollapsed ? 'pl-1.5' : ''} space-y-0.5`}>
                      {section.items.map((item) => {
                        const active = activeTab === item.id;
                        const isUrgentBadge = String(item.badgeColor || '').includes('animate-pulse');

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveTab(item.id);
                              setMobileSidebarOpen(false);
                            }}
                            title={item.label}
                            className={`w-full flex items-center ${
                              sidebarCollapsed
                                ? 'md:justify-center md:h-9 md:px-0 justify-between px-2.5 py-1.5'
                                : 'justify-between px-2.5 py-1.5'
                            } rounded-lg font-medium transition-all duration-150 cursor-pointer relative group ${
                              active
                                ? 'bg-brand-600 text-white font-semibold shadow-xs'
                                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                            }`}
                          >
                            <div className={`flex items-center ${sidebarCollapsed ? 'md:justify-center gap-2' : 'gap-2 min-w-0'}`}>
                              <span
                                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                                  active
                                    ? 'text-white bg-white/20'
                                    : item.iconColor || 'text-stone-600 bg-stone-100'
                                }`}
                              >
                                <i className={`${item.icon} ${sidebarCollapsed ? 'md:text-xs text-[11px]' : 'text-[11px]'}`}></i>
                              </span>
                              <span className={`truncate text-[11.5px] leading-tight ${sidebarCollapsed ? 'md:hidden inline' : ''}`}>{item.label}</span>
                            </div>

                            {item.badge != null && (
                              <span
                                className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${
                                  sidebarCollapsed ? 'md:hidden inline' : ''
                                } ${active && !isUrgentBadge ? 'bg-white/20 text-white' : item.badgeColor}`}
                              >
                                {item.badge}
                              </span>
                            )}

                            {sidebarCollapsed && item.badge != null && (
                              <span
                                className="hidden md:block absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white"
                                title={String(item.badge)}
                              ></span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Footer Controls */}
        <div className={`p-2 pb-3 border-t border-stone-100 space-y-1 ${sidebarCollapsed ? 'md:px-2 md:flex md:flex-col md:items-center' : ''}`}>
          <div className="space-y-1 w-full">
            <div className={`px-2 py-1 text-[10.5px] text-stone-400 truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>
              <div>
                Yetkili: <strong className="text-stone-700">{adminUser?.name || 'Yönetici'}</strong>
              </div>
              <span className="inline-block mt-0.5 text-[9.5px] font-bold text-brand-700 bg-brand-50 border border-brand-200/70 px-1.5 py-0.2 rounded-md">
                {adminUser?.role || 'Süper Yönetici'}
              </span>
            </div>

            <a
              href="/panel"
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-stone-700 bg-stone-100 hover:bg-stone-200 font-bold transition-colors ${
                sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
              }`}
              title="Operasyon Paneline Geç (/panel)"
            >
              <i className="fa-solid fa-kitchen-set text-[11px] w-4 text-center text-brand-600"></i>
              <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Operasyon Paneli (/panel)</span>
            </a>

            {isCourierEnabled && (
              <a
                href="/kurye"
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileSidebarOpen(false)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-amber-700 bg-amber-50/70 hover:bg-amber-100/80 font-bold transition-colors ${
                  sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
                }`}
                title="Kurye Panelini Aç"
              >
                <i className="fa-solid fa-motorcycle text-[11px] w-4 text-center text-amber-600"></i>
                <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Kurye Paneli (/kurye)</span>
              </a>
            )}

            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors ${
                sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
              }`}
              title="Müşteri Sitesi"
            >
              <i className="fa-solid fa-arrow-up-right-from-square text-[11px] w-4 text-center"></i>
              <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Müşteri Sitesini Aç</span>
            </a>

            <button
              type="button"
              onClick={handleLogout}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-rose-600 hover:bg-rose-50 font-semibold transition-colors cursor-pointer text-left ${
                sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
              }`}
              title="Çıkış Yap"
            >
              <i className="fa-solid fa-arrow-right-from-bracket text-[11px] w-4 text-center"></i>
              <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Oturumu Kapat</span>
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA (/panel ile aynı topbar & container) */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 min-h-14 sm:h-16 bg-white/95 backdrop-blur-xs border-t-[3px] border-t-brand-600 border-b border-brand-200/60 px-3 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-2.5 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden h-9 px-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-900 flex items-center gap-1.5 text-xs font-extrabold cursor-pointer shrink-0 shadow-2xs"
            >
              <i className="fa-solid fa-bars text-brand-600"></i>
              <span>Menü</span>
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200/80 text-brand-700 hover:text-brand-900 text-xs transition-all cursor-pointer shrink-0 active:scale-95 shadow-2xs"
              title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
              aria-label={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
            >
              <i className={`fa-solid ${sidebarCollapsed ? 'fa-angles-right' : 'fa-angles-left'}`}></i>
            </button>
            <h2 className="font-bold text-stone-800 text-sm sm:text-base truncate">
              {activeTab === 'overview' && 'Yönetim Genel Bakış'}
              {activeTab === 'finance' && 'Kasa & Giren-Çıkan Paralar'}
              {activeTab === 'users' && 'Kullanıcılar & Rol Modelleri Yönetimi'}
              {activeTab === 'logs' && 'Kullanıcı İşlem & Güvenlik Logları'}
              {activeTab === 'site_content' && 'Sayfa Düzenleri & Vitrin Stüdyosu'}
              {activeTab === 'settings' && 'Sistem & Panel Ayarları'}
            </h2>
          </div>

          {/* SAĞ TARAF: TÜM HIZLI ARAÇLAR + BİLDİRİM MERKEZİ */}
          <div className="flex items-center gap-2 shrink-0">
          {/* MASAÜSTÜ HIZLI ARAÇLAR */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {/* Süper Yönetici Kurye Modülü Aç / Kapat Butonu */}
            <button
              type="button"
              onClick={() => {
                const nextVal = !isCourierEnabled;
                const nextAdmin = { ...adminSettings, courierModuleEnabled: nextVal };
                setAdminSettings(nextAdmin);
                try {
                  localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(nextAdmin));
                  localStorage.setItem('sd_courier_module_enabled', String(nextVal));
                  window.dispatchEvent(new Event('storage'));
                  window.dispatchEvent(new CustomEvent('sd_courier_module_updated', { detail: { enabled: nextVal } }));
                } catch {}
                fetch('/api/admin/settings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ courierModuleEnabled: nextVal })
                }).catch(() => {});
                showToast(
                  nextVal
                    ? 'Kurye portalı açıldı! (/panel ve sistemde kurye görünür yapıldı)'
                    : 'Kurye portalı kapatıldı! (/panel ve arayüzden kurye tamamen gizlendi)',
                  nextVal ? 'success' : 'info'
                );
              }}
              title={isCourierEnabled ? 'Kurye Portalını Kapat (Gizle)' : 'Kurye Portalını Aç (Görünür Yap)'}
              className={`h-8 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                isCourierEnabled
                  ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-600'
              }`}
            >
              <i className={`fa-solid ${isCourierEnabled ? 'fa-motorcycle text-amber-600' : 'fa-eye-slash text-stone-400'}`}></i>
              <span>{isCourierEnabled ? 'Kurye: Açık' : 'Kurye: Kapalı'}</span>
            </button>

            {/* Doğrudan Arayüz Renk Paleti Seçici */}
            <ThemeColorPicker
              variant="dropdown"
              onThemeChanged={() => {
                showToast('Arayüz renk teması güncellendi! 🎨', 'success');
              }}
            />

            <button
              type="button"
              onClick={() => fetchFinanceData(true)}
              className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-xs cursor-pointer"
              title="Verileri Yenile"
            >
              <i className={`fa-solid fa-rotate-right ${loadingFinance ? 'animate-spin' : ''}`}></i>
            </button>
          </div>

          {/* BİLDİRİM MERKEZİ (STOK & SİSTEM UYARILARI) */}
          <AdminNotificationBell
              products={products}
              orderPause={adminSettings?.orderPause || { paused: adminSettings?.ordersPaused === true }}
              systemError={systemSyncError}
              onNavigateTab={(tab) => {
                if (tab === 'inventory') {
                  window.location.href = '/panel?tab=inventory';
                  return;
                }
                setActiveTab(tab);
                setMobileSidebarOpen(false);
              }}
              onOpenSettingsSubTab={(sub) => {
                setSelectedSettingsSubTab(sub);
                setActiveTab('settings');
                setMobileSidebarOpen(false);
              }}
              onRefreshInventory={() => fetchFinanceData(true)}
            />

          {/* SAĞ TARAF: MOBİL AÇILIR HIZLI ARAÇLAR MENÜSÜ */}
          <div className="md:hidden relative shrink-0">
            <button
              type="button"
              onClick={() => setMobileActionsOpen((v) => !v)}
              className={`h-9 px-3 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs active:scale-95 ${
                mobileActionsOpen
                  ? 'bg-stone-900 border-stone-900 text-white'
                  : 'bg-stone-100 hover:bg-stone-200/80 border-stone-200 text-stone-800'
              }`}
              aria-label="Hızlı Araçlar Menüsü"
            >
              <i className="fa-solid fa-sliders text-[11px]"></i>
              <span>Araçlar</span>
              <i className={`fa-solid fa-chevron-down text-[10px] transition-transform duration-200 ${mobileActionsOpen ? 'rotate-180' : ''}`}></i>
            </button>

            {mobileActionsOpen && (
              <>
                <div className="fixed inset-0 z-40 bg-black/15" onClick={() => setMobileActionsOpen(false)} />
                <div className="absolute right-0 top-full mt-2 z-50 w-68 max-w-[calc(100vw-1.5rem)] bg-white border border-stone-200 rounded-2xl shadow-2xl p-3 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextVal = !isCourierEnabled;
                      const nextAdmin = { ...adminSettings, courierModuleEnabled: nextVal };
                      setAdminSettings(nextAdmin);
                      try {
                        localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(nextAdmin));
                        localStorage.setItem('sd_courier_module_enabled', String(nextVal));
                        window.dispatchEvent(new Event('storage'));
                        window.dispatchEvent(new CustomEvent('sd_courier_module_updated', { detail: { enabled: nextVal } }));
                      } catch {}
                      fetch('/api/admin/settings', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ courierModuleEnabled: nextVal })
                      }).catch(() => {});
                      showToast(
                        nextVal
                          ? 'Kurye portalı açıldı!'
                          : 'Kurye portalı kapatıldı!',
                        nextVal ? 'success' : 'info'
                      );
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200/70 transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-bold text-stone-700 flex items-center gap-2">
                      <i className={`fa-solid ${isCourierEnabled ? 'fa-motorcycle text-amber-600' : 'fa-eye-slash text-stone-400'}`}></i>
                      <span>Kurye Portalı</span>
                    </span>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${isCourierEnabled ? 'bg-amber-100 text-amber-800' : 'bg-stone-200 text-stone-500'}`}>
                      {isCourierEnabled ? 'Açık' : 'Kapalı'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      fetchFinanceData(true);
                      setMobileActionsOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200/70 transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-bold text-stone-700 flex items-center gap-2">
                      <i className={`fa-solid fa-rotate-right text-stone-500 ${loadingFinance ? 'animate-spin' : ''}`}></i>
                      <span>Verileri Yenile</span>
                    </span>
                    <i className="fa-solid fa-chevron-right text-[10px] text-stone-400"></i>
                  </button>

                  <div className="pt-1.5 border-t border-stone-100">
                    <ThemeColorPicker
                      variant="inline"
                      onThemeChanged={() => {
                        showToast('Arayüz renk teması güncellendi! 🎨', 'success');
                      }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
          </div>
        </header>

        {/* TAB 0: GENEL BAKIŞ */}
        {activeTab === 'overview' && (
          <div className="p-3 sm:p-6 space-y-4 w-full min-w-0">
            {/* 1. Gün İçi Özet Şeridi */}
            <div className="bg-white rounded-2xl border border-stone-200 grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-stone-100">
              <div className="p-4">
                <span className="text-[11px] font-semibold text-stone-500 flex items-center justify-between">
                  <span>Bugünkü Site Ziyaretçisi</span>
                  <i className="fa-solid fa-users-viewfinder text-indigo-500 text-xs"></i>
                </span>
                <p className="text-2xl font-extrabold text-indigo-600 mt-0.5">
                  {visitorStats.todayCount}
                </p>
                <span className="text-[11px] text-stone-400">
                  7 Gün: {visitorStats.last7DaysCount} &bull; Toplam: {visitorStats.totalCount}
                </span>
              </div>

              <div className="p-4">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Gün İçi Giden Sipariş
                </span>
                <p className="text-2xl font-extrabold text-stone-900 mt-0.5">
                  {overviewData.dispatchedTodayCount}
                </p>
                <span className="text-[11px] text-stone-400">
                  {overviewData.onRoadOrdersCount} yolda &bull; {overviewData.deliveredTodayCount} teslim
                </span>
              </div>

              <div className="p-4">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Bugünkü Sipariş &amp; Ciro
                </span>
                <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">
                  ₺{overviewData.todayRevenue.toFixed(2)}
                </p>
                <span className="text-[11px] text-stone-400">
                  Toplam {overviewData.todayOrdersCount} sipariş
                </span>
              </div>

              {isCourierEnabled && (
                <div className="p-4">
                  <span className="text-[11px] font-semibold text-stone-500 block">
                    Aktif Kurye &amp; Yolda
                  </span>
                  <p className="text-2xl font-extrabold text-amber-600 mt-0.5">
                    {overviewData.activeCouriersCount} / {overviewData.couriers.length}
                  </p>
                  <span className="text-[11px] text-stone-400">
                    Sahada aktif kurye
                  </span>
                </div>
              )}

              <div className="p-4">
                <span className="text-[11px] font-semibold text-stone-500 block">
                  Mutfak / Bekleyen
                </span>
                <p className="text-2xl font-extrabold text-stone-900 mt-0.5">
                  {overviewData.kitchenOrdersCount}
                </p>
                <span className="text-[11px] text-stone-400">
                  {isCourierEnabled
                    ? `${overviewData.unassignedOrders.length} kurye atanmamış`
                    : 'Hazırlanan siparişler'}
                </span>
              </div>
            </div>

            {/* 2. Grafiksel Günlük / Haftalık / Aylık Veriler */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-stone-900">
                    Sipariş &amp; Ciro Grafiği
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    Dönem toplamı: <strong className="text-stone-700">{overviewData.periodTotalOrders}</strong> sipariş ({overviewData.periodDeliveredOrders} teslim) &bull;{' '}
                    <strong className="text-emerald-600">₺{overviewData.periodRevenue.toFixed(2)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
                    {[
                      { id: 'daily', label: 'Günlük' },
                      { id: 'weekly', label: 'Haftalık' },
                      { id: 'monthly', label: 'Aylık' }
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setChartPeriod(p.id);
                          setHoveredBar(null);
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          chartPeriod === p.id
                            ? 'bg-stone-900 text-white'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setChartMetric('count')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        chartMetric === 'count'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Adet
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMetric('revenue')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        chartMetric === 'revenue'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Ciro (₺)
                    </button>
                  </div>
                </div>
              </div>

              {/* Bar Chart */}
              <div className="relative pt-8 pb-2">
                {hoveredBar !== null && overviewData.chartBars[hoveredBar] && (
                  <div className="absolute top-0 left-0 z-10 pointer-events-none inline-flex items-center gap-2 bg-stone-900 text-white text-[11px] font-semibold px-3 py-1 rounded-lg shadow-xs">
                    <span>{overviewData.chartBars[hoveredBar].label}</span>
                    <span>&bull;</span>
                    <span>{overviewData.chartBars[hoveredBar].count} sipariş</span>
                    <span>&bull;</span>
                    <span className="text-emerald-400">
                      ₺{overviewData.chartBars[hoveredBar].revenue.toFixed(2)}
                    </span>
                  </div>
                )}

                <div className="flex items-end gap-1 sm:gap-1.5 h-44 border-b border-stone-200 pb-1">
                  {overviewData.chartBars.map((bar, idx) => {
                    const val = chartMetric === 'revenue' ? bar.revenue : bar.count;
                    const heightPct = val > 0 ? Math.max(8, Math.round((val / overviewData.maxBarValue) * 100)) : 3;
                    return (
                      <div
                        key={bar.label + idx}
                        onMouseEnter={() => setHoveredBar(idx)}
                        onMouseLeave={() => setHoveredBar(null)}
                        className="flex-1 h-full flex flex-col items-center justify-end group cursor-pointer min-w-0"
                      >
                        <div className="w-full flex items-end justify-center h-full">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full max-w-[26px] rounded-t-md transition-all ${
                              val > 0
                                ? chartMetric === 'revenue'
                                  ? 'bg-emerald-500 group-hover:bg-emerald-600'
                                  : 'bg-stone-800 group-hover:bg-amber-500'
                                : 'bg-stone-100'
                            }`}
                          ></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1 sm:gap-1.5 pt-1.5">
                  {overviewData.chartBars.map((bar, idx) => (
                    <span
                      key={bar.label + '_lbl_' + idx}
                      className={`flex-1 text-center text-[10px] text-stone-400 truncate ${
                        chartPeriod === 'monthly' && idx % 3 !== 0 ? 'hidden sm:block' : ''
                      }`}
                    >
                      {bar.shortLabel}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* 3. Üye Tercihleri ve Akıllı Stok Bitiş Tahmini Bilgi Panelleri (Yuvarlak Donut & Halka Grafikler) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Sol Panel: Üyelerin En Çok Tercih Ettiği Ürünler (İnteraktif Donut Grafik) */}
              <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-2xs flex flex-col">
                <div className="px-4 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center text-xs shrink-0">
                      <i className="fa-solid fa-fire"></i>
                    </span>
                    <div>
                      <h3 className="font-extrabold text-xs sm:text-sm text-stone-900 leading-tight">
                        Üyelerin En Çok Tercih Ettiği Ürünler
                      </h3>
                      <p className="text-[10px] text-stone-400">En çok satan lezzetler ve satış payı dağılımı</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-xl shrink-0">
                    %{productInsights.memberOrderRate} Üye Oranı
                  </span>
                </div>

                {productInsights.topProducts.length === 0 ? (
                  <div className="p-8 text-center text-stone-400 text-xs">
                    Henüz analiz edilecek sipariş verisi bulunmuyor.
                  </div>
                ) : (() => {
                  const donutPalette = [
                    { stroke: '#f59e0b', dot: 'bg-amber-500', ring: 'ring-amber-200', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
                    { stroke: '#10b981', dot: 'bg-emerald-500', ring: 'ring-emerald-200', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                    { stroke: '#6366f1', dot: 'bg-indigo-500', ring: 'ring-indigo-200', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
                    { stroke: '#f43f5e', dot: 'bg-rose-500', ring: 'ring-rose-200', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
                    { stroke: '#0ea5e9', dot: 'bg-sky-500', ring: 'ring-sky-200', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
                    { stroke: '#8b5cf6', dot: 'bg-violet-500', ring: 'ring-violet-200', badge: 'bg-violet-50 text-violet-800 border-violet-200' },
                  ];
                  const totalTopQty = productInsights.topProducts.reduce((s, x) => s + (Number(x.totalQuantity) || 0), 0) || 1;
                  const totalTopRevenue = productInsights.topProducts.reduce((s, x) => s + (Number(x.totalRevenue) || 0), 0);
                  const radius = 64;
                  const circumference = 2 * Math.PI * radius;
                  const segmentGap = productInsights.topProducts.length > 1 ? 4 : 0;
                  let accumulatedLen = 0;

                  const segments = productInsights.topProducts.map((p, idx) => {
                    const color = donutPalette[idx % donutPalette.length];
                    const fraction = (Number(p.totalQuantity) || 0) / totalTopQty;
                    const sharePct = Math.round(fraction * 100);
                    const rawArc = fraction * circumference;
                    const dashLen = Math.max(4, rawArc - segmentGap);
                    const dashOffset = -(accumulatedLen + segmentGap / 2);
                    accumulatedLen += rawArc;
                    return { ...p, color, sharePct, dashLen, dashOffset };
                  });

                  const activeSegment = segments.find((s) => s.id === hoveredTopProductId) || null;

                  return (
                    <div className="p-4 flex-1 flex flex-col gap-4">
                      {/* Üst Bölüm: Yuvarlak Donut Grafik + Hızlı Özet */}
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-5 bg-stone-50/70 border border-stone-100 rounded-2xl p-4">
                        <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
                          <svg viewBox="0 0 164 164" className="w-full h-full -rotate-90 drop-shadow-2xs">
                            <circle
                              cx="82"
                              cy="82"
                              r={radius}
                              fill="none"
                              stroke="#f5f5f4"
                              strokeWidth="16"
                            />
                            {segments.map((seg) => {
                              const isHovered = hoveredTopProductId === seg.id;
                              const isDimmed = hoveredTopProductId && !isHovered;
                              return (
                                <circle
                                  key={seg.id}
                                  cx="82"
                                  cy="82"
                                  r={radius}
                                  fill="none"
                                  stroke={seg.color.stroke}
                                  strokeWidth={isHovered ? 20 : 16}
                                  strokeDasharray={`${seg.dashLen} ${circumference}`}
                                  strokeDashoffset={seg.dashOffset}
                                  strokeLinecap={segments.length === 1 ? 'round' : 'butt'}
                                  opacity={isDimmed ? 0.3 : 1}
                                  className="transition-all duration-300 cursor-pointer"
                                  onMouseEnter={() => setHoveredTopProductId(seg.id)}
                                  onMouseLeave={() => setHoveredTopProductId(null)}
                                />
                              );
                            })}
                          </svg>

                          {/* Donut Orta Bilgi Alanı */}
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                            {activeSegment ? (
                              <>
                                <span
                                  className="text-2xl font-black leading-none"
                                  style={{ color: activeSegment.color.stroke }}
                                >
                                  %{activeSegment.sharePct}
                                </span>
                                <span className="text-[10px] font-bold text-stone-700 mt-1 max-w-[96px] truncate">
                                  {activeSegment.name}
                                </span>
                                <span className="text-[10px] font-extrabold text-emerald-600 mt-0.5">
                                  {activeSegment.totalQuantity} Adet &bull; ₺{activeSegment.totalRevenue.toFixed(0)}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="text-2xl font-black text-stone-900 leading-none">
                                  {totalTopQty}
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 mt-1">
                                  Satılan Adet
                                </span>
                                <span className="text-[11px] font-extrabold text-amber-600 mt-0.5">
                                  ₺{totalTopRevenue.toFixed(2)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Dilim Açıklama Özeti */}
                        <div className="flex-1 w-full space-y-2 min-w-0">
                          {segments.map((seg) => {
                            const isHovered = hoveredTopProductId === seg.id;
                            const miniR = 13;
                            const miniC = 2 * Math.PI * miniR;
                            const miniDash = (Math.min(100, Math.max(4, seg.sharePct)) / 100) * miniC;

                            return (
                              <div
                                key={seg.id}
                                onMouseEnter={() => setHoveredTopProductId(seg.id)}
                                onMouseLeave={() => setHoveredTopProductId(null)}
                                className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                                  isHovered
                                    ? 'bg-white border-stone-300 shadow-xs scale-[1.01]'
                                    : 'bg-white/70 border-stone-200/70 hover:bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="relative shrink-0">
                                    <span
                                      className={`absolute -top-1 -left-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black text-white shadow-2xs ring-2 ring-white ${seg.color.dot}`}
                                    >
                                      {seg.rank}
                                    </span>
                                    <div className={`w-9 h-9 rounded-full overflow-hidden bg-stone-100 ring-2 ${seg.color.ring}`}>
                                      <img src={seg.image} alt={seg.name} className="w-full h-full object-cover" />
                                    </div>
                                  </div>

                                  <div className="min-w-0">
                                    <span className="font-extrabold text-xs text-stone-900 block truncate">
                                      {seg.name}
                                    </span>
                                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                      <span className="text-[10px] font-bold text-stone-500">
                                        {seg.totalQuantity} Adet
                                      </span>
                                      <span className="text-stone-300 text-[10px]">&bull;</span>
                                      <span className="text-[10px] font-bold text-emerald-600">
                                        ₺{seg.totalRevenue.toFixed(2)}
                                      </span>
                                      <span className="text-[9px] font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded-full">
                                        %{seg.memberRatio} Üye
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Mini Yuvarlak Pay Halkası */}
                                <div className="relative w-9 h-9 shrink-0 flex items-center justify-center">
                                  <svg viewBox="0 0 34 34" className="w-full h-full -rotate-90">
                                    <circle cx="17" cy="17" r={miniR} fill="none" stroke="#f5f5f4" strokeWidth="3.5" />
                                    <circle
                                      cx="17"
                                      cy="17"
                                      r={miniR}
                                      fill="none"
                                      stroke={seg.color.stroke}
                                      strokeWidth="3.5"
                                      strokeDasharray={`${miniDash} ${miniC}`}
                                      strokeLinecap="round"
                                    />
                                  </svg>
                                  <span className="absolute text-[9px] font-black text-stone-800">
                                    %{seg.sharePct}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Sağ Panel: Satış Hızına Göre Tahmini Stok Bitişi (Yuvarlak Halka Göstergeler) */}
              <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-2xs flex flex-col">
                <div className="px-4 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center text-xs shrink-0">
                      <i className="fa-solid fa-hourglass-half"></i>
                    </span>
                    <div>
                      <h3 className="font-extrabold text-xs sm:text-sm text-stone-900 leading-tight">
                        Satış Hızına Göre Tahmini Stok Bitişi
                      </h3>
                      <p className="text-[10px] text-stone-400">Tüketim hızına göre yuvarlak stok doluluk ve tükenme öngörüsü</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                    Akıllı Tedarik
                  </span>
                </div>

                {productInsights.stockRunouts.length === 0 ? (
                  <div className="p-8 text-center text-stone-400 text-xs">
                    Stok takip verisi bulunmuyor.
                  </div>
                ) : (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 content-start">
                    {productInsights.stockRunouts.map((item) => {
                      const maxCap = 50;
                      const fillPct = item.currentStock <= 0
                        ? 0
                        : Math.min(100, Math.max(6, Math.round((item.currentStock / maxCap) * 100)));
                      const gaugeR = 25;
                      const gaugeC = 2 * Math.PI * gaugeR;
                      const gaugeDash = (fillPct / 100) * gaugeC;

                      const gaugeColors =
                        item.statusKey === 'critical'
                          ? { stroke: '#e11d48', track: '#ffe4e6', text: 'text-rose-700' }
                          : item.statusKey === 'warning'
                          ? { stroke: '#f59e0b', track: '#fef3c7', text: 'text-amber-700' }
                          : item.statusKey === 'moderate'
                          ? { stroke: '#0ea5e9', track: '#e0f2fe', text: 'text-sky-700' }
                          : item.statusKey === 'out_of_stock'
                          ? { stroke: '#a8a29e', track: '#e7e5e4', text: 'text-stone-500' }
                          : { stroke: '#10b981', track: '#d1fae5', text: 'text-emerald-700' };

                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-2xl border border-stone-200/80 bg-stone-50/60 hover:bg-white hover:border-stone-300 hover:shadow-xs transition-all flex items-center gap-3"
                        >
                          {/* Yuvarlak Stok Doluluk Halkası */}
                          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                            <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
                              <circle
                                cx="32"
                                cy="32"
                                r={gaugeR}
                                fill="none"
                                stroke={gaugeColors.track}
                                strokeWidth="6"
                              />
                              {fillPct > 0 && (
                                <circle
                                  cx="32"
                                  cy="32"
                                  r={gaugeR}
                                  fill="none"
                                  stroke={gaugeColors.stroke}
                                  strokeWidth="6"
                                  strokeDasharray={`${gaugeDash} ${gaugeC}`}
                                  strokeLinecap="round"
                                  className="transition-all duration-500"
                                />
                              )}
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                              <span className={`text-sm font-black ${gaugeColors.text}`}>
                                {item.currentStock}
                              </span>
                              <span className="text-[9px] font-bold text-stone-400 mt-0.5">
                                adet
                              </span>
                            </div>
                          </div>

                          {/* Ürün & Tüketim Detayı */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <span
                              className="font-extrabold text-xs text-stone-900 block truncate"
                              title={item.name}
                            >
                              {item.name}
                            </span>

                            <span className={`inline-block text-[9px] font-bold px-2 py-0.5 rounded-full border ${item.statusBadge}`}>
                              {item.statusLabel}
                            </span>

                            <div className="flex items-center justify-between gap-1 text-[10px] pt-0.5">
                              <span className="text-stone-400 truncate">
                                ~<strong className="text-stone-600">{item.dailyRunRate}</strong>/gün
                              </span>
                              <span className={`font-extrabold shrink-0 ${gaugeColors.text}`}>
                                {item.estimatedText}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 3B. Müşteri Sadakati & Sipariş Hacmi Analizi (Açık & İstatistiksel Panel) */}
            {(() => {
              const memberRate = productInsights.memberOrderRate;
              const guestRate = productInsights.guestOrderRate;
              const memberAvg = productInsights.memberAvgBasket;
              const guestAvg = productInsights.guestAvgBasket;
              const maxBasket = Math.max(memberAvg, guestAvg, 1);
              const memberBasketPct = memberAvg > 0 ? Math.max(8, Math.round((memberAvg / maxBasket) * 100)) : 0;
              const guestBasketPct = guestAvg > 0 ? Math.max(8, Math.round((guestAvg / maxBasket) * 100)) : 0;

              let basketDiffBadge = {
                text: 'Dengeli Dağılım',
                cls: 'bg-stone-100 text-stone-600 border-stone-200'
              };
              if (productInsights.memberOrdersCount === 0 && productInsights.guestOrdersCount > 0) {
                basketDiffBadge = {
                  text: 'Henüz üye siparişi yok',
                  cls: 'bg-sky-50 text-sky-700 border-sky-200'
                };
              } else if (productInsights.guestOrdersCount === 0 && productInsights.memberOrdersCount > 0) {
                basketDiffBadge = {
                  text: 'Tamamı üye siparişi',
                  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'
                };
              } else if (memberAvg > guestAvg && guestAvg > 0) {
                const diffPct = Math.round(((memberAvg - guestAvg) / guestAvg) * 100);
                basketDiffBadge = {
                  text: `Üyeler +%${diffPct}`,
                  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200'
                };
              } else if (guestAvg > memberAvg && memberAvg > 0) {
                const diffPct = Math.round(((guestAvg - memberAvg) / memberAvg) * 100);
                basketDiffBadge = {
                  text: `Misafir +%${diffPct}`,
                  cls: 'bg-sky-50 text-sky-700 border-sky-200'
                };
              }

              return (
                <div className="bg-white rounded-2xl border border-stone-200 shadow-2xs overflow-hidden">
                  <div className="px-4 py-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center text-xs shrink-0">
                        <i className="fa-solid fa-chart-column"></i>
                      </span>
                      <div>
                        <h3 className="font-extrabold text-xs sm:text-sm text-stone-900 leading-tight">
                          Müşteri Sadakati &amp; Sipariş Hacmi Analizi
                        </h3>
                        <p className="text-[10.5px] text-stone-400">
                          Üye ve misafir siparişlerinin oransal dağılımı, sepet ortalaması ve satış yoğunluğu
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-stone-600 bg-stone-100 border border-stone-200 px-2.5 py-1 rounded-full shrink-0">
                      {productInsights.totalValidOrders} Aktif Sipariş
                    </span>
                  </div>

                  <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    {/* Kart 1: Müşteri Sadakat Dağılımı */}
                    <div className="rounded-xl border border-stone-200/80 bg-stone-50/55 p-3.5 flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-stone-700 uppercase tracking-wide flex items-center gap-1.5">
                          <i className="fa-solid fa-award text-amber-500"></i>
                          <span>Müşteri Sadakat Oranı</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Üye / Misafir
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="bg-white rounded-lg border border-stone-200/75 px-3 py-2">
                          <span className="text-[10px] font-bold text-stone-400 block">Kayıtlı Üye</span>
                          <span className="text-lg font-black text-amber-600 leading-tight block mt-0.5">
                            %{memberRate}
                          </span>
                          <span className="text-[10px] font-semibold text-stone-500">
                            {productInsights.memberOrdersCount} sipariş
                          </span>
                        </div>
                        <div className="bg-white rounded-lg border border-stone-200/75 px-3 py-2">
                          <span className="text-[10px] font-bold text-stone-400 block">Misafir</span>
                          <span className="text-lg font-black text-slate-700 leading-tight block mt-0.5">
                            %{guestRate}
                          </span>
                          <span className="text-[10px] font-semibold text-stone-500">
                            {productInsights.guestOrdersCount} sipariş
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-2.5 w-full rounded-full bg-stone-200/80 overflow-hidden flex">
                          {memberRate > 0 && (
                            <div
                              style={{ width: `${memberRate}%` }}
                              className="h-full bg-amber-500 transition-all duration-500"
                              title={`Üye: %${memberRate}`}
                            />
                          )}
                          {guestRate > 0 && (
                            <div
                              style={{ width: `${guestRate}%` }}
                              className="h-full bg-slate-400 transition-all duration-500"
                              title={`Misafir: %${guestRate}`}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-stone-500 font-semibold">
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
                            Üye: ₺{Math.round(productInsights.memberRevenue).toLocaleString('tr-TR')}
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-slate-400 inline-block"></span>
                            Misafir: ₺{Math.round(productInsights.guestRevenue).toLocaleString('tr-TR')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Kart 2: Ortalama Sepet Karşılaştırması */}
                    <div className="rounded-xl border border-stone-200/80 bg-stone-50/55 p-3.5 flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-stone-700 uppercase tracking-wide flex items-center gap-1.5">
                          <i className="fa-solid fa-basket-shopping text-emerald-600"></i>
                          <span>Ortalama Sepet</span>
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${basketDiffBadge.cls}`}>
                          {basketDiffBadge.text}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-stone-600">Üye Sepet Ort.</span>
                            <span className="font-black text-emerald-700">
                              ₺{Math.round(memberAvg).toLocaleString('tr-TR')}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-stone-200/80 overflow-hidden">
                            <div
                              style={{ width: `${memberBasketPct}%` }}
                              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-stone-600">Misafir Sepet Ort.</span>
                            <span className="font-black text-sky-700">
                              ₺{Math.round(guestAvg).toLocaleString('tr-TR')}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-stone-200/80 overflow-hidden">
                            <div
                              style={{ width: `${guestBasketPct}%` }}
                              className="h-full rounded-full bg-sky-500 transition-all duration-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-stone-200/70 flex items-center justify-between text-[10.5px]">
                        <span className="text-stone-500 font-semibold">Genel Ortalama Sepet</span>
                        <span className="font-extrabold text-stone-900">
                          ₺{Math.round(productInsights.overallAvgBasket).toLocaleString('tr-TR')}
                        </span>
                      </div>
                    </div>

                    {/* Kart 3: Satış Hacmi & Sepet Yoğunluğu */}
                    <div className="rounded-xl border border-stone-200/80 bg-stone-50/55 p-3.5 flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-stone-700 uppercase tracking-wide flex items-center gap-1.5">
                          <i className="fa-solid fa-chart-line text-indigo-600"></i>
                          <span>Toplam Satış Hacmi</span>
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          Porsiyon / Adet
                        </span>
                      </div>

                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-black text-indigo-700 leading-none">
                          {productInsights.totalSoldItemsCount.toLocaleString('tr-TR')}
                        </span>
                        <span className="text-xs font-bold text-stone-500">
                          adet ürün hazırlandı
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-white rounded-lg border border-stone-200/75 px-2.5 py-2">
                          <span className="text-[10px] font-bold text-stone-400 block">Sipariş Başı Ürün</span>
                          <span className="text-sm font-black text-stone-800 block mt-0.5">
                            {productInsights.avgItemsPerOrder.toFixed(1)} <span className="text-[10px] font-semibold text-stone-400">adet</span>
                          </span>
                        </div>
                        <div className="bg-white rounded-lg border border-stone-200/75 px-2.5 py-2">
                          <span className="text-[10px] font-bold text-stone-400 block">Günlük Ort. Hız</span>
                          <span className="text-sm font-black text-indigo-700 block mt-0.5">
                            {productInsights.dailyAvgItems.toFixed(1)} <span className="text-[10px] font-semibold text-stone-400">/ gün</span>
                          </span>
                        </div>
                      </div>

                      <div className="text-[10px] text-stone-400 font-medium flex items-center gap-1">
                        <i className="fa-regular fa-clock text-[9px]"></i>
                        <span>Son {productInsights.daysSpan} günlük aktif sipariş hacmine göre</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 4. Anlık Kurye ve Sipariş İlişkileri (Kurye Modülü Açıkken Gösterilir) */}
            {isCourierEnabled && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
                  <h3 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <i className="fa-solid fa-motorcycle text-amber-500"></i>
                    <span>Anlık Kurye &amp; Sipariş İlişkisi</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-stone-400">
                    {overviewData.couriers.length} kurye
                  </span>
                </div>

                {overviewData.couriers.length === 0 ? (
                  <div className="p-8 text-center text-stone-400 text-xs">
                    Henüz kayıtlı kurye bulunmuyor.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100">
                    {overviewData.couriers.map((courier) => {
                      const isBusy = courier.activeOrders.length > 0;
                      return (
                        <div key={courier.name} className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isBusy ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                                }`}
                              ></span>
                              <span className="font-bold text-xs sm:text-sm text-stone-900 truncate">
                                {courier.name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isBusy
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-stone-100 text-stone-500'
                                }`}
                              >
                                {isBusy ? `${courier.activeOrders.length} Paket Yolda` : 'Müsait'}
                              </span>
                            </div>

                            <span className="text-[11px] font-semibold text-stone-500 shrink-0">
                              Bugün Teslim: <strong className="text-stone-800">{courier.deliveredToday.length}</strong> (₺{courier.deliveredTodayRevenue.toFixed(0)})
                            </span>
                          </div>

                          {isBusy && (
                            <div className="pl-4 space-y-1.5">
                              {courier.activeOrders.map((ord) => (
                                <div
                                  key={ord.id}
                                  className="bg-stone-50 border border-stone-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-stone-900">
                                      #{ord.orderNumber || ord.id}
                                    </span>
                                    <span className="text-stone-500 mx-1.5">&bull;</span>
                                    <span className="font-medium text-stone-700 truncate">
                                      {ord.customerName || 'Müşteri'}
                                    </span>
                                    {ord.address && (
                                      <p className="text-[11px] text-stone-400 truncate">
                                        {ord.address}
                                      </p>
                                    )}
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="font-bold text-stone-900 block">
                                      ₺{Number(ord.total || 0).toFixed(2)}
                                    </span>
                                    <span className="text-[10px] text-stone-400">
                                      {ord.paymentMethod || 'Nakit'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Atanmamış / Bekleyen Siparişler */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
                  <h3 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <i className="fa-solid fa-clock text-stone-400"></i>
                    <span>Kurye Bekleyen Siparişler</span>
                  </h3>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                    {overviewData.unassignedOrders.length}
                  </span>
                </div>

                {overviewData.unassignedOrders.length === 0 ? (
                  <div className="p-8 text-center text-stone-400 text-xs">
                    Kurye bekleyen sipariş yok.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100">
                    {overviewData.unassignedOrders.slice(0, 8).map((ord) => (
                      <div
                        key={ord.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-stone-900">
                              #{ord.orderNumber || ord.id}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                              {ord.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500 truncate mt-0.5">
                            {ord.customerName || 'Müşteri'} {ord.address ? `• ${ord.address}` : ''}
                          </p>
                        </div>
                        <span className="font-bold text-stone-900 shrink-0">
                          ₺{Number(ord.total || 0).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        )}

        {/* TAB 1: KASA & GİREN-ÇIKAN PARALAR */}
        {activeTab === 'finance' && (
          <div className="p-3 sm:p-6 space-y-4 w-full min-w-0">
            {/* Tarih Filtresi */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-stone-200">
                {[
                  { id: 'today', label: 'Bugün' },
                  { id: 'week', label: 'Son 7 Gün' },
                  { id: 'month', label: 'Son 30 Gün' },
                  { id: 'all', label: 'Tümü' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDateFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      dateFilter === f.id
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Minimal Özet Şeridi */}
            <div className="bg-white rounded-2xl border border-stone-200 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-stone-100">
              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold text-stone-500 block">Giren Para</span>
                  <p className="text-xl font-extrabold text-emerald-600 mt-0.5">
                    ₺{financeSummary.totalIn.toFixed(2)}
                  </p>
                  <span className="text-[11px] text-stone-400 block">
                    Sipariş: ₺{financeSummary.orderRevenueTotal.toFixed(2)} &bull; Ek: ₺{financeSummary.manualIn.toFixed(2)}
                  </span>
                  <span className="text-[11px] text-stone-400 block">
                    Nakit: ₺{financeSummary.cashOrdersRevenue.toFixed(2)} &bull; POS: ₺{financeSummary.cardOrdersRevenue.toFixed(2)}
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold text-stone-500 block">Çıkan Para</span>
                  <p className="text-xl font-extrabold text-rose-600 mt-0.5">
                    ₺{financeSummary.totalOut.toFixed(2)}
                  </p>
                  <span className="text-[11px] text-stone-400">
                    {financeSummary.expenseCount} gider kaydı
                  </span>
                </div>
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
              </div>

              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold text-stone-500 block">Net Kasa</span>
                  <p
                    className={`text-xl font-extrabold mt-0.5 ${
                      financeSummary.netCash >= 0 ? 'text-stone-900' : 'text-rose-600'
                    }`}
                  >
                    ₺{financeSummary.netCash.toFixed(2)}
                  </p>
                  <span className="text-[11px] text-stone-400">
                    {financeSummary.deliveredCount} teslim sipariş &bull; {financeSummary.totalSoldUnits} adet ürün
                  </span>
                </div>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    financeSummary.netCash >= 0 ? 'bg-stone-900' : 'bg-rose-500'
                  }`}
                ></span>
              </div>
            </div>

            {/* Satılan Ürünler Özeti (Teslim Edilen Siparişlere Göre) */}
            <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/70 flex items-center justify-center text-xs">
                    <i className="fa-solid fa-burger"></i>
                  </span>
                  <div>
                    <h3 className="font-bold text-sm text-stone-900 leading-tight">
                      Satılan Ürünler
                    </h3>
                    <span className="text-[11px] text-stone-400">
                      Seçili tarih aralığında teslim edilen siparişlerin ürün bazlı satış dökümü
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700">
                    {financeSummary.soldProducts.length} Çeşit
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/70">
                    {financeSummary.totalSoldUnits} Adet Satıldı
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                    +₺{financeSummary.orderRevenueTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {financeSummary.soldProducts.length === 0 ? (
                <div className="py-8 text-center text-stone-400 text-xs space-y-1.5">
                  <i className="fa-solid fa-box-open text-xl text-stone-300"></i>
                  <p>Seçili aralıkta teslim edilen sipariş ürünü bulunmuyor.</p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-stone-100 max-h-[340px] overflow-y-auto">
                    {financeSummary.soldProducts.map((prod) => {
                      const sharePct =
                        financeSummary.soldProductsRevenue > 0
                          ? Math.round((prod.revenue / financeSummary.soldProductsRevenue) * 100)
                          : 0;
                      return (
                        <div
                          key={prod.key}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <img
                              src={prod.image}
                              alt={prod.name}
                              className="w-9 h-9 rounded-xl object-cover bg-stone-100 border border-stone-200/80 shrink-0"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = '/images/hero_banner.jpg';
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                                  {prod.name}
                                </p>
                                <span className="hidden sm:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 shrink-0">
                                  {prod.category}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 mt-1">
                                <div className="w-24 sm:w-32 h-1.5 rounded-full bg-stone-100 overflow-hidden shrink-0">
                                  <div
                                    className="h-full rounded-full bg-emerald-500"
                                    style={{ width: `${Math.max(4, Math.min(100, sharePct))}%` }}
                                  />
                                </div>
                                <span className="text-[11px] text-stone-400">
                                  {prod.orderCount} sipariş &bull; %{sharePct} pay
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0 text-right">
                            <span className="px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/70 text-[11px] font-extrabold">
                              {prod.quantity} adet
                            </span>
                            <span className="font-extrabold text-xs sm:text-sm text-emerald-600 min-w-[78px]">
                              +₺{prod.revenue.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {Math.abs(financeSummary.soldProductsRevenue - financeSummary.orderRevenueTotal) >= 0.01 && (
                    <div className="px-4 py-2 bg-stone-50 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
                      <span>Kupon / indirim sonrası tahsil edilen net sipariş geliri</span>
                      <span className="font-bold text-stone-800">
                        ₺{financeSummary.orderRevenueTotal.toFixed(2)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Form + Liste */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4 bg-white p-4 rounded-2xl border border-stone-200 space-y-3.5">
                <h3 className="font-bold text-sm text-stone-900">Kasa Hareketi Ekle</h3>

                <div className="grid grid-cols-2 gap-1 bg-stone-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('out');
                      setTxCategory(EXPENSE_CATEGORIES[0]);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      txType === 'out'
                        ? 'bg-rose-600 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Çıkan (Gider)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('in');
                      setTxCategory(INCOME_CATEGORIES[0]);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      txType === 'in'
                        ? 'bg-emerald-600 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    Giren (Gelir)
                  </button>
                </div>

                <form onSubmit={handleAddTransaction} className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                        Tutar (₺) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={txAmount}
                        onChange={(e) => setTxAmount(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-stone-400"
                        placeholder="450.00"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                        Tarih
                      </label>
                      <input
                        type="date"
                        value={txDate}
                        onChange={(e) => setTxDate(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-stone-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                        Kategori
                      </label>
                      <select
                        value={txCategory}
                        onChange={(e) => setTxCategory(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-stone-400"
                      >
                        {(txType === 'out' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                        Kaynak
                      </label>
                      <select
                        value={txPaymentSource}
                        onChange={(e) => setTxPaymentSource(e.target.value)}
                        className="w-full bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-stone-400"
                      >
                        <option value="Nakit Kasa">Nakit Kasa</option>
                        <option value="Banka / POS">Banka / POS</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-500 mb-1">
                      Açıklama *
                    </label>
                    <input
                      type="text"
                      required
                      value={txDescription}
                      onChange={(e) => setTxDescription(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-stone-400"
                      placeholder="Örn: Kasap et alımı, kurye yakıtı..."
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingTx}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer ${
                      txType === 'out'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {savingTx
                      ? 'Kaydediliyor...'
                      : txType === 'out'
                      ? 'Gider Kaydet'
                      : 'Gelir Kaydet'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-8 bg-white rounded-2xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 border-b border-stone-100 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-stone-900">
                      Hareketler ({financeSummary.filteredTx.length})
                    </h3>

                    <div className="flex flex-wrap items-center gap-1 bg-stone-100 p-0.5 rounded-lg">
                      {[
                        { id: 'all', label: 'Tümü' },
                        { id: 'sales', label: 'Satışlar' },
                        { id: 'in', label: 'Giren' },
                        { id: 'out', label: 'Çıkan' }
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTypeFilter(t.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                            typeFilter === t.id
                              ? 'bg-white text-stone-900 shadow-2xs'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Hareket Arama Çubuğu */}
                  <div className="relative">
                    <i className="fa-solid fa-magnifying-glass text-stone-400 text-xs absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Sipariş no (#HK-1), müşteri adı, ürün, kategori veya açıklama ara..."
                      className="w-full bg-stone-50 focus:bg-white border border-stone-200 focus:border-stone-400 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-stone-800 placeholder:text-stone-400 focus:outline-none transition-colors"
                    />
                    {ledgerSearch && (
                      <button
                        type="button"
                        onClick={() => setLedgerSearch('')}
                        aria-label="Aramayı temizle"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-stone-200/80 hover:bg-stone-300 text-stone-600 flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>
                </div>

                {financeSummary.filteredTx.length === 0 ? (
                  <div className="py-10 text-center text-stone-400 text-xs space-y-2">
                    <i className="fa-solid fa-receipt text-xl text-stone-300"></i>
                    <p>
                      {ledgerSearch.trim()
                        ? `"${ledgerSearch.trim()}" aramasıyla eşleşen hareket bulunamadı.`
                        : 'Seçili aralıkta kasa hareketi bulunmuyor.'}
                    </p>
                    {ledgerSearch.trim() && (
                      <button
                        type="button"
                        onClick={() => setLedgerSearch('')}
                        className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold text-[11px] cursor-pointer transition-colors"
                      >
                        Aramayı Temizle
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-stone-100">
                      {financeSummary.paginatedTx.map((tx) => (
                        <div
                          key={tx.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${
                                tx.isOrderSale
                                  ? 'bg-amber-500'
                                  : tx.type === 'in'
                                  ? 'bg-emerald-500'
                                  : 'bg-rose-500'
                              }`}
                            ></span>
                            <div className="min-w-0">
                              {tx.isOrderSale ? (
                                <>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-stone-900 text-white">
                                      #{tx.orderNumber}
                                    </span>
                                    <span className="text-xs sm:text-sm font-bold text-stone-900">
                                      {tx.customerName}
                                    </span>
                                  </div>
                                  <p className="text-xs text-stone-600 font-medium mt-0.5 leading-snug">
                                    {tx.description}
                                  </p>
                                </>
                              ) : (
                                <p className="text-xs sm:text-sm font-semibold text-stone-900 truncate">
                                  {tx.description}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400 mt-0.5">
                                <span>{tx.category}</span>
                                <span>&bull;</span>
                                <span>{tx.isOrderSale ? tx.paymentMethod : tx.paymentSource}</span>
                                <span>&bull;</span>
                                <span>{tx.date}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span
                              className={`font-bold text-xs sm:text-sm ${
                                tx.type === 'in' ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {tx.type === 'in' ? '+' : '-'}₺{Number(tx.amount).toFixed(2)}
                            </span>
                            {tx.isOrderSale ? (
                              <span
                                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold"
                                title="Teslim edilen sipariş geliri"
                              >
                                Sipariş
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleDeleteTransaction(tx.id)}
                                className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Kaydı Sil"
                              >
                                <i className="fa-solid fa-trash-can text-xs"></i>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Sayfalama Alt Barı */}
                    <div className="px-4 py-2.5 bg-stone-50/70 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-stone-500 font-medium">
                        {financeSummary.ledgerStartIdx + 1}–
                        {Math.min(
                          financeSummary.ledgerStartIdx + financeSummary.paginatedTx.length,
                          financeSummary.filteredTx.length
                        )}{' '}
                        / {financeSummary.filteredTx.length} kayıt gösteriliyor
                      </span>

                      {financeSummary.ledgerTotalPages > 1 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={financeSummary.safeLedgerPage <= 1}
                            onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                            className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer transition-colors"
                          >
                            <i className="fa-solid fa-chevron-left text-[10px] mr-1"></i>
                            Önceki
                          </button>

                          {(() => {
                            const totalP = financeSummary.ledgerTotalPages;
                            const cur = financeSummary.safeLedgerPage;
                            const pages = [];
                            for (let i = 1; i <= totalP; i += 1) {
                              if (i === 1 || i === totalP || (i >= cur - 1 && i <= cur + 1)) {
                                pages.push(i);
                              } else if (pages[pages.length - 1] !== '...') {
                                pages.push('...');
                              }
                            }
                            return pages.map((p, idx) =>
                              p === '...' ? (
                                <span key={`dots-${idx}`} className="px-1.5 text-stone-400 font-bold">
                                  ...
                                </span>
                              ) : (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setLedgerPage(p)}
                                  className={`min-w-[28px] h-7 px-2 rounded-lg font-bold transition-colors cursor-pointer ${
                                    p === cur
                                      ? 'bg-stone-900 text-white'
                                      : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
                                  }`}
                                >
                                  {p}
                                </button>
                              )
                            );
                          })()}

                          <button
                            type="button"
                            disabled={financeSummary.safeLedgerPage >= financeSummary.ledgerTotalPages}
                            onClick={() =>
                              setLedgerPage((p) => Math.min(financeSummary.ledgerTotalPages, p + 1))
                            }
                            className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer transition-colors"
                          >
                            Sonraki
                            <i className="fa-solid fa-chevron-right text-[10px] ml-1"></i>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: KULLANICILAR & ROLLER */}
        {activeTab === 'users' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <UsersRolesTab adminUser={adminUser} onNotify={showToast} />
          </div>
        )}

        {/* TAB 2.5: İŞLEM LOGLARI */}
        {activeTab === 'logs' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <ActivityLogsTab showToast={showToast} currentAdmin={adminUser} />
          </div>
        )}

        {/* TAB 3: SAYFA DÜZENLERİ & VİTRİN */}
        {activeTab === 'site_content' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <SiteContentEditorTab
              initialSubTab={selectedSiteContentSubTab}
              onSubTabChange={setSelectedSiteContentSubTab}
            />
          </div>
        )}

        {/* TAB 4: TÜM SİSTEM AYARLARI (/panel'deki SettingsTab'ın tamamı) */}
        {activeTab === 'settings' && (
          <SettingsTab
            currentSettings={adminSettings}
            currentAdmin={adminUser}
            initialSubTab={selectedSettingsSubTab}
            onSubTabChange={setSelectedSettingsSubTab}
            showToast={showToast}
            onSaveSettings={(newSettings) => {
              setAdminSettings(newSettings);
              try {
                localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(newSettings));
              } catch {}
              showToast('Sistem ayarları başarıyla güncellendi.', 'success');
            }}
          />
        )}
      </div>

      {/* GLOBAL TOAST */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white flex items-center gap-2 ${
              toast.type === 'error' ? 'bg-rose-700' : 'bg-emerald-700'
            }`}
          >
            <i
              className={`fa-solid ${
                toast.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'
              }`}
            ></i>
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
