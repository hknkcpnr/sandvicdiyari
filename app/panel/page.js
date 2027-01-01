'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useSelector, useDispatch } from 'react-redux';
import { setProducts, addProduct, updateProduct, deleteProduct } from '@/store/slices/productSlice';
import { showMessageModal, setReviews, updateReviewStatus, removeReview } from '@/store/slices/uiSlice';
import MessageModal from '@/components/modals/MessageModal';
import KitchenPosBell, { playKitchenBellSound, speakProductPreview } from '@/components/admin/KitchenPosBell';
import ThemeColorPicker from '@/components/admin/ThemeColorPicker';
import { applyPanelTheme, clearPanelTheme, getSavedTheme } from '@/lib/themeColors';
import BlurredAmount from '@/components/admin/BlurredAmount';
import SettingsTab, { DEFAULT_ADMIN_SETTINGS } from '@/components/admin/SettingsTab';
import AdminPagination from '@/components/admin/AdminPagination';

const TabLoadingFallback = () => (
  <div className="p-8 text-center text-xs font-semibold text-stone-400">
    <i className="fa-solid fa-spinner fa-spin mr-2"></i>Modül yükleniyor...
  </div>
);

const OverviewDashboard = dynamic(() => import('@/components/admin/OverviewDashboard'), { ssr: false, loading: TabLoadingFallback });
const InventoryTab = dynamic(() => import('@/components/admin/InventoryTab'), { ssr: false, loading: TabLoadingFallback });
const UsersRolesTab = dynamic(() => import('@/components/admin/UsersRolesTab'), { ssr: false, loading: TabLoadingFallback });
const ActivityLogsTab = dynamic(() => import('@/components/admin/ActivityLogsTab'), { ssr: false, loading: TabLoadingFallback });
const SiteContentEditorTab = dynamic(() => import('@/components/admin/SiteContentEditorTab'), { ssr: false, loading: TabLoadingFallback });
const MembersTab = dynamic(() => import('@/components/admin/MembersTab'), { ssr: false, loading: TabLoadingFallback });
const OptionsManagementTab = dynamic(() => import('@/components/admin/OptionsManagementTab'), { ssr: false, loading: TabLoadingFallback });
import { buildWhatsAppOrderConfirmUrl } from '@/lib/phoneUtils';
import { getOrderPauseState } from '@/lib/orderPause';
import { parseDeliveryDistanceTag, parseRegionCheckTag } from '@/lib/deliveryPricing';
import { printThermalReceipt, generateReceiptHtml, formatReceiptDetailLines, resolveReceiptFontCss, resolveReceiptBaseFontSize } from '@/lib/thermalReceipt';
import { fetchAdminUsersCached, invalidateAdminUsersCache } from '@/lib/adminUsersCache';
import {
  getBrowserCache,
  setBrowserCache,
  invalidateBrowserCache,
  fetchWithBrowserCache,
  CACHE_TTL_MEDIUM,
  CACHE_TTL_LONG,
} from '@/lib/browserDataCache';
import {
  DEFAULT_MENU_COLA_EXTRA_PRICE,
  DEFAULT_MENU_DRINK_GROUPS,
  normalizeMenuColaExtraPrice,
  normalizeMenuDrinkGroups,
  normalizeProductMenuDrinks,
  getMenuSizeTier,
  getEffectiveMenuDrinks,
} from '@/lib/productOptionsDefaults';

// Status styling and Turkish badge helpers
const STATUS_CONFIG = {
  'Yeni': {
    label: 'Yeni Sipariş',
    bg: 'bg-red-100',
    text: 'text-red-800',
    border: 'border-red-300',
    dot: 'bg-red-600 animate-ping',
    cardBorder: 'border-red-300 border-l-4 border-l-red-600 bg-red-50/30',
    badgeBg: 'bg-red-600 text-white',
    icon: 'fa-solid fa-bell'
  },
  'Görüntülendi': {
    label: 'Görüntülendi',
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    border: 'border-amber-300',
    dot: 'bg-amber-500',
    cardBorder: 'border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/20',
    badgeBg: 'bg-amber-500 text-stone-950',
    icon: 'fa-solid fa-eye'
  },
  'Onaylandı': {
    label: 'Onaylandı',
    bg: 'bg-blue-100',
    text: 'text-blue-800',
    border: 'border-blue-300',
    dot: 'bg-blue-600',
    cardBorder: 'border-blue-200 border-l-4 border-l-blue-600 bg-blue-50/15',
    badgeBg: 'bg-blue-600 text-white',
    icon: 'fa-solid fa-thumbs-up'
  },
  'Hazırlanıyor': {
    label: 'Mutfakta Hazırlanıyor',
    bg: 'bg-orange-100',
    text: 'text-orange-800',
    border: 'border-orange-300',
    dot: 'bg-orange-500 animate-pulse',
    cardBorder: 'border-orange-200 border-l-4 border-l-orange-500 bg-orange-50/20',
    badgeBg: 'bg-orange-500 text-white',
    icon: 'fa-solid fa-fire-burner'
  },
  'Hazır': {
    label: 'Paketlendi / Hazır',
    bg: 'bg-purple-100',
    text: 'text-purple-800',
    border: 'border-purple-300',
    dot: 'bg-purple-600',
    cardBorder: 'border-purple-200 border-l-4 border-l-purple-600 bg-purple-50/15',
    badgeBg: 'bg-purple-600 text-white',
    icon: 'fa-solid fa-box-open'
  },
  'Kurye Teslim Aldı': {
    label: 'Kurye Teslim Aldı',
    bg: 'bg-indigo-100',
    text: 'text-indigo-800',
    border: 'border-indigo-300',
    dot: 'bg-indigo-600',
    cardBorder: 'border-indigo-200 border-l-4 border-l-indigo-600 bg-indigo-50/15',
    badgeBg: 'bg-indigo-600 text-white',
    icon: 'fa-solid fa-motorcycle'
  },
  'Yolda': {
    label: 'Kuryede (Yolda)',
    bg: 'bg-sky-100',
    text: 'text-sky-800',
    border: 'border-sky-300',
    dot: 'bg-sky-500 animate-pulse',
    cardBorder: 'border-sky-200 border-l-4 border-l-sky-500 bg-sky-50/20',
    badgeBg: 'bg-sky-600 text-white',
    icon: 'fa-solid fa-route'
  },
  'Teslim Edildi': {
    label: 'Teslim Edildi',
    bg: 'bg-emerald-100',
    text: 'text-emerald-800',
    border: 'border-emerald-300',
    dot: 'bg-emerald-600',
    cardBorder: 'border-emerald-200/80 border-l-4 border-l-emerald-500 bg-white',
    badgeBg: 'bg-emerald-600 text-white',
    icon: 'fa-solid fa-circle-check'
  },
  'İptal Edildi': {
    label: 'İptal Edildi',
    bg: 'bg-rose-100',
    text: 'text-rose-700',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
    cardBorder: 'border-stone-200 border-l-4 border-l-rose-400 bg-stone-50/70 opacity-80',
    badgeBg: 'bg-stone-500 text-white',
    icon: 'fa-solid fa-ban'
  },
};

function parseOrderApprovalInfo(rawNote) {
  const noteStr = String(rawNote || '');
  const upper = noteStr.toLocaleUpperCase('tr-TR');
  const isWhatsapp =
    upper.includes('WHATSAPP ONAY') || upper.includes('WHATSAPP İLE ONAY');
  const isPhone =
    upper.includes('ARANMAK İSTİYOR') || upper.includes('TELEFON ONAY');

  let approvalType = 'email';
  let approvalLabel = 'E-Posta Onayı';
  let approvalIcon = 'fa-solid fa-envelope-circle-check';
  let approvalClass = 'bg-sky-50 text-sky-700 border-sky-200/80';

  if (isWhatsapp) {
    approvalType = 'whatsapp';
    approvalLabel = 'WhatsApp Onayı';
    approvalIcon = 'fa-brands fa-whatsapp';
    approvalClass = 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
  } else if (isPhone) {
    approvalType = 'phone';
    approvalLabel = 'Telefon Onayı';
    approvalIcon = 'fa-solid fa-phone-volume';
    approvalClass = 'bg-blue-50 text-blue-700 border-blue-200/80';
  }

  const cleanedNote = noteStr
    .replace(/\[MİSAFİR[^\]]*\]/gi, '')
    .replace(/\[ONAY TERCİHİ:[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    approvalType,
    approvalLabel,
    approvalIcon,
    approvalClass,
    isWhatsapp,
    isPhone,
    cleanedNote,
  };
}

// Next allowed operational step (Sadeleştirilmiş 3 adımlı akış: Yeni -> Hazırlanıyor -> Yolda / Teslim Edildi)
function getNextStep(status, isCourierEnabled = true) {
  switch (status) {
    case 'Yeni':
    case 'Görüntülendi':
      return { nextStatus: 'Hazırlanıyor', label: 'Onayla ve Hazırla', icon: 'fa-solid fa-fire-burner', color: 'bg-orange-600 hover:bg-orange-700 text-white' };
    case 'Onaylandı':
    case 'Hazırlanıyor':
      if (!isCourierEnabled) {
        return { nextStatus: 'Teslim Edildi', label: 'Teslim Edildi Olarak İşaretle', icon: 'fa-solid fa-circle-check', color: 'bg-green-600 hover:bg-green-700 text-white' };
      }
      return { nextStatus: 'Yolda', label: 'Kuryeye Ver (Yolda)', icon: 'fa-solid fa-person-biking', color: 'bg-indigo-600 hover:bg-indigo-700 text-white' };
    case 'Hazır':
    case 'Kurye Teslim Aldı':
    case 'Yolda':
      return { nextStatus: 'Teslim Edildi', label: 'Teslim Edildi Olarak İşaretle', icon: 'fa-solid fa-circle-check', color: 'bg-green-600 hover:bg-green-700 text-white' };
    default:
      return null;
  }
}

// Elapsed time formatter
function formatElapsedTime(isoString) {
  if (!isoString) return '';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Az önce';
  if (diffMins < 60) return `${diffMins} dk önce`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} saat önce`;
  return `${Math.floor(diffHours / 24)} gün önce`;
}

// Üyelere özel canlı renk paletleri (Sipariş yönetiminde her üyeye farklı renk atanır)
const MEMBER_PALETTES = [
  { name: 'indigo', bg: 'bg-indigo-600', text: 'text-white', avatar: 'bg-indigo-600 text-white ring-indigo-200' },
  { name: 'emerald', bg: 'bg-emerald-600', text: 'text-white', avatar: 'bg-emerald-600 text-white ring-emerald-200' },
  { name: 'violet', bg: 'bg-violet-600', text: 'text-white', avatar: 'bg-violet-600 text-white ring-violet-200' },
  { name: 'amber', bg: 'bg-amber-600', text: 'text-white', avatar: 'bg-amber-600 text-white ring-amber-200' },
  { name: 'rose', bg: 'bg-rose-600', text: 'text-white', avatar: 'bg-rose-600 text-white ring-rose-200' },
  { name: 'sky', bg: 'bg-sky-600', text: 'text-white', avatar: 'bg-sky-600 text-white ring-sky-200' },
  { name: 'teal', bg: 'bg-teal-600', text: 'text-white', avatar: 'bg-teal-600 text-white ring-teal-200' },
  { name: 'fuchsia', bg: 'bg-fuchsia-600', text: 'text-white', avatar: 'bg-fuchsia-600 text-white ring-fuchsia-200' },
  { name: 'blue', bg: 'bg-blue-600', text: 'text-white', avatar: 'bg-blue-600 text-white ring-blue-200' },
  { name: 'orange', bg: 'bg-orange-600', text: 'text-white', avatar: 'bg-orange-600 text-white ring-orange-200' },
  { name: 'cyan', bg: 'bg-cyan-700', text: 'text-white', avatar: 'bg-cyan-700 text-white ring-cyan-200' },
  { name: 'purple', bg: 'bg-purple-600', text: 'text-white', avatar: 'bg-purple-600 text-white ring-purple-200' },
  { name: 'lime', bg: 'bg-lime-700', text: 'text-white', avatar: 'bg-lime-700 text-white ring-lime-200' },
  { name: 'pink', bg: 'bg-pink-600', text: 'text-white', avatar: 'bg-pink-600 text-white ring-pink-200' },
];

function getMemberPalette(nameOrKey = '') {
  const str = String(nameOrKey || 'Üye').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % MEMBER_PALETTES.length;
  return MEMBER_PALETTES[index];
}

// Dikey şeritte harflerin alt alta dizilmesini sağlayan kelime ayrıştırıcı
function getVerticalNameWords(name = '') {
  const parts = String(name || 'ÜYE').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return ['ÜYE'];
  if (parts.length === 1) return [parts[0].slice(0, 10).toUpperCase()];
  const totalLetters = parts.reduce((acc, p) => acc + p.length, 0);
  if (totalLetters <= 11) {
    return parts.map((p) => p.toUpperCase());
  }
  const first = parts[0].toUpperCase();
  const lastInitial = parts[parts.length - 1][0].toUpperCase() + '.';
  return [first.slice(0, 9), lastInitial];
}

const PANEL_NAV_STORAGE_KEY = 'sd_panel_nav_state';
const VALID_PANEL_TABS = [
  'overview',
  'orders',
  'products',
  'options',
  'inventory',
  'members',
  'reviews',
  'users',
  'logs',
  'site_content',
  'settings',
];
const VALID_SETTINGS_SUBTABS = ['appearance', 'delivery', 'site_content', 'sound', 'receipt', 'qr', 'seo', 'system'];
const VALID_SITE_CONTENT_SUBTABS = ['hero', 'campaigns', 'newMenus', 'features', 'reviews', 'story', 'contact'];

export default function AdminDashboardPage() {
  const dispatch = useDispatch();
  const { items: products } = useSelector((state) => state.product);
  const { reviews } = useSelector((state) => state.ui);

  // Authentication
  const [adminUser, setAdminUser] = useState(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Toast Bildirim Sistemi (Kullanıcı Bildirimleri & Başarı Mesajları)
  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3500);
  }, []);

  // Navigation & Sidebar Layout
  const [currentTab, setCurrentTab] = useState('overview'); // 'overview' | 'orders' | 'products' | 'reviews' | 'api' | 'settings' | 'site_content'
  const [navHydrated, setNavHydrated] = useState(false);
  // Kurye seçimi taslak durumu (seçim sonrası butonla onaylı atama için)
  const [courierDrafts, setCourierDrafts] = useState({});
  const [assigningCourierOrderId, setAssigningCourierOrderId] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [receiptPreviewHtml, setReceiptPreviewHtml] = useState('');
  const [siteEditorDrawerOpen, setSiteEditorDrawerOpen] = useState(false);
  const [siteEditorWide, setSiteEditorWide] = useState(false);
  const [selectedSiteContentSubTab, setSelectedSiteContentSubTab] = useState('hero');
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [selectedSettingsSubTab, setSelectedSettingsSubTab] = useState('appearance');
  // Canlı Operasyon haricindeki sol menü gruplarının açılır/kapanır durumu
  const [openMenuSections, setOpenMenuSections] = useState({
    'Menü & Mutfak': false,
    'Müşteri & İletişim': false,
    'Yönetim & Sistem': false,
  });

  const toggleMenuSection = useCallback((sectionKey) => {
    setOpenMenuSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  }, []);

  // Aktif sekme açılır-kapanır bir grubun içindeyse o grubu otomatik aç
  useEffect(() => {
    const tabToSection = {
      products: 'Menü & Mutfak',
      options: 'Menü & Mutfak',
      inventory: 'Menü & Mutfak',
      members: 'Müşteri & İletişim',
      reviews: 'Müşteri & İletişim',
      users: 'Yönetim & Sistem',
      logs: 'Yönetim & Sistem',
      site_content: 'Yönetim & Sistem',
      settings: 'Yönetim & Sistem',
    };
    const targetSection = tabToSection[currentTab];
    if (targetSection) {
      setOpenMenuSections((prev) => (prev[targetSection] ? prev : { ...prev, [targetSection]: true }));
    }
  }, [currentTab]);

  // Sayfa yenilendiğinde aktif sekme & alt sekmeyi URL + sessionStorage üzerinden koru
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get('tab');
      const urlSub = params.get('sub');
      const rawSaved = sessionStorage.getItem(PANEL_NAV_STORAGE_KEY);
      const saved = rawSaved ? JSON.parse(rawSaved) : {};

      const resolvedTab = VALID_PANEL_TABS.includes(urlTab)
        ? urlTab
        : VALID_PANEL_TABS.includes(saved?.tab)
        ? saved.tab
        : null;

      if (resolvedTab) {
        setCurrentTab(resolvedTab);
        if (resolvedTab === 'settings') {
          setSettingsExpanded(true);
        }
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
        PANEL_NAV_STORAGE_KEY,
        JSON.stringify({
          tab: currentTab,
          settingsSub: selectedSettingsSubTab,
          siteContentSub: selectedSiteContentSubTab,
        })
      );
      const url = new URL(window.location.href);
      url.searchParams.set('tab', currentTab);
      if (currentTab === 'settings' && selectedSettingsSubTab) {
        url.searchParams.set('sub', selectedSettingsSubTab);
      } else if (currentTab === 'site_content' && selectedSiteContentSubTab) {
        url.searchParams.set('sub', selectedSiteContentSubTab);
      } else {
        url.searchParams.delete('sub');
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
  }, [navHydrated, currentTab, selectedSettingsSubTab, selectedSiteContentSubTab]);

  // Sistem & Panel Ayarları (Yazı Boyutu, Ses, Fiş, Otomatik Yenileme)
  const [adminSettings, setAdminSettings] = useState({ ...DEFAULT_ADMIN_SETTINGS, courierModuleEnabled: false });
  const isCourierEnabled = adminSettings?.courierModuleEnabled === true;

  // Sipariş Alımını Geçici Durdurma (Yoğunluk / Mola)
  const [orderPause, setOrderPause] = useState({ paused: false });
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [pauseSaving, setPauseSaving] = useState(false);

  const refreshAdminSettings = useCallback(async (force = false) => {
    try {
      const res = await fetchWithBrowserCache('admin_settings', '/api/admin/settings', {
        force: force === true,
        maxAgeMs: 60000,
        persist: true,
        extract: (j) => j.data
      });
      if (res?.ok && res.data) {
        setOrderPause(getOrderPauseState(res.data));
        setAdminSettings((prev) => ({
          ...prev,
          ...(res.data.receiptFontFamily ? { receiptFontFamily: res.data.receiptFontFamily } : {}),
          ...(res.data.receiptFontSize !== undefined ? { receiptFontSize: Number(res.data.receiptFontSize) } : {}),
          ...(res.data.receiptPaperWidth ? { receiptPaperWidth: res.data.receiptPaperWidth } : {}),
          ...(res.data.receiptFooter !== undefined ? { receiptFooter: res.data.receiptFooter } : {}),
          ...(res.data.storeName !== undefined ? { storeName: res.data.storeName } : {}),
          ...(res.data.storePhone !== undefined ? { storePhone: res.data.storePhone } : {}),
          ...(res.data.storeAddress !== undefined ? { storeAddress: res.data.storeAddress } : {}),
          ...(typeof res.data.autoPrintOnApproval === 'boolean' ? { autoPrintOnApproval: res.data.autoPrintOnApproval } : {}),
          ...(res.data.receiptCopies !== undefined ? { receiptCopies: Number(res.data.receiptCopies) } : {}),
          ...(typeof res.data.showCustomerNoteOnReceipt === 'boolean' ? { showCustomerNoteOnReceipt: res.data.showCustomerNoteOnReceipt } : {}),
          ...(typeof res.data.showItemIngredientsOnReceipt === 'boolean' ? { showItemIngredientsOnReceipt: res.data.showItemIngredientsOnReceipt } : {}),
          courierModuleEnabled: res.data.courierModuleEnabled === true
        }));
      }
    } catch {}
  }, []);

  useEffect(() => {
    refreshAdminSettings(false);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshAdminSettings(true);
    }, 90000);
    return () => clearInterval(timer);
  }, [refreshAdminSettings]);

  const handleSetOrderPause = async (minutes) => {
    // minutes: null => devam ettir, 0 => süresiz durdur, >0 => belirli süre
    setPauseSaving(true);
    setPauseMenuOpen(false);
    const payload =
      minutes === null
        ? { ordersPaused: false }
        : {
            ordersPaused: true,
            ordersPausedUntil: minutes > 0 ? new Date(Date.now() + minutes * 60000).toISOString() : null,
            ordersPausedReason: 'Yoğunluk nedeniyle kısa bir süre sipariş alamıyoruz.'
          };
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const j = await res.json();
      if (!res.ok || !j?.success) throw new Error(j?.error || 'Kaydedilemedi');
      setOrderPause(getOrderPauseState(j.data));
      setBrowserCache('admin_settings', j.data, { persist: true });
      showToast(
        minutes === null
          ? 'Sipariş alımı tekrar açıldı.'
          : minutes > 0
          ? `Sipariş alımı ${minutes} dakika durduruldu.`
          : 'Sipariş alımı siz açana kadar durduruldu.',
        minutes === null ? 'success' : 'info'
      );
    } catch (err) {
      showToast(`Sipariş alımı ayarı kaydedilemedi: ${err.message}`, 'error');
    } finally {
      setPauseSaving(false);
    }
  };

  useEffect(() => {
    try {
      applyPanelTheme(getSavedTheme());
      const saved = localStorage.getItem('sandwich_admin_sidebar_collapsed');
      if (saved !== null) {
        setSidebarCollapsed(saved === 'true');
      }
      const savedSettings = localStorage.getItem('sandwich_admin_settings');
      if (savedSettings) {
        setAdminSettings({ ...DEFAULT_ADMIN_SETTINGS, ...JSON.parse(savedSettings) });
      }
      const sdCourier = localStorage.getItem('sd_courier_module_enabled');
      if (sdCourier !== null) {
        setAdminSettings((prev) => ({ ...prev, courierModuleEnabled: sdCourier === 'true' }));
      }
    } catch (e) {}

    const handleStorageChange = () => {
      try {
        applyPanelTheme(getSavedTheme());
        const fresh = localStorage.getItem('sandwich_admin_settings');
        if (fresh) {
          setAdminSettings({ ...DEFAULT_ADMIN_SETTINGS, ...JSON.parse(fresh) });
        }
        const sdCourier = localStorage.getItem('sd_courier_module_enabled');
        if (sdCourier !== null) {
          setAdminSettings((prev) => ({ ...prev, courierModuleEnabled: sdCourier === 'true' }));
        }
      } catch (e) {}
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('sd_courier_module_updated', handleStorageChange);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('sd_courier_module_updated', handleStorageChange);
      clearPanelTheme();
    };
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sandwich_admin_sidebar_collapsed', String(next));
      } catch (e) {}
      return next;
    });
  };

  // Orders State
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Dinamik Kurye Listesi (Admin kullanıcıları & rolleri ile canlı senkronize)
  const [courierOptions, setCourierOptions] = useState([
    'Kurye 1 (Ali)',
    'Kurye 2 (Mehmet)',
    'Kurye 3 (Hasan)',
    'Dış Kurye'
  ]);

  const loadCouriers = useCallback(async (force = false) => {
    try {
      const json = await fetchAdminUsersCached({ force, scope: 'staff' });
      if (!json?.success) return;
      const payload = json?.data || {};
      const adminUsers = Array.isArray(payload.adminUsers) ? payload.adminUsers : [];
      const roles = Array.isArray(payload.roles) ? payload.roles : [];

      const couriers = adminUsers.filter((u) => {
        if (u.isActive === false) return false;
        const matchedRole = roles.find((r) => r.id === u.roleId || r.code === u.roleId) || {};
        const roleName = String(u.roleName || u.role || matchedRole.name || matchedRole.code || '').toLowerCase();
        const roleId = String(u.roleId || '').toLowerCase();
        const userName = String(u.name || '').toLowerCase();
        const perms = Array.isArray(u.permissions)
          ? u.permissions
          : Array.isArray(matchedRole.permissions)
          ? matchedRole.permissions
          : [];

        return (
          roleId.includes('courier') ||
          roleId.includes('kurye') ||
          roleName.includes('kurye') ||
          roleName.includes('courier') ||
          userName.includes('kurye') ||
          perms.includes('courier_delivery')
        );
      });

      // Sipariş silme yetkisine sahip aktif yöneticileri ve restoran müdürlerini filtrele
      const managers = adminUsers
        .filter((u) => {
          if (u.isActive === false) return false;
          const matchedRole = roles.find((r) => r.id === u.roleId || r.code === u.roleId) || {};
          const roleId = String(u.roleId || '').toLowerCase();
          const roleName = String(u.roleName || u.role || matchedRole.name || '').toLowerCase();
          const isSuper = roleId === 'role_super_admin' || roleName.includes('süper') || String(u.email || '').toLowerCase() === 'admin';
          const perms = Array.isArray(u.permissions)
            ? u.permissions
            : Array.isArray(matchedRole.permissions)
            ? matchedRole.permissions
            : [];
          return isSuper || perms.includes('delete_order');
        })
        .map((u) => {
          const matchedRole = roles.find((r) => r.id === u.roleId || r.code === u.roleId) || {};
          const isSuper = u.roleId === 'role_super_admin' || String(u.email || '').toLowerCase() === 'admin';
          return {
            id: u.id,
            name: u.name || u.email,
            email: u.email,
            roleName: isSuper ? 'Süper Yönetici' : (matchedRole.name || u.roleName || 'Restoran Müdürü'),
          };
        });
      setSupervisors(managers);

      const realNames = couriers.map((c) => c.name?.trim()).filter(Boolean);

      if (realNames.length > 0) {
        // Gerçek kullanıcı kuryeleri mevcutsa, statik hazır kuryeler yerine doğrudan gerçek personelleri göster
        setCourierOptions(Array.from(new Set([...realNames, 'Dış Kurye'])));
      } else {
        // Sistemde henüz kayıtlı kurye yoksa varsayılan hazır seçenekleri göster
        setCourierOptions(['Kurye 1 (Ali)', 'Kurye 2 (Mehmet)', 'Kurye 3 (Hasan)', 'Dış Kurye']);
      }
    } catch (e) {
      console.warn('Dinamik kurye listesi alınamadı:', e);
    }
  }, []);

  useEffect(() => {
    loadCouriers();

    const handleUsersUpdated = () => {
      loadCouriers(false);
    };

    const handleStorage = (e) => {
      if (e.key === 'sandwich_users_updated') {
        invalidateAdminUsersCache();
        loadCouriers(true);
      }
    };

    window.addEventListener('sandwich_users_updated', handleUsersUpdated);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('sandwich_users_updated', handleUsersUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadCouriers]);
  const knownOrderIdsRef = useRef(new Set());
  const ordersInitializedRef = useRef(false);

  // Filters & Search
  const [orderStageFilter, setOrderStageFilter] = useState('all'); // 'all' | 'kitchen' | 'courier' | 'completed' | 'cancelled'
  const [orderSearch, setOrderSearch] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('all');

  useEffect(() => {
    if (!isCourierEnabled && orderStageFilter === 'courier') {
      setOrderStageFilter('all');
    }
  }, [isCourierEnabled, orderStageFilter]);

  // Modals
  const [detailOrder, setDetailOrder] = useState(null);
  const [cancelModalOrder, setCancelModalOrder] = useState(null);
  const [cancelReason, setCancelReason] = useState('Müşteri talebi');
  const [customCancelReason, setCustomCancelReason] = useState('');
  const [deleteModalOrder, setDeleteModalOrder] = useState(null);
  const [deleteAdminPassword, setDeleteAdminPassword] = useState('');
  const [deleteSupervisorEmail, setDeleteSupervisorEmail] = useState('');
  const [supervisors, setSupervisors] = useState([]);
  const [deleteRestoreStock, setDeleteRestoreStock] = useState(true);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [deleteOrderError, setDeleteOrderError] = useState('');
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  // Product Form State with Image Upload & Presets
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('menu');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodIngredients, setProdIngredients] = useState([]);
  const [ingredientInput, setIngredientInput] = useState('');
  const [prodSandwichIngredients, setProdSandwichIngredients] = useState([]);
  const [sandwichIngredientInput, setSandwichIngredientInput] = useState('');
  const [prodBadge, setProdBadge] = useState('Yeni Çıktı');
  const [prodStock, setProdStock] = useState('25');
  const [prodIsAvailable, setProdIsAvailable] = useState(true);
  const [prodImageUrl, setProdImageUrl] = useState('/images/hero_banner.jpg');
  const [prodImageZoom, setProdImageZoom] = useState(100);
  const [prodImageFit, setProdImageFit] = useState('auto'); // 'auto' | 'contain' | 'cover'
  const [prodAudioUrl, setProdAudioUrl] = useState('');
  const [prodAudioFileName, setProdAudioFileName] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [imageInputMode, setImageInputMode] = useState('upload'); // 'upload' | 'presets' | 'url'
  const [dragActive, setDragActive] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [menuColaExtraPrice, setMenuColaExtraPrice] = useState(DEFAULT_MENU_COLA_EXTRA_PRICE);
  const [menuColaPriceInput, setMenuColaPriceInput] = useState(String(DEFAULT_MENU_COLA_EXTRA_PRICE));
  const [savingColaPrice, setSavingColaPrice] = useState(false);
  const [menuDrinkGroups, setMenuDrinkGroups] = useState(DEFAULT_MENU_DRINK_GROUPS);
  const [productMenuDrinks, setProductMenuDrinks] = useState({});
  const [prodMenuDrinks, setProdMenuDrinks] = useState([]);
  const [prodMenuDrinksCustomized, setProdMenuDrinksCustomized] = useState(false);
  const [newModalDrinkName, setNewModalDrinkName] = useState('');
  const [newModalDrinkPrice, setNewModalDrinkPrice] = useState('0');
  const [savingModalDrinks, setSavingModalDrinks] = useState(false);
  const fileInputRef = useRef(null);
  const prodAudioInputRef = useRef(null);

  const handleProductAudioSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      !file.type.startsWith('audio/') &&
      !file.type.startsWith('video/') &&
      !/\.(mp3|wav|ogg|m4a|aac|mp4|webm)$/i.test(file.name)
    ) {
      showToast('Lütfen geçerli bir ses dosyası (.mp3, .wav, .ogg, .m4a) seçin.', 'error');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      showToast('Ses dosyası en fazla 3.5 MB olabilir.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl.startsWith('data:')) {
        setProdAudioUrl(dataUrl);
        setProdAudioFileName(file.name);
        speakProductPreview(prodName || file.name, dataUrl, 0.9);
        showToast(`"${file.name}" ürün sesi olarak eklendi! 🔊`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const COMMON_INGREDIENT_TAGS = [
    'Sosis',
    'Sucuk',
    'Salam',
    'Kaşar Peyniri',
    'Domates',
    'Kornişon Turşu',
    'Marul',
    'Ketçap',
    'Mayonez',
    'Rus Salatası',
    'Patates Kızartması',
    'Kasap Köfte',
    'Tavuk',
    'Cheddar',
    'Karamelize Soğan',
  ];

  const extractInitialIngredients = (product) => {
    if (!product) return [];
    if (Array.isArray(product.ingredients) && product.ingredients.length > 0) {
      return product.ingredients
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (Array.isArray(product.options) && product.options.length > 0) {
      const stringOpts = product.options
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean);
      if (stringOpts.length > 0) return stringOpts;
    }
    const rawDesc = String(product.description || product.desc || '').trim();
    if (!rawDesc) return [];
    const cleaned = rawDesc
      .replace(/\.+$/, '')
      .replace(/^.*ekmeğinde\s+/i, '')
      .replace(/\s+ziyafeti$/i, '');
    return cleaned
      .split(/(?:,|\+|\s+ve\s+)/i)
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && p.length <= 50)
      .map((p) => p.charAt(0).toLocaleUpperCase('tr-TR') + p.slice(1));
  };

  const extractInitialSandwichIngredients = (product) => {
    if (!product) return [];
    if (Array.isArray(product.sandwichIngredients) && product.sandwichIngredients.length > 0) {
      return product.sandwichIngredients
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (Array.isArray(product.options)) {
      const savedEntry = product.options.find(
        (o) => o && typeof o === 'object' && o.type === 'sandwich_ingredients' && Array.isArray(o.items)
      );
      if (savedEntry && savedEntry.items.length > 0) {
        return savedEntry.items
          .filter((s) => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const nameLower = String(product.name || '').toLocaleLowerCase('tr-TR');
    const descLower = String(product.description || product.desc || '').toLocaleLowerCase('tr-TR');
    const combined = `${nameLower} ${descLower}`;

    if (Array.isArray(products) && products.length > 0) {
      const matchedSandwich =
        products.find((p) => {
          if (!p || p.category !== 'sandwich') return false;
          const sName = String(p.name || '').trim().toLocaleLowerCase('tr-TR');
          return sName.length >= 4 && nameLower.includes(sName);
        }) ||
        products.find((p) => {
          if (!p || p.category !== 'sandwich') return false;
          const sName = String(p.name || '').trim().toLocaleLowerCase('tr-TR');
          return sName.length >= 4 && !combined.includes('veya') && combined.includes(sName);
        });
      if (matchedSandwich) {
        const fromSandwich = extractInitialIngredients(matchedSandwich);
        if (fromSandwich.length > 0) return fromSandwich;
      }
    }

    if (combined.includes('karışık') || combined.includes('karisik') || combined.includes('kumru')) {
      return ['Sosis', 'Salam', 'Sucuk', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Kornişon Turşu'];
    }
    if (combined.includes('burger') || combined.includes('hamburger') || combined.includes('cheeseburger')) {
      return ['Burger Köftesi', 'Kaşar', 'Domates', 'Marul', 'Kornişon Turşu', 'Ketçap', 'Mayonez'];
    }
    if (combined.includes('köfte') || combined.includes('kofte')) {
      return ['Kasap Köfte', 'Domates', 'Marul', 'Soğan', 'Ketçap', 'Mayonez', 'Turşu'];
    }
    if (combined.includes('tavuk')) {
      return ['Izgara Tavuk', 'Domates', 'Marul', 'Kornişon Turşu', 'Ketçap', 'Mayonez'];
    }
    if (combined.includes('sucuk')) {
      return ['Sucuk', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Turşu'];
    }
    if (combined.includes('sosis')) {
      return ['Sosis', 'Kaşar', 'Ketçap', 'Mayonez', 'Turşu'];
    }
    if (combined.includes('salam')) {
      return ['Salam', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Turşu'];
    }
    return ['Sosis', 'Salam', 'Sucuk', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Kornişon Turşu'];
  };

  const handleAddIngredientTag = (rawVal) => {
    const val = String(rawVal ?? ingredientInput ?? '').trim();
    if (!val) return;
    const parts = val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1));
    if (parts.length === 0) return;
    setProdIngredients((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.some((existing) => existing.toLocaleLowerCase('tr-TR') === p.toLocaleLowerCase('tr-TR'))) {
          next.push(p);
        }
      }
      return next;
    });
    setIngredientInput('');
  };

  const handleRemoveIngredientTag = (tagToRemove) => {
    setProdIngredients((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleAddSandwichIngredientTag = (rawVal) => {
    const val = String(rawVal ?? sandwichIngredientInput ?? '').trim();
    if (!val) return;
    const parts = val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1));
    if (parts.length === 0) return;
    setProdSandwichIngredients((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.some((existing) => existing.toLocaleLowerCase('tr-TR') === p.toLocaleLowerCase('tr-TR'))) {
          next.push(p);
        }
      }
      return next;
    });
    setSandwichIngredientInput('');
  };

  const handleRemoveSandwichIngredientTag = (tagToRemove) => {
    setProdSandwichIngredients((prev) => prev.filter((t) => t !== tagToRemove));
  };

  // Quick Preset Food Images
  const PRODUCT_IMAGE_PRESETS = [
    { label: 'Kasap Köfte Ekmek', url: '/images/kasap_kofte_ekmek.jpg', icon: '🥖' },
    { label: 'Megzi Dürüm', url: '/images/megzi_durum.jpg', icon: '🌯' },
    { label: 'Ayvalık Tostu', url: '/images/ayvalik_tostu.jpg', icon: '🥪' },
    { label: 'Kasap Sucuk Sandviç', url: '/images/kasap_sucuk_ekmek.jpg', icon: '🌭' },
    { label: 'Cheeseburger', url: '/images/cheeseburger.jpg', icon: '🍔' },
    { label: 'Sandviç Menü', url: '/images/hero_banner.jpg', icon: '🍱' },
    { label: 'Patates Kızartması', url: '/images/loaded_cheddar_fries.jpg', icon: '🍟' },
    { label: 'Çıtır Tavuk', url: '/images/crispy_chicken_menu.jpg', icon: '🍗' },
    { label: 'Soğuk İçecek', url: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&q=80&w=500', icon: '🥤' }
  ];

  // Product Catalog Filters & Pagination States
  const [productFilter, setProductFilter] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(6);
  const [productsPage, setProductsPage] = useState(1);
  const [productsPageSize, setProductsPageSize] = useState(6);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reviewsPageSize, setReviewsPageSize] = useState(6);

  useEffect(() => {
    setOrdersPage(1);
  }, [orderStageFilter, orderSearch, paymentMethodFilter, paymentStatusFilter]);

  useEffect(() => {
    setProductsPage(1);
  }, [productFilter]);

  // Otomatik girişi iptal et: Sayfa ilk açıldığında localStorage oturumunu otomatik yüklemiyoruz
  // Kullanıcı adı ve şifre ile manuel giriş yapılmasını zorunlu kılıyoruz.
  useEffect(() => {
    try {
      localStorage.removeItem('sd_admin_session');
      const sessionSaved = sessionStorage.getItem('sd_admin_session');
      if (sessionSaved) {
        const parsed = JSON.parse(sessionSaved);
        if (
          parsed.roleId === 'role_super_admin' ||
          parsed.email === 'admin' ||
          parsed.email === 'admin@sandwichdiyari.com' ||
          parsed.role === 'Süper Yönetici' ||
          parsed.name === 'Süper Yönetici'
        ) {
          if (!Array.isArray(parsed.permissions)) parsed.permissions = [];
          if (!parsed.permissions.includes('settings')) parsed.permissions.push('settings');
          if (!parsed.permissions.includes('view_revenue')) parsed.permissions.push('view_revenue');
          if (!parsed.permissions.includes('site_content')) parsed.permissions.push('site_content');
        }
        setAdminUser(parsed);
      }
    } catch (e) {
      sessionStorage.removeItem('sd_admin_session');
    }
  }, []);

  // Canlı Yetki Senkronizasyonu: Rol yetkileri değiştiğinde yeniden giriş gerekmeden uygulanır
  const adminUserId = adminUser?.id;
  useEffect(() => {
    if (!adminUserId) return;
    let cancelled = false;
    const refreshPermissions = async () => {
      try {
        const res = await fetch('/api/admin/login', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setAdminUser(null);
          sessionStorage.removeItem('sd_admin_session');
          return;
        }
        const fresh = json?.data?.admin;
        if (json?.success && fresh) {
          setAdminUser((prev) => {
            const merged = { ...(prev || {}), ...fresh };
            try {
              sessionStorage.setItem('sd_admin_session', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      } catch {}
    };
    refreshPermissions();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshPermissions();
    }, 90000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [adminUserId]);

  // Web Audio & Custom Audio chime for new orders
  const playSoundAlert = () => {
    if (!soundEnabled) return;
    try {
      const preferredSound =
        (typeof window !== 'undefined' && localStorage.getItem('sd_bell_sound')) ||
        adminSettings?.soundType ||
        'pos_bell';
      const preferredVol =
        typeof adminSettings?.soundVolume === 'number'
          ? adminSettings.soundVolume / 100
          : 0.85;
      playKitchenBellSound(preferredSound, preferredVol, adminSettings?.customSounds);
    } catch (e) {}
  };

  const ordersFetchingRef = useRef(false);
  const lastFocusFetchRef = useRef(0);

  // Fetch orders from API (limit=120, çakışan istekleri önler, tarayıcı önbelleğini günceller)
  const fetchOrders = async (opts = {}) => {
    if (ordersFetchingRef.current) return;
    ordersFetchingRef.current = true;
    const silent = opts?.silent === true;
    if (!silent) setLoadingOrders(true);
    try {
      const res = await fetch('/api/orders?limit=120', { cache: 'no-store' });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const nextIds = new Set(json.data.map((o) => o.id));
        if (!ordersInitializedRef.current) {
          ordersInitializedRef.current = true;
        }
        knownOrderIdsRef.current = nextIds;
        setOrders(json.data);
        setBrowserCache('panel_orders', json.data, { persist: true });

        // Keep modal updated if open
        if (detailOrder) {
          const fresh = json.data.find((o) => o.id === detailOrder.id);
          if (fresh) setDetailOrder(fresh);
          else setDetailOrder(null);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      ordersFetchingRef.current = false;
      if (!silent) setLoadingOrders(false);
    }
  };

  // Fetch products from API (tarayıcı önbelleği ile gereksiz ağır ses indirmelerini önler)
  const fetchProducts = async (force = false) => {
    try {
      const res = await fetchWithBrowserCache(
        'panel_products_audio',
        '/api/products?includeAudio=1',
        {
          force: force === true,
          maxAgeMs: CACHE_TTL_LONG,
          persist: false,
          extract: (json) => json.data
        }
      );
      if (res?.ok && Array.isArray(res.data)) {
        dispatch(setProducts(res.data));
      }
    } catch (err) {
      console.error('Ürünler yüklenirken hata:', err);
    }
  };

  // Müşteri Değerlendirmeleri & Onay Yönetimi
  const [adminReviews, setAdminReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'pending' | 'approved'
  const [reviewSearch, setReviewSearch] = useState('');

  useEffect(() => {
    setReviewsPage(1);
  }, [reviewFilter, reviewSearch]);

  const fetchReviews = async (force = false) => {
    const cached = getBrowserCache('admin_reviews');
    if (!force && Array.isArray(cached?.data)) {
      setAdminReviews(cached.data);
    }
    setLoadingReviews(!cached?.data);
    try {
      const res = await fetchWithBrowserCache('admin_reviews', '/api/reviews?all=true', {
        force: force === true,
        maxAgeMs: CACHE_TTL_LONG,
        persist: true,
        extract: (json) => json.data
      });
      if (res?.ok && Array.isArray(res.data)) {
        setAdminReviews(res.data);
        const approvedOnly = res.data.filter((r) => r.isApproved === true);
        dispatch(setReviews(approvedOnly));
      }
    } catch (err) {
      console.error('Yorumlar yüklenirken hata:', err);
    } finally {
      setLoadingReviews(false);
    }
  };

  const handleToggleReviewApproval = async (reviewId, currentApprovalStatus) => {
    const newStatus = !currentApprovalStatus;
    try {
      const res = await fetch('/api/reviews', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: reviewId, isApproved: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        setAdminReviews((prev) =>
          prev.map((r) => (String(r.id) === String(reviewId) ? { ...r, isApproved: newStatus } : r))
        );
        dispatch(updateReviewStatus({ id: reviewId, isApproved: newStatus }));
        invalidateBrowserCache('admin_reviews');
        if (typeof window !== 'undefined') {
          localStorage.setItem('sandwich_reviews_updated', String(Date.now()));
        }
        showToast(
          newStatus
            ? 'Değerlendirme onaylandı ve müşteri sitesinde yayına alındı! ⭐'
            : 'Değerlendirme siteden kaldırıldı (gizlendi).',
          'success'
        );
      } else {
        showToast(json.error || 'İşlem gerçekleştirilemedi.', 'error');
      }
    } catch (err) {
      showToast('Bağlantı hatası oluştu.', 'error');
    }
  };

  const handleDeleteReview = async (reviewId) => {
    if (!confirm('Bu değerlendirmeyi kalıcı olarak silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch(`/api/reviews?id=${encodeURIComponent(reviewId)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        setAdminReviews((prev) => prev.filter((r) => String(r.id) !== String(reviewId)));
        dispatch(removeReview(reviewId));
        invalidateBrowserCache('admin_reviews');
        if (typeof window !== 'undefined') {
          localStorage.setItem('sandwich_reviews_updated', String(Date.now()));
        }
        showToast('Değerlendirme sistemden silindi.', 'success');
      } else {
        showToast(json.error || 'Silinemedi.', 'error');
      }
    } catch (err) {
      showToast('Bağlantı hatası.', 'error');
    }
  };

  const [reviewsSubTab, setReviewsSubTab] = useState('reviews'); // 'reviews' | 'feedbacks'
  const [adminFeedbacks, setAdminFeedbacks] = useState([]);
  const [loadingFeedbacks, setLoadingFeedbacks] = useState(false);
  const [feedbackSearch, setFeedbackSearch] = useState('');
  const [feedbackTypeFilter, setFeedbackTypeFilter] = useState('all');
  const [feedbacksPage, setFeedbacksPage] = useState(1);
  const [feedbacksPageSize, setFeedbacksPageSize] = useState(6);

  useEffect(() => {
    setFeedbacksPage(1);
  }, [feedbackSearch, feedbackTypeFilter]);

  const fetchFeedbacks = async (force = false) => {
    const cached = getBrowserCache('admin_feedbacks');
    if (!force && Array.isArray(cached?.data)) {
      setAdminFeedbacks(cached.data);
    }
    setLoadingFeedbacks(!cached?.data);
    try {
      const res = await fetchWithBrowserCache('admin_feedbacks', '/api/feedback', {
        force: force === true,
        maxAgeMs: CACHE_TTL_LONG,
        persist: true,
        extract: (json) => json.data
      });
      if (res?.ok && Array.isArray(res.data)) {
        setAdminFeedbacks(res.data);
      }
    } catch (err) {
      console.error('Geri bildirimler yüklenirken hata:', err);
    } finally {
      setLoadingFeedbacks(false);
    }
  };

  const handleDeleteFeedback = async (feedbackId) => {
    if (!confirm('Bu geri bildirim mesajını kalıcı olarak silmek istediğinize emin misiniz?')) return;
    try {
      const res = await fetch(`/api/feedback?id=${encodeURIComponent(feedbackId)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        setAdminFeedbacks((prev) => prev.filter((f) => String(f.id) !== String(feedbackId)));
        invalidateBrowserCache('admin_feedbacks');
        showToast('Geri bildirim mesajı sistemden silindi.', 'success');
      } else {
        showToast(json.error || 'Silinemedi.', 'error');
      }
    } catch (err) {
      showToast('Bağlantı hatası.', 'error');
    }
  };

  const preloadInventoryTab = useCallback(() => {
    if (typeof window === 'undefined') return;
    import('@/components/admin/InventoryTab').catch(() => {});
    fetchWithBrowserCache('inventory_all', '/api/inventory', {
      force: false,
      maxAgeMs: CACHE_TTL_MEDIUM,
      persist: true,
      extract: (json) => ({
        items: Array.isArray(json.data) ? json.data : [],
        summary: json.summary || null
      })
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (adminUser) {
      const cachedOrders = getBrowserCache('panel_orders')?.data;
      if (Array.isArray(cachedOrders) && cachedOrders.length > 0) {
        setOrders(cachedOrders);
        fetchOrders({ silent: true });
      } else {
        fetchOrders();
      }
      fetchProducts(false);

      // Stok Yönetimi sekmesini ve verisini arka planda ön yükle (tıklanınca anında açılsın)
      const inventoryPreloadTimer = setTimeout(() => {
        preloadInventoryTab();
      }, 450);

      // Canlı sipariş dinleyici: Müşteri sipariş verdiğinde anında algıla
      const handleStorageChange = (e) => {
        if (
          e.key === 'sd_new_order_alert' ||
          e.key === 'sd_last_order' ||
          e.key === 'sandwich_orders_updated'
        ) {
          fetchOrders({ silent: true });
        }
      };

      const handleFocus = () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const now = Date.now();
        if (now - lastFocusFetchRef.current < 5000) return;
        lastFocusFetchRef.current = now;
        fetchOrders({ silent: true });
      };
      window.addEventListener('storage', handleStorageChange);
      window.addEventListener('focus', handleFocus);
      window.addEventListener('visibilitychange', handleFocus);

      // Dengeli ve hızlı sipariş kontrolü: Sekme açıkken 8 saniye, arka plandayken 24 saniyede bir
      let pollCounter = 0;
      const ordersPollTimer = setInterval(() => {
        pollCounter++;
        const isHidden = typeof document !== 'undefined' && document.hidden;
        if (!isHidden || pollCounter % 3 === 0) {
          fetchOrders({ silent: true });
        }
      }, 8000);

      return () => {
        clearTimeout(inventoryPreloadTimer);
        window.removeEventListener('storage', handleStorageChange);
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('visibilitychange', handleFocus);
        clearInterval(ordersPollTimer);
      };
    }
  }, [adminUser, preloadInventoryTab]);

  // Değerlendirmeler & Geri Bildirimler yalnızca ilgili sekme açıldığında yüklenir
  useEffect(() => {
    if (!adminUser || currentTab !== 'reviews') return;
    fetchReviews(false);
    fetchFeedbacks(false);
  }, [adminUser, currentTab]);

  // Login handler
  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: loginEmail,
          email: loginEmail,
          pass: loginPass,
          portal: 'panel'
        }),
      });
      const json = await res.json();

      if (json.success) {
        const loggedAdmin = json.data.admin;
        const isCourierOnly =
          loggedAdmin?.roleId === 'role_courier' ||
          (loggedAdmin?.roleId !== 'role_super_admin' &&
            String(loggedAdmin?.role || '').toLowerCase().includes('kurye') &&
            !(Array.isArray(loggedAdmin?.permissions) && loggedAdmin.permissions.includes('orders')));
        if (isCourierOnly) {
          setLoginError('Bu hesap Kurye Paneli (/kurye) kullanıcısıdır. Restoran Paneline (/panel) giriş yetkisi yoktur.');
          return;
        }
        setAdminUser(loggedAdmin);
        sessionStorage.setItem('sd_admin_session', JSON.stringify(loggedAdmin));
        localStorage.removeItem('sd_admin_session');
        const isLoggedSuper =
          loggedAdmin?.roleId === 'role_super_admin' ||
          loggedAdmin?.role === 'Süper Yönetici' ||
          String(loggedAdmin?.email || '').toLowerCase() === 'admin' ||
          String(loggedAdmin?.email || '').toLowerCase() === 'admin@sandwichdiyari.com';
        if (
          !isLoggedSuper &&
          Array.isArray(loggedAdmin?.permissions) &&
          loggedAdmin.permissions.length > 0 &&
          !loggedAdmin.permissions.includes(currentTab) &&
          !(currentTab === 'options' && loggedAdmin.permissions.includes('options_manage')) &&
          !(currentTab === 'logs' && (loggedAdmin.permissions.includes('settings') || loggedAdmin.permissions.includes('users')))
        ) {
          setCurrentTab(loggedAdmin.permissions[0]);
        }
      } else {
        setLoginError(json.error || 'Giriş yapılamadı.');
      }
    } catch (err) {
      setLoginError('Bağlantı hatası oluştu.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    fetch('/api/admin/login', { method: 'DELETE' }).catch(() => {});
    setAdminUser(null);
    sessionStorage.removeItem('sd_admin_session');
    localStorage.removeItem('sd_admin_session');
    try {
      sessionStorage.removeItem(PANEL_NAV_STORAGE_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete('tab');
      url.searchParams.delete('sub');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
    invalidateAdminUsersCache();
  };

  // Open Order Detail & View Tracker (Mark Viewed, but DO NOT Accept!)
  const handleOpenDetail = async (order) => {
    setDetailOrder(order);

    if (!order.isViewed || order.status === 'Yeni') {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'view',
            user: adminUser ? adminUser.name : 'Yönetici',
          }),
        });
        const json = await res.json();
        if (json.success && json.data) {
          setOrders((prev) =>
            prev.map((o) =>
              String(o.id) === String(order.id) || String(o.orderNumber) === String(order.id)
                ? json.data
                : o
            )
          );
          setDetailOrder((prev) =>
            prev && (String(prev.id) === String(order.id) || String(prev.orderNumber) === String(order.id))
              ? json.data
              : prev
          );
        }
      } catch (err) {
        console.error(err);
      }
    }
  };

  // Progress status with validation
  const handleProgressStatus = async (orderId, newStatus) => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          user: adminUser ? adminUser.name : 'Yetkili',
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setOrders((prev) =>
          prev.map((o) =>
            String(o.id) === String(orderId) ||
            String(o.id) === String(json.data.id) ||
            (o.orderNumber && String(o.orderNumber) === String(orderId))
              ? json.data
              : o
          )
        );
        if (
          detailOrder &&
          (String(detailOrder.id) === String(orderId) ||
            String(detailOrder.id) === String(json.data.id) ||
            (detailOrder.orderNumber && String(detailOrder.orderNumber) === String(orderId)))
        ) {
          setDetailOrder(json.data);
        }

        // OTOMATİK TERMAL FİŞ BASKI (Xprinter 80mm)
        // Sipariş 'Hazırlanıyor' aşamasına (yani Onaylandı) alındığında otomatik yazıcıya gönderilir.
        let receiptSent = false;
        if (newStatus === 'Hazırlanıyor' && adminSettings?.autoPrintOnApproval !== false) {
          try {
            printThermalReceipt(json.data, adminSettings);
            receiptSent = true;
          } catch (pErr) {
            console.error('Otomatik fiş basma hatası:', pErr);
          }
        }

        showToast(
          newStatus === 'Hazırlanıyor'
            ? `Sipariş #${json.data.orderNumber || orderId} onaylandı! ${receiptSent ? '🧾 Fiş Xprinter yazıcıya gönderildi.' : '🍳 Mutfak hazırlığına alındı.'}`
            : newStatus === 'Yolda'
            ? `Sipariş #${json.data.orderNumber || orderId} kuryeye verildi (yolda)! 🛵`
            : `Sipariş durumu güncellendi: ${newStatus}`,
          'success'
        );
      } else {
        showToast(json.error || 'Durum güncellenemedi.', 'error');
        fetchOrders();
      }
    } catch (err) {
      showToast('Sipariş durumu güncellenirken bağlantı hatası oluştu.', 'error');
    }
  };

  // Confirm Cancellation
  const handleConfirmCancel = async () => {
    if (!cancelModalOrder) return;
    const finalReason = cancelReason === 'Diğer' ? customCancelReason : cancelReason;

    try {
      const res = await fetch(`/api/orders/${cancelModalOrder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'İptal Edildi',
          user: adminUser ? adminUser.name : 'Yönetici',
          reason: finalReason || 'Gerekçe belirtilmedi',
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setOrders((prev) =>
          prev.map((o) => (o.id === cancelModalOrder.id ? json.data : o))
        );
        if (detailOrder && detailOrder.id === cancelModalOrder.id) {
          setDetailOrder(json.data);
        }
        setCancelModalOrder(null);
      } else {
        alert(json.error || 'İptal işlemi başarısız.');
      }
    } catch (err) {
      alert('İptal işlemi yapılamadı.');
    }
  };

  // Kalıcı Sipariş Silme (Yetkili veya Restoran Müdürü Onaylı)
  const handleConfirmDeleteOrder = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!deleteModalOrder) return;

    // Yetkisi olmayan personeller için müdür/yönetici şifresi zorunludur
    if (!canDeleteOrder && !deleteAdminPassword.trim()) {
      setDeleteOrderError('Yetkiniz bulunmadığı için lütfen bir Restoran Müdürü veya Yönetici şifresi giriniz.');
      return;
    }

    setIsDeletingOrder(true);
    setDeleteOrderError('');

    try {
      const res = await fetch(`/api/orders/${deleteModalOrder.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: deleteAdminPassword.trim(),
          supervisorEmail: deleteSupervisorEmail || undefined,
          restoreStock: deleteRestoreStock,
        }),
      });

      const json = await res.json();
      if (!json.success) {
        setDeleteOrderError(json.error || 'Sipariş silinemedi.');
        return;
      }

      setOrders((prev) => prev.filter((o) => o.id !== deleteModalOrder.id));

      if (detailOrder && detailOrder.id === deleteModalOrder.id) {
        setDetailOrder(null);
      }

      setDeleteModalOrder(null);
      setDeleteAdminPassword('');
      setDeleteSupervisorEmail('');
      dispatch(
        showMessageModal({
          title: 'Sipariş Silindi 🗑️',
          text: json.message || `#${deleteModalOrder.orderNumber || deleteModalOrder.id} numaralı sipariş başarıyla silindi.`,
          type: 'success',
        })
      );
    } catch (err) {
      setDeleteOrderError('Bağlantı hatası oluştu.');
    } finally {
      setIsDeletingOrder(false);
    }
  };

  // Reset Product Form
  const resetProductForm = () => {
    setProdName('');
    setProdCategory('menu');
    setProdPrice('');
    setProdStock('25');
    setProdIsAvailable(true);
    setProdDesc('');
    setProdIngredients([]);
    setIngredientInput('');
    setProdSandwichIngredients([]);
    setSandwichIngredientInput('');
    setProdBadge('Yeni Çıktı');
    setProdImageUrl('/images/hero_banner.jpg');
    setProdImageZoom(100);
    setProdImageFit('auto');
    setProdAudioUrl('');
    setProdAudioFileName('');
    setSelectedFileName('');
    setImageInputMode('upload');
    setEditingProduct(null);
  };

  // Open Add Product Modal
  const openAddProductModal = () => {
    if (!canAddProduct) {
      showToast('Bu işlem için "Menüye Ürün Ekleme" yetkiniz bulunmuyor.', 'error');
      return;
    }
    resetProductForm();
    const defaultTierDrinks = (menuDrinkGroups?.['1'] || DEFAULT_MENU_DRINK_GROUPS['1']).map((d) => ({ ...d }));
    setProdMenuDrinks(defaultTierDrinks);
    setProdMenuDrinksCustomized(false);
    setNewModalDrinkName('');
    setNewModalDrinkPrice('0');
    setIsAddProductOpen(true);
  };

  // Open Edit Product Modal
  const openEditProductModal = (product) => {
    if (!canEditProduct) {
      showToast('Bu işlem için "Menü & Ürün Düzenleme" yetkiniz bulunmuyor.', 'error');
      return;
    }
    setEditingProduct(product);
    setProdName(product.name || '');
    setProdCategory(product.category || 'menu');
    setProdPrice(product.price ? String(product.price) : '');
    setProdStock(String(product.stock ?? 25));
    setProdIsAvailable(product.isAvailable !== false);
    setProdDesc(product.description || '');
    setProdIngredients(extractInitialIngredients(product));
    setIngredientInput('');
    setProdSandwichIngredients(
      product.category === 'menu' ? extractInitialSandwichIngredients(product) : []
    );
    setSandwichIngredientInput('');
    setProdBadge(product.badge || '');
    setProdImageUrl(product.image || '/images/hero_banner.jpg');
    setProdImageZoom(
      Number.isFinite(Number(product.imageZoom))
        ? Math.min(180, Math.max(50, Math.round(Number(product.imageZoom))))
        : 100
    );
    setProdImageFit(
      ['auto', 'cover', 'contain'].includes(String(product.imageFit || ''))
        ? String(product.imageFit)
        : 'auto'
    );
    setProdAudioUrl(product.audioUrl || '');
    setProdAudioFileName(product.audioUrl ? 'Özel Ürün Sesi' : '');
    setSelectedFileName(product.image?.startsWith('/uploads/') ? 'Yüklenmiş Dosya' : '');
    setImageInputMode(product.image?.startsWith('http') ? 'url' : 'upload');

    const tier = getMenuSizeTier(product);
    const customList = productMenuDrinks?.[String(product.id)];
    const hasCustom = Array.isArray(customList) && customList.length > 0;
    const sourceDrinks = hasCustom
      ? customList
      : menuDrinkGroups?.[tier] || DEFAULT_MENU_DRINK_GROUPS[tier];
    setProdMenuDrinks((sourceDrinks || []).map((d) => ({ ...d })));
    setProdMenuDrinksCustomized(hasCustom);
    setNewModalDrinkName('');
    setNewModalDrinkPrice('0');

    setIsAddProductOpen(true);
  };

  // Quick One-click Toggle Availability from Menu & Products list
  const handleQuickToggleAvailability = async (product) => {
    if (!canUpdateStock) {
      showToast('Bu işlem için "Stok Değişimi & Satış Aç/Kapa" yetkiniz bulunmuyor.', 'error');
      return;
    }
    const newAvail = !(product.isAvailable !== false);
    try {
      const res = await fetch('/api/inventory', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: product.id,
          isAvailable: newAvail,
          ...(newAvail && Number(product.stock) <= 0 ? { stock: 15 } : {})
        }),
      });
      const json = await res.json();
      if (json.success && json.products) {
        dispatch(setProducts(json.products));
        invalidateBrowserCache('products_');
        invalidateBrowserCache('inventory_');
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('sandwich_inventory_updated', Date.now().toString());
          } catch (e) {}
        }
        dispatch(
          showMessageModal({
            title: newAvail ? 'Satışa Açıldı 🟢' : 'Siparişe Kapatıldı 🔴',
            text: `"${product.name}" müşteriler için ${newAvail ? 'satışa açıldı' : 'tükendi olarak işaretlendi'}.`,
            type: newAvail ? 'success' : 'info',
          })
        );
      }
    } catch (err) {
      console.error('Hızlı durum değiştirme hatası:', err);
    }
  };

  // File Upload Helper (Uploads to /api/upload and sets image URL)
  const uploadFile = async (file) => {
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Lütfen yalnızca geçerli bir resim dosyası seçin (PNG, JPG, WEBP, GIF).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('Görsel boyutu en fazla 5MB olabilir.');
      return;
    }

    setIsUploadingImage(true);
    setSelectedFileName(file.name);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (json.success && json.url) {
        setProdImageUrl(json.url);
        dispatch(
          showMessageModal({
            title: 'Görsel Yüklendi',
            text: `"${file.name}" görseli başarıyla yüklendi.`,
            type: 'success',
          })
        );
      } else {
        alert(json.error || 'Görsel yüklenemedi.');
      }
    } catch (err) {
      alert('Görsel sunucuya yüklenirken hata oluştu.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Image Upload Input Handler
  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadFile(file);
    }
    if (e.target) {
      e.target.value = '';
    }
  };

  // Save Product (Add new or Update existing)
  const handleProductSubmit = async (e) => {
    e.preventDefault();
    if (!prodName.trim()) {
      alert('Lütfen ürün adını giriniz.');
      return;
    }
    if (!prodPrice || isNaN(parseFloat(prodPrice))) {
      alert('Lütfen geçerli bir fiyat giriniz.');
      return;
    }

    const finalIngredients = [...prodIngredients];
    if (ingredientInput.trim()) {
      const pendingParts = ingredientInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1));
      for (const p of pendingParts) {
        if (!finalIngredients.some((ex) => ex.toLocaleLowerCase('tr-TR') === p.toLocaleLowerCase('tr-TR'))) {
          finalIngredients.push(p);
        }
      }
    }

    const finalSandwichIngredients = prodCategory === 'menu' ? [...prodSandwichIngredients] : [];
    if (prodCategory === 'menu' && sandwichIngredientInput.trim()) {
      const pendingSandwichParts = sandwichIngredientInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1));
      for (const p of pendingSandwichParts) {
        if (
          !finalSandwichIngredients.some(
            (ex) => ex.toLocaleLowerCase('tr-TR') === p.toLocaleLowerCase('tr-TR')
          )
        ) {
          finalSandwichIngredients.push(p);
        }
      }
    }

    const effectiveDesc =
      prodDesc.trim() ||
      (finalIngredients.length > 0 ? finalIngredients.join(', ') : 'Özel şef sandviçimiz.');

    const payload = {
      name: prodName.trim(),
      category: prodCategory,
      price: parseFloat(prodPrice),
      stock: prodStock !== '' ? Number(prodStock) : 25,
      isAvailable: prodIsAvailable,
      trackStock: true,
      description: effectiveDesc,
      options:
        prodCategory === 'menu' && finalSandwichIngredients.length > 0
          ? [...finalIngredients, { type: 'sandwich_ingredients', items: finalSandwichIngredients }]
          : finalIngredients,
      ingredients: finalIngredients,
      sandwichIngredients: finalSandwichIngredients,
      badge: prodBadge.trim(),
      image: prodImageUrl || '/images/hero_banner.jpg',
      imageZoom: Math.min(180, Math.max(50, Math.round(Number(prodImageZoom) || 100))),
      imageFit: ['auto', 'cover', 'contain'].includes(prodImageFit) ? prodImageFit : 'auto',
      audioUrl: prodAudioUrl || '',
    };

    const syncCustomMenuDrinks = async (savedProd) => {
      if (
        savedProd?.id != null &&
        payload.category === 'menu' &&
        prodMenuDrinksCustomized &&
        prodMenuDrinks.length > 0 &&
        (canManagePrices || canManageOptions)
      ) {
        try {
          await saveProductCustomDrinks(savedProd.id, prodMenuDrinks);
        } catch (drinkErr) {
          showToast(
            drinkErr.message || 'Ürün kaydedildi ancak özel içecek fiyatları kaydedilemedi.',
            'error'
          );
        }
      }
    };

    if (editingProduct) {
      // Edit existing product
      try {
        const res = await fetch(`/api/products/${editingProduct.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (json.success && json.data) {
          dispatch(updateProduct(json.data));
          await syncCustomMenuDrinks(json.data);
          fetchProducts(true);
          invalidateBrowserCache('products_');
          invalidateBrowserCache('inventory_');
          if (typeof window !== 'undefined') {
            localStorage.setItem('sandwich_inventory_updated', String(Date.now()));
          }
          setIsAddProductOpen(false);
          resetProductForm();
          showToast(`"${payload.name}" başarıyla güncellendi.`, 'success');
        } else {
          showToast(json.error || 'Ürün güncellenemedi.', 'error');
        }
      } catch (err) {
        showToast('Sunucu bağlantı hatası oluştu.', 'error');
      }
    } else {
      // Add new product
      try {
        const res = await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (json.success && json.data) {
          dispatch(addProduct(json.data));
          await syncCustomMenuDrinks(json.data);
          fetchProducts(true);
          invalidateBrowserCache('products_');
          invalidateBrowserCache('inventory_');
          if (typeof window !== 'undefined') {
            localStorage.setItem('sandwich_inventory_updated', String(Date.now()));
          }
          setIsAddProductOpen(false);
          resetProductForm();
          showToast(`"${payload.name}" başarıyla menüye eklendi.`, 'success');
        } else {
          showToast(json.error || 'Ürün eklenirken bir hata oluştu.', 'error');
        }
      } catch (err) {
        showToast('Sunucu bağlantı hatası oluştu.', 'error');
      }
    }
  };

  // Delete product with API synchronization
  const handleDeleteProduct = async (id) => {
    if (!canDeleteProduct) {
      showToast('Bu işlem için "Menüden Ürün Silme" yetkiniz bulunmuyor.', 'error');
      return;
    }
    if (confirm('Bu ürünü menüden silmek istediğinize emin misiniz?')) {
      try {
        await fetch(`/api/products/${id}`, { method: 'DELETE' });
      } catch (e) {}
      dispatch(deleteProduct(id));
      invalidateBrowserCache('products_');
      invalidateBrowserCache('inventory_');
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('sandwich_inventory_updated', String(Date.now()));
        } catch (e) {}
      }
      dispatch(
        showMessageModal({
          title: 'Ürün Silindi',
          text: 'Ürün menüden kaldırıldı.',
          type: 'success',
        })
      );
    }
  };

  // Kurye Atama İşlemi
  const handleAssignCourier = async (orderId, courierName) => {
    if (assigningCourierOrderId === orderId) return;
    setAssigningCourierOrderId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courierName,
          user: adminUser ? adminUser.name : 'Yönetici'
        })
      });
      const json = await res.json();
      if (json.success) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, courierName } : o));
        if (detailOrder && detailOrder.id === orderId) {
          setDetailOrder(prev => ({ ...prev, courierName }));
        }
        setCourierDrafts(prev => {
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
        showToast(
          courierName
            ? `Sipariş kuryeye (${courierName}) başarıyla atandı! 🛵`
            : `Siparişin kurye ataması kaldırıldı.`,
          'success'
        );
      } else {
        showToast(json.error || 'Kurye ataması yapılamadı.', 'error');
      }
    } catch (e) {
      console.error('Kurye atama hatası:', e);
      showToast('Kurye atanırken bağlantı hatası oluştu.', 'error');
    } finally {
      setAssigningCourierOrderId(prev => (prev === orderId ? null : prev));
    }
  };

  const getCourierAssignButtonState = ({ orderId, savedCourier, modalMode = false }) => {
    const draftCourier = Object.prototype.hasOwnProperty.call(courierDrafts, orderId)
      ? courierDrafts[orderId]
      : savedCourier;
    const hasCourierChange = draftCourier !== savedCourier;
    const isAssigning = assigningCourierOrderId === orderId;

    if (isAssigning) {
      return {
        draftCourier,
        hasCourierChange,
        isAssigning,
        icon: 'fa-solid fa-spinner fa-spin',
        label: 'Atanıyor...',
        className: 'bg-stone-700 text-white border border-stone-700 cursor-wait'
      };
    }
    if (hasCourierChange && !draftCourier && savedCourier) {
      return {
        draftCourier,
        hasCourierChange,
        isAssigning,
        icon: 'fa-solid fa-xmark',
        label: 'Kaldır',
        className: 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 cursor-pointer shadow-2xs active:scale-95'
      };
    }
    if (hasCourierChange && draftCourier) {
      return {
        draftCourier,
        hasCourierChange,
        isAssigning,
        icon: 'fa-solid fa-check',
        label: modalMode ? (savedCourier ? 'Güncelle' : 'Kurye Ata') : (savedCourier ? 'Değiştir' : 'Ata'),
        className: 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 cursor-pointer shadow-2xs active:scale-95'
      };
    }
    if (!hasCourierChange && savedCourier) {
      return {
        draftCourier,
        hasCourierChange,
        isAssigning,
        icon: 'fa-solid fa-circle-check',
        label: 'Atandı',
        className: 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
      };
    }
    return {
      draftCourier,
      hasCourierChange,
      isAssigning,
      icon: 'fa-solid fa-motorcycle',
      label: modalMode ? 'Kurye Ata' : 'Ata',
      className: 'bg-stone-100 text-stone-400 border border-stone-200 cursor-not-allowed'
    };
  };

  // Yetki Kontrolleri: Süper Yönetici veya ilgili izne sahip personel
  const isSuperAdmin = Boolean(
    adminUser && (
      adminUser.email === 'admin' ||
      adminUser.email === 'admin@sandwichdiyari.com' ||
      adminUser.roleId === 'role_super_admin' ||
      adminUser.role === 'Süper Yönetici'
    )
  );

  const hasPerm = (code) =>
    Boolean(
      isSuperAdmin ||
        (Array.isArray(adminUser?.permissions) && adminUser.permissions.includes(code))
    );

  const canViewRevenue = hasPerm('view_revenue');
  const canAddProduct = hasPerm('product_add');
  const canEditProduct = hasPerm('product_edit');
  const canDeleteProduct = hasPerm('product_delete');
  const canManageOptions = hasPerm('options_manage');
  const canManagePrices = hasPerm('manage_prices');
  const canUpdateStock = hasPerm('stock_update');
  const canDeleteOrder = hasPerm('delete_order');

  const applyPanelOptionsData = (data) => {
    if (!data || typeof data !== 'object') return;
    if (typeof data.menuColaExtraPrice === 'number') {
      const val = normalizeMenuColaExtraPrice(data.menuColaExtraPrice);
      setMenuColaExtraPrice(val);
      setMenuColaPriceInput(String(val));
    }
    if (data.menuDrinkGroups && typeof data.menuDrinkGroups === 'object') {
      setMenuDrinkGroups(normalizeMenuDrinkGroups(data.menuDrinkGroups));
    }
    if (data.productMenuDrinks && typeof data.productMenuDrinks === 'object') {
      setProductMenuDrinks(normalizeProductMenuDrinks(data.productMenuDrinks));
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cached = getBrowserCache('options_all');
    if (cached?.data) {
      applyPanelOptionsData(cached.data);
    }
    fetchWithBrowserCache('options_all', '/api/options', {
      maxAgeMs: CACHE_TTL_LONG,
      persist: true,
      extract: (json) => json.data,
    })
      .then((res) => {
        if (res?.ok && res.data) applyPanelOptionsData(res.data);
      })
      .catch(() => {});

    const onStorage = (e) => {
      if (e.key === 'sandwich_options_updated') {
        fetchWithBrowserCache('options_all', '/api/options', {
          force: true,
          persist: true,
          extract: (json) => json.data,
        })
          .then((res) => {
            if (res?.ok && res.data) applyPanelOptionsData(res.data);
          })
          .catch(() => {});
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const fresh = getBrowserCache('options_all')?.data;
    if (fresh) {
      applyPanelOptionsData(fresh);
    }
  }, [currentTab, isAddProductOpen]);

  useEffect(() => {
    if (!isAddProductOpen || prodCategory !== 'menu' || prodMenuDrinksCustomized) return;
    const tier = getMenuSizeTier({ name: prodName });
    const tierList = menuDrinkGroups?.[tier] || DEFAULT_MENU_DRINK_GROUPS[tier] || DEFAULT_MENU_DRINK_GROUPS['1'];
    setProdMenuDrinks(tierList.map((d) => ({ ...d })));
  }, [isAddProductOpen, prodCategory, prodName, prodMenuDrinksCustomized, menuDrinkGroups]);

  const handleSaveMenuColaExtraPrice = async (overrideVal) => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Kola farkını değiştirmek için Fiyat Yönetimi veya Sos/Ekstra Yönetimi yetkisi gereklidir.', 'error');
      return;
    }
    const parsed = Number(overrideVal !== undefined ? overrideVal : menuColaPriceInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) {
      showToast('Lütfen ₺0 ile ₺500 arasında geçerli bir kola farkı girin.', 'error');
      return;
    }
    const cleanPrice = normalizeMenuColaExtraPrice(parsed);
    setSavingColaPrice(true);
    try {
      const res = await fetch('/api/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_menu_cola_price',
          menuColaExtraPrice: cleanPrice,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || 'Kola farkı güncellenemedi.');
      }
      setMenuColaExtraPrice(cleanPrice);
      setMenuColaPriceInput(String(cleanPrice));
      if (json.data) {
        applyPanelOptionsData(json.data);
        setBrowserCache('options_all', json.data, {
          persist: true,
          broadcastKey: 'sandwich_options_updated',
        });
      }
      showToast(
        `Tüm menüler için Kola farkı +₺${cleanPrice.toFixed(2)} olarak güncellendi! (Ayran +₺0.00 dahil)`,
        'success'
      );
    } catch (err) {
      showToast(err.message || 'Kola farkı kaydedilirken hata oluştu.', 'error');
    } finally {
      setSavingColaPrice(false);
    }
  };

  const saveProductCustomDrinks = async (productId, drinksList) => {
    const res = await fetch('/api/options', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_product_menu_drinks',
        productId,
        drinks: drinksList,
      }),
    });
    const json = await res.json();
    if (!json.success) {
      throw new Error(json.error || 'Menü içecekleri kaydedilemedi.');
    }
    if (json.data) {
      applyPanelOptionsData(json.data);
      setBrowserCache('options_all', json.data, {
        persist: true,
        broadcastKey: 'sandwich_options_updated',
      });
    }
    return json.data;
  };

  const handleAddModalDrink = (customName, customPrice) => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Menü içeceklerini değiştirmek için Fiyat veya Sos/Ekstra Yönetimi yetkisi gereklidir.', 'error');
      return;
    }
    const cleanName = String(customName !== undefined ? customName : newModalDrinkName).trim();
    if (!cleanName) {
      showToast('Lütfen eklenecek içecek adını girin.', 'error');
      return;
    }
    const rawPrice = Number(customPrice !== undefined ? customPrice : newModalDrinkPrice);
    const cleanPrice = Number.isFinite(rawPrice)
      ? Math.round(Math.max(0, Math.min(500, rawPrice)) * 100) / 100
      : 0;
    const exists = prodMenuDrinks.some(
      (d) => (d.name || '').trim().toLocaleLowerCase('tr-TR') === cleanName.toLocaleLowerCase('tr-TR')
    );
    if (exists) {
      showToast(`"${cleanName}" zaten bu menünün içecek listesinde bulunuyor.`, 'error');
      return;
    }
    setProdMenuDrinks((prev) => [
      ...prev,
      {
        id: `md-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        price: cleanPrice,
        isAvailable: true,
      },
    ]);
    setProdMenuDrinksCustomized(true);
    if (customName === undefined) {
      setNewModalDrinkName('');
      setNewModalDrinkPrice('0');
    }
  };

  const handleUpdateModalDrink = (drinkId, patch) => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Menü içecek fiyatlarını değiştirmek için Fiyat veya Sos/Ekstra Yönetimi yetkisi gereklidir.', 'error');
      return;
    }
    setProdMenuDrinks((prev) =>
      prev.map((d) => {
        if (d.id !== drinkId) return d;
        const next = { ...d, ...patch };
        if (Object.prototype.hasOwnProperty.call(patch, 'price')) {
          const parsed = Number(patch.price);
          next.price = Number.isFinite(parsed)
            ? Math.round(Math.max(0, Math.min(500, parsed)) * 100) / 100
            : 0;
        }
        return next;
      })
    );
    setProdMenuDrinksCustomized(true);
  };

  const handleRemoveModalDrink = (drinkId) => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Menü içeceklerini değiştirmek için Fiyat veya Sos/Ekstra Yönetimi yetkisi gereklidir.', 'error');
      return;
    }
    if (prodMenuDrinks.length <= 1) {
      showToast('Her menüde en az 1 içecek seçeneği kalmalıdır.', 'error');
      return;
    }
    setProdMenuDrinks((prev) => prev.filter((d) => d.id !== drinkId));
    setProdMenuDrinksCustomized(true);
  };

  const handleApplyModalDrinksToTier = async () => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Menü içeceklerini kaydetmek için Fiyat veya Sos/Ekstra Yönetimi yetkisi gereklidir.', 'error');
      return;
    }
    const cleanList = prodMenuDrinks
      .map((d) => ({ ...d, name: String(d.name || '').trim() }))
      .filter((d) => d.name.length > 0);
    if (cleanList.length === 0) {
      showToast('En az 1 geçerli içecek olmalıdır.', 'error');
      return;
    }
    const tier = getMenuSizeTier({ name: prodName });
    setSavingModalDrinks(true);
    try {
      const res = await fetch('/api/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_tier_menu_drinks',
          tier,
          drinks: cleanList,
          clearProductId: editingProduct?.id ?? null,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || 'Menü içecekleri güncellenemedi.');
      }
      if (json.data) {
        applyPanelOptionsData(json.data);
        setBrowserCache('options_all', json.data, {
          persist: true,
          broadcastKey: 'sandwich_options_updated',
        });
      }
      setProdMenuDrinksCustomized(false);
      showToast(`${tier} kişilik tüm menüler için içecekler ve fiyatlar kaydedildi!`, 'success');
    } catch (err) {
      showToast(err.message || 'Menü içecekleri kaydedilirken hata oluştu.', 'error');
    } finally {
      setSavingModalDrinks(false);
    }
  };

  const handleResetModalDrinksToTier = async () => {
    if (!canManagePrices && !canManageOptions) {
      showToast('Yetkiniz bulunmuyor.', 'error');
      return;
    }
    const tier = getMenuSizeTier({ name: prodName });
    if (editingProduct?.id != null && productMenuDrinks?.[String(editingProduct.id)]) {
      setSavingModalDrinks(true);
      try {
        await saveProductCustomDrinks(editingProduct.id, null);
      } catch (err) {
        showToast(err.message || 'Sıfırlama sırasında hata oluştu.', 'error');
        setSavingModalDrinks(false);
        return;
      } finally {
        setSavingModalDrinks(false);
      }
    }
    const baseList = menuDrinkGroups?.[tier] || DEFAULT_MENU_DRINK_GROUPS[tier] || DEFAULT_MENU_DRINK_GROUPS['1'];
    setProdMenuDrinks(baseList.map((d) => ({ ...d })));
    setProdMenuDrinksCustomized(false);
    showToast(`İçecek listesi genel ${tier} kişilik şablona döndürüldü.`, 'info');
  };

  const canEditSiteContent = Boolean(
    adminUser && (
      isSuperAdmin ||
      (Array.isArray(adminUser.permissions) && adminUser.permissions.includes('site_content'))
    )
  );

  // Sekme erişim kontrolü (menüde gizli olan sekme içerikleri de açılamaz)
  const canAccessTab = (tabId) => {
    if (!adminUser) return false;
    if (isSuperAdmin) return true;
    const perms = Array.isArray(adminUser.permissions) ? adminUser.permissions : [];
    if (tabId === 'options') return perms.includes('options') || perms.includes('options_manage');
    if (tabId === 'logs') return perms.includes('settings') || perms.includes('users');
    return perms.includes(tabId);
  };

  useEffect(() => {
    if (!adminUser || isSuperAdmin) return;
    if (!canAccessTab(currentTab)) {
      const order = ['overview', 'orders', 'products', 'options', 'inventory', 'members', 'reviews', 'users', 'logs', 'site_content', 'settings'];
      const firstAllowed = order.find((t) => canAccessTab(t));
      if (firstAllowed && firstAllowed !== currentTab) setCurrentTab(firstAllowed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminUser, currentTab, isSuperAdmin]);

  // Excel / CSV Dışa Aktarma
  const exportOrdersToCsv = (orderList) => {
    if (!orderList || orderList.length === 0) {
      alert('Dışa aktarılacak sipariş bulunmuyor.');
      return;
    }
    const headers = ['Siparis No', 'Tarih', 'Musteri', 'Telefon', 'Mahalle / Adres', 'Odeme Yontemi', 'Tutar (TL)', 'Odeme Durumu', 'Siparis Durumu', 'Kurye', 'Notlar'];
    const rows = orderList.map(o => [
      `"${o.orderNumber || o.id}"`,
      `"${o.date || o.createdAt || ''}"`,
      `"${(o.customerName || '').replace(/"/g, '""')}"`,
      `"${(o.phone || '').replace(/"/g, '""')}"`,
      `"${(o.address || '').replace(/"/g, '""')}"`,
      `"${o.paymentMethod || 'Kapıda Nakit'}"`,
      `"${canViewRevenue ? Number(o.total || o.subtotal || 0).toFixed(2) : '***'}"`,
      `"${o.paymentStatus || 'Bekleniyor'}"`,
      `"${o.status || 'Yeni'}"`,
      `"${o.courierName || 'Atanmadı'}"`,
      `"${(o.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Sandvic_Diyari_Siparisler_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Günlük Z Raporu / Kasa Kapanış Çıktısı
  const printZReport = (ordersList) => {
    if (!canViewRevenue) {
      alert('Z Raporu ve ciro detaylarını görüntüleme yetkiniz bulunmamaktadır.');
      return;
    }
    const todayStr = new Date().toLocaleDateString('tr-TR');
    const todayOrders = ordersList.filter(o => o.date === todayStr || (o.createdAt && new Date(o.createdAt).toLocaleDateString('tr-TR') === todayStr));
    const list = todayOrders.length > 0 ? todayOrders : ordersList;

    const totalCount = list.length;
    const completed = list.filter(o => o.status === 'Teslim Edildi');
    const cancelled = list.filter(o => o.status === 'İptal Edildi' || o.status === 'İptal');
    const active = list.filter(o => o.status !== 'Teslim Edildi' && o.status !== 'İptal Edildi' && o.status !== 'İptal');

    const totalRevenue = completed.reduce((sum, o) => sum + Number(o.total || o.subtotal || 0), 0);
    const cashRevenue = completed.filter(o => (o.paymentMethod || '').toLowerCase().includes('nakit')).reduce((sum, o) => sum + Number(o.total || o.subtotal || 0), 0);
    const cardRevenue = completed.filter(o => (o.paymentMethod || '').toLowerCase().includes('kart')).reduce((sum, o) => sum + Number(o.total || o.subtotal || 0), 0);

    const productCounts = {};
    list.forEach(o => {
      if (Array.isArray(o.items)) {
        o.items.forEach(i => {
          const name = typeof i === 'string' ? i : i.name;
          const qty = typeof i === 'object' && i.quantity ? Number(i.quantity) : 1;
          productCounts[name] = (productCounts[name] || 0) + qty;
        });
      }
    });
    const topProducts = Object.entries(productCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

    const printWindow = window.open('', '_blank', 'width=380,height=600');
    if (!printWindow) {
      alert('Lütfen tarayıcınızın açılır pencerelerine (pop-up) izin veriniz.');
      return;
    }
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Günlük Z Raporu - Sandviç Diyarı</title>
        <style>
          body { font-family: 'Courier New', monospace; font-size: 11px; margin: 0; padding: 14px; color: #000; }
          .text-center { text-align: center; }
          .text-right { text-align: right; }
          .divider { border-top: 1px dashed #000; margin: 8px 0; }
          .double-divider { border-top: 2px dashed #000; margin: 8px 0; }
          .row { display: flex; justify-content: space-between; margin: 3px 0; }
          .bold { font-weight: bold; }
          .title { font-size: 15px; font-weight: bold; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="text-center">
          <div class="title">SANDVİÇ DİYARI</div>
          <div>Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR</div>
          <div>Tel: 0232 856 81 21 / 0552 104 55 35</div>
          <div class="bold" style="margin-top:6px;">*** GÜNLÜK Z RAPORU / KASA KAPANIŞI ***</div>
          <div>Tarih / Saat: ${new Date().toLocaleString('tr-TR')}</div>
        </div>
        <div class="double-divider"></div>
        <div class="row"><span>Toplam İşlem Adedi:</span><span class="bold">${totalCount} Sipariş</span></div>
        <div class="row"><span>Teslim Edilen:</span><span class="bold">${completed.length} Adet</span></div>
        <div class="row"><span>İptal Edilen:</span><span class="bold">${cancelled.length} Adet</span></div>
        <div class="row"><span>Bekleyen / Yoldaki:</span><span class="bold">${active.length} Adet</span></div>
        <div class="divider"></div>
        <div class="row"><span>Kapıda Nakit Tahsilat:</span><span class="bold">₺${cashRevenue.toFixed(2)}</span></div>
        <div class="row"><span>Kapıda Kart / POS:</span><span class="bold">₺${cardRevenue.toFixed(2)}</span></div>
        <div class="double-divider"></div>
        <div class="row bold" style="font-size:13px;">
          <span>KESİNLEŞEN TOPLAM CİRO:</span>
          <span>₺${totalRevenue.toFixed(2)}</span>
        </div>
        <div class="divider"></div>
        <div class="bold" style="margin-bottom:4px;">GÜNÜN EN ÇOK SATANLARI:</div>
        ${topProducts.map(([name, count]) => `<div class="row"><span>${name}</span><span class="bold">${count} Adet</span></div>`).join('')}
        <div class="double-divider"></div>
        <div class="text-center" style="margin-top:20px;">
          <div>Kasa / Şube Yetkilisi</div>
          <div style="margin-top:25px;">_______________________</div>
        </div>
        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // --------------------------------------------------------------------------
  // CİRO VE OPERASYONEL HESAPLAMALAR
  // --------------------------------------------------------------------------
  // Kesinleşmiş Ciro: Yalnızca teslim edilen ve elden tahsil edilenler
  const confirmedRevenue = orders
    .filter((o) => o.status === 'Teslim Edildi' && o.paymentStatus === 'Ödendi')
    .reduce((sum, o) => sum + (Number(o.total) || Number(o.subtotal) || 0), 0);

  // Beklenen Ciro: Aktif hazırlıkta/yoldaki siparişler
  const pendingRevenue = orders
    .filter((o) => o.status !== 'Teslim Edildi' && o.status !== 'İptal Edildi')
    .reduce((sum, o) => sum + (Number(o.total) || Number(o.subtotal) || 0), 0);

  const newOrdersCount = orders.filter((o) => o.status === 'Yeni' || o.status === 'Görüntülendi').length;
  // Kurye modülü kapalıyken kuryeye ait durumlarda kalmış siparişler mutfak sekmesinde görünmeye devam etmeli
  const isKitchenStage = (s) =>
    s === 'Onaylandı' ||
    s === 'Hazırlanıyor' ||
    (!isCourierEnabled && (s === 'Hazır' || s === 'Kurye Teslim Aldı' || s === 'Yolda'));
  const kitchenCount = orders.filter((o) => isKitchenStage(o.status)).length;
  const courierCount = orders.filter((o) => o.status === 'Hazır' || o.status === 'Kurye Teslim Aldı' || o.status === 'Yolda').length;
  const completedCount = orders.filter((o) => o.status === 'Teslim Edildi').length;
  const cancelledCount = orders.filter((o) => o.status === 'İptal Edildi').length;

  // Filtered Orders
  const filteredOrders = orders.filter((o) => {
    // Stage Filter
    let stageMatch = true;
    if (orderStageFilter === 'new') stageMatch = o.status === 'Yeni' || o.status === 'Görüntülendi';
    else if (orderStageFilter === 'kitchen') stageMatch = isKitchenStage(o.status);
    else if (orderStageFilter === 'courier') stageMatch = o.status === 'Hazır' || o.status === 'Kurye Teslim Aldı' || o.status === 'Yolda';
    else if (orderStageFilter === 'completed') stageMatch = o.status === 'Teslim Edildi';
    else if (orderStageFilter === 'cancelled') stageMatch = o.status === 'İptal Edildi';

    // Payment Method Filter
    let payMethodMatch = true;
    if (paymentMethodFilter !== 'all') {
      payMethodMatch = o.paymentMethod === paymentMethodFilter;
    }

    // Payment Status Filter
    let payStatusMatch = true;
    if (paymentStatusFilter !== 'all') {
      payStatusMatch = o.paymentStatus === paymentStatusFilter;
    }

    // Text Search
    const q = orderSearch.toLowerCase();
    const searchMatch =
      !q ||
      (o.orderNumber && o.orderNumber.toLowerCase().includes(q)) ||
      (o.customerName && o.customerName.toLowerCase().includes(q)) ||
      (o.phone && o.phone.includes(q)) ||
      (o.address && o.address.toLowerCase().includes(q));

    return stageMatch && payMethodMatch && payStatusMatch && searchMatch;
  });

  // Filtered Products Catalog (Kategori + Canlı Arama)
  const normalizedProductQuery = productSearch.trim().toLocaleLowerCase('tr-TR');
  const filteredProducts = products.filter((p) => {
    const catMatch = productFilter === 'all' || p.category === productFilter;
    if (!catMatch) return false;
    if (!normalizedProductQuery) return true;
    const haystack = [
      p.name,
      p.desc,
      p.description,
      p.badge,
      ...(Array.isArray(p.ingredients) ? p.ingredients : []),
      ...(Array.isArray(p.sandwichIngredients) ? p.sandwichIngredients : []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr-TR');
    return haystack.includes(normalizedProductQuery);
  });

  const safeOrdersPage = Math.min(
    ordersPage,
    Math.max(1, Math.ceil(filteredOrders.length / ordersPageSize))
  );
  const paginatedOrders = filteredOrders.slice(
    (safeOrdersPage - 1) * ordersPageSize,
    safeOrdersPage * ordersPageSize
  );

  const safeProductsPage = Math.min(
    productsPage,
    Math.max(1, Math.ceil(filteredProducts.length / productsPageSize))
  );
  const paginatedProducts = filteredProducts.slice(
    (safeProductsPage - 1) * productsPageSize,
    safeProductsPage * productsPageSize
  );

  // ----------------------------------------------------
  // LOGIN SCREEN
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
                <span className="text-[11px] text-amber-700 font-bold block">Restoran Operasyon Paneli (/panel)</span>
              </div>
            </div>
            <p className="text-[11px] text-stone-500 pt-1">
              Mutfak, kasa, sipariş ve stok personeli giriş ekranı
            </p>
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
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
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
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-stone-50/90 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-amber-500 focus:bg-white font-medium transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full bg-stone-900 hover:bg-black text-white text-xs font-semibold py-3 rounded-xl transition-colors cursor-pointer mt-2 shadow-md shadow-stone-900/20"
            >
              {isLoggingIn ? 'Giriş Yapılıyor...' : 'Panele Giriş Yap'}
            </button>
          </form>

          <div className="pt-2 border-t border-stone-200/70 text-center">
            <a href="/" className="text-stone-500 hover:text-stone-800 text-xs transition-colors font-medium">
              &larr; Müşteri Sitesine Git
            </a>
          </div>
        </div>

        {/* GLOBAL TOAST POPUP (Geri Bildirim & Durum Bildirimleri) */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold border ${
              toast.type === 'error'
                ? 'bg-rose-900 text-white border-rose-700 shadow-rose-950/20'
                : toast.type === 'info'
                ? 'bg-stone-900 text-white border-stone-700 shadow-stone-950/20'
                : 'bg-emerald-800 text-white border-emerald-600 shadow-emerald-950/20'
            }`}
          >
            <i
              className={`text-sm ${
                toast.type === 'error'
                  ? 'fa-solid fa-circle-exclamation text-rose-300'
                  : toast.type === 'info'
                  ? 'fa-solid fa-circle-info text-sky-300'
                  : 'fa-solid fa-circle-check text-emerald-300'
              }`}
            ></i>
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 text-stone-400 hover:text-white cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      )}

      <MessageModal />
      </div>
    );
  }

  // ----------------------------------------------------
  // DASHBOARD MAIN VIEW
  // ----------------------------------------------------
  const fontSizeClass =
    adminSettings?.fontSize === 'large'
      ? 'text-sm [&_.text-xs]:text-[13px] [&_.text-\\[10px\\]]:text-xs [&_.text-\\[11px\\]]:text-xs'
      : adminSettings?.fontSize === 'small'
      ? 'text-[11px] [&_.text-xs]:text-[11px]'
      : 'text-xs';

  return (
    <div className={`panel-themed-root min-h-screen w-full max-w-full overflow-x-hidden bg-brand-50/40 text-stone-900 flex font-poppins ${fontSizeClass} selection:bg-brand-500 selection:text-white transition-colors duration-200`}>
      {/* MOBILE BACKDROP OVERLAY */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs z-40 md:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      {/* COLLAPSIBLE SIDEBAR & MOBILE SLIDE-OVER DRAWER */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-white border-r border-brand-200/60 flex flex-col justify-between transition-all duration-300 ease-in-out overflow-hidden no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden
          ${mobileSidebarOpen ? 'translate-x-0 w-72 max-w-[85vw] shadow-2xl' : '-translate-x-full md:translate-x-0'}
          ${sidebarCollapsed ? 'md:w-20' : 'md:w-64'}
        `}
      >
        <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* Logo Header */}
          <div className="h-14 sm:h-16 px-3.5 flex items-center justify-between border-b border-brand-100 bg-brand-50/60">
            <div className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'md:justify-center md:w-full' : ''}`}>
              <button
                type="button"
                onClick={sidebarCollapsed ? toggleSidebar : undefined}
                className={`flex items-center justify-center shrink-0 ${
                  sidebarCollapsed ? 'cursor-pointer hover:scale-105 transition-all' : ''
                }`}
                title="Sandviç Diyarı"
              >
                <img
                  src="/logo.png?v=2"
                  alt="Sandviç Diyarı Logo"
                  className="h-7 w-auto object-contain drop-shadow-xs"
                />
              </button>
              <div className={`min-w-0 flex-1 ${sidebarCollapsed ? 'md:hidden' : ''}`}>
                <span className="font-extrabold text-sm block truncate text-stone-900 leading-tight">
                  Sandviç Diyarı
                </span>
                <span className="text-[10px] text-brand-600 font-bold block truncate">Sipariş Portalı</span>
              </div>
            </div>

            {/* Mobile Close Button */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="md:hidden text-stone-400 hover:text-stone-700 p-2 rounded-xl hover:bg-stone-100 transition-colors cursor-pointer"
              aria-label="Menüyü Kapat"
            >
              <i className="fa-solid fa-xmark text-lg"></i>
            </button>
          </div>

          {/* Navigation Items (Kategorize Edilmiş Mantıksal Gruplar) */}
          <nav className={`p-2 space-y-1.5 ${sidebarCollapsed ? 'md:px-2' : ''}`}>
            {[
              {
                category: 'Canlı Operasyon',
                collapsible: false,
                items: [
                  {
                    id: 'overview',
                    label: 'Genel Bakış',
                    icon: 'fa-solid fa-chart-pie',
                    iconColor: 'text-emerald-600 bg-emerald-50 group-hover:bg-emerald-100/80',
                    activeIconColor: 'text-emerald-300 bg-white/15',
                    badge: 'Canlı',
                    badgeColor: 'bg-emerald-50 text-emerald-700 font-bold',
                  },
                  {
                    id: 'orders',
                    label: 'Sipariş Yönetimi',
                    icon: 'fa-solid fa-list-check',
                    iconColor: 'text-orange-600 bg-orange-50 group-hover:bg-orange-100/80',
                    activeIconColor: 'text-orange-300 bg-white/15',
                    badge: newOrdersCount > 0 ? `${newOrdersCount} Yeni` : orders.length,
                    badgeColor: newOrdersCount > 0 ? 'bg-red-500 text-white animate-pulse' : 'bg-stone-100 text-stone-600',
                  },
                ],
              },
              {
                category: 'Menü & Mutfak',
                collapsible: true,
                icon: 'fa-solid fa-utensils',
                sectionIconColor: 'text-amber-600 bg-amber-50',
                items: [
                  {
                    id: 'products',
                    label: 'Menü & Ürünler',
                    icon: 'fa-solid fa-burger',
                    iconColor: 'text-amber-600 bg-amber-50 group-hover:bg-amber-100/80',
                    activeIconColor: 'text-amber-300 bg-white/15',
                    badge: products.length,
                    badgeColor: 'bg-stone-100 text-stone-600',
                  },
                  {
                    id: 'options',
                    label: 'Soslar & Ekstralar',
                    icon: 'fa-solid fa-bottle-droplet',
                    iconColor: 'text-rose-600 bg-rose-50 group-hover:bg-rose-100/80',
                    activeIconColor: 'text-rose-300 bg-white/15',
                    badge: 'Özelleştirme',
                    badgeColor: 'bg-amber-50 text-amber-700 font-bold',
                  },
                  {
                    id: 'inventory',
                    label: 'Stok Yönetimi',
                    icon: 'fa-solid fa-boxes-stacked',
                    iconColor: 'text-teal-600 bg-teal-50 group-hover:bg-teal-100/80',
                    activeIconColor: 'text-teal-300 bg-white/15',
                    badge: products.filter(p => p.isAvailable === false).length > 0
                      ? `${products.filter(p => p.isAvailable === false).length} Kapalı`
                      : null,
                    badgeColor: 'bg-rose-500 text-white font-bold animate-pulse',
                  },
                ],
              },
              {
                category: 'Müşteri & İletişim',
                collapsible: true,
                icon: 'fa-solid fa-comments',
                sectionIconColor: 'text-sky-600 bg-sky-50',
                items: [
                  {
                    id: 'members',
                    label: 'Üye Yönetimi',
                    icon: 'fa-solid fa-users',
                    iconColor: 'text-blue-600 bg-blue-50 group-hover:bg-blue-100/80',
                    activeIconColor: 'text-sky-300 bg-white/15',
                    badge: 'Müşteriler',
                    badgeColor: 'bg-indigo-50 text-indigo-700 font-bold',
                  },
                  {
                    id: 'reviews',
                    label: 'Geri Bildirimler',
                    icon: 'fa-solid fa-star',
                    iconColor: 'text-yellow-500 bg-yellow-50 group-hover:bg-yellow-100/80',
                    activeIconColor: 'text-yellow-300 bg-white/15',
                    badge: adminReviews.filter(r => r.isApproved !== true).length > 0
                      ? `${adminReviews.filter(r => r.isApproved !== true).length} Yeni`
                      : adminFeedbacks.length > 0
                      ? `${adminFeedbacks.length} Mesaj`
                      : adminReviews.length > 0
                      ? adminReviews.length
                      : null,
                    badgeColor: adminReviews.filter(r => r.isApproved !== true).length > 0
                      ? 'bg-amber-500 text-white font-bold animate-pulse'
                      : 'bg-stone-100 text-stone-600',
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
                    activeIconColor: 'text-indigo-300 bg-white/15',
                  },
                  {
                    id: 'logs',
                    label: 'İşlem Logları',
                    icon: 'fa-solid fa-clock-rotate-left',
                    iconColor: 'text-violet-600 bg-violet-50 group-hover:bg-violet-100/80',
                    activeIconColor: 'text-violet-300 bg-white/15',
                    badge: 'Canlı',
                    badgeColor: 'bg-indigo-50 text-indigo-700 font-bold',
                  },
                  {
                    id: 'site_content',
                    label: 'Vitrin & Sayfa Düzeni',
                    icon: 'fa-solid fa-paintbrush',
                    iconColor: 'text-pink-600 bg-pink-50 group-hover:bg-pink-100/80',
                    activeIconColor: 'text-pink-300 bg-white/15',
                  },
                  {
                    id: 'settings',
                    label: 'Sistem Ayarları',
                    icon: 'fa-solid fa-sliders',
                    iconColor: 'text-cyan-600 bg-cyan-50 group-hover:bg-cyan-100/80',
                    activeIconColor: 'text-cyan-300 bg-white/15',
                  },
                ],
              },
            ].map((section, sIdx) => {
              // Kullanıcı yetki filtreleme
              const filteredItems = section.items.filter((item) => {
                if (isSuperAdmin) return true;
                if (!adminUser?.permissions || !Array.isArray(adminUser.permissions)) return false;
                if (item.id === 'options') {
                  return adminUser.permissions.includes('options') || adminUser.permissions.includes('options_manage');
                }
                if (item.id === 'logs') {
                  return adminUser.permissions.includes('settings') || adminUser.permissions.includes('users');
                }
                return adminUser.permissions.includes(item.id);
              });

              if (filteredItems.length === 0) return null;

              const isCollapsible = section.collapsible === true;
              const isSectionOpen = !isCollapsible || Boolean(openMenuSections[section.category]);
              const hasActiveChild = filteredItems.some((item) => currentTab === item.id);
              const urgentBadgeItem = isCollapsible
                ? filteredItems.find((item) => item.badge && String(item.badgeColor || '').includes('animate-pulse'))
                : null;

              return (
                <div key={section.category || sIdx} className="space-y-0.5">
                  {/* Kategori Başlığı: Canlı Operasyon sabit açık, diğerleri açılır-kapanır */}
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
                      <span className="flex items-center gap-1.5 shrink-0">
                        {!isSectionOpen && urgentBadgeItem && (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${urgentBadgeItem.badgeColor}`}>
                            {urgentBadgeItem.badge}
                          </span>
                        )}
                        <i
                          className={`fa-solid fa-chevron-down text-[9.5px] transition-transform duration-200 ${
                            isSectionOpen ? 'rotate-180 text-stone-600' : 'text-stone-400'
                          }`}
                        ></i>
                      </span>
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
                      {filteredItems.map((item) => {
                        const active = currentTab === item.id;
                        const isUrgentBadge = String(item.badgeColor || '').includes('animate-pulse');
                        return (
                          <button
                            key={item.id}
                            onMouseEnter={item.id === 'inventory' ? preloadInventoryTab : undefined}
                            onFocus={item.id === 'inventory' ? preloadInventoryTab : undefined}
                            onClick={() => {
                              setCurrentTab(item.id);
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
                              <span className={`text-[9.5px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${sidebarCollapsed ? 'md:hidden inline' : ''} ${active && !isUrgentBadge ? 'bg-white/20 text-white' : item.badgeColor}`}>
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

        {/* Footer controls */}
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
            {(adminUser?.role === 'Süper Yönetici' ||
              canViewRevenue ||
              (Array.isArray(adminUser?.permissions) &&
                (adminUser.permissions.includes('users') || adminUser.permissions.includes('settings')))) && (
              <a
                href="/yonetici"
                onClick={() => setMobileSidebarOpen(false)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100 font-bold transition-colors ${
                  sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
                }`}
                title="Yönetici Merkezi (Kasa, Kullanıcılar & Sistem Ayarları)"
              >
                <i className="fa-solid fa-crown text-[11px] w-4 text-center text-indigo-600"></i>
                <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Yönetici Merkezi (/yonetici)</span>
              </a>
            )}
            {isCourierEnabled && (
              <a
                href="/kurye"
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileSidebarOpen(false)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-amber-700 bg-amber-50/70 hover:bg-amber-100/80 font-bold transition-colors ${
                  sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
                }`}
                title="Kurye Teslimat Panelini Aç"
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
              title="Müşteri Sitesini Aç"
            >
              <i className="fa-solid fa-arrow-up-right-from-square text-[11px] w-4 text-center"></i>
              <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Müşteri Sitesini Aç</span>
            </a>
            <button
              onClick={() => {
                setMobileSidebarOpen(false);
                handleLogout();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-red-600 hover:bg-red-50 transition-colors cursor-pointer text-left ${
                sidebarCollapsed ? 'md:w-9 md:h-9 md:justify-center md:px-0' : ''
              }`}
              title="Oturumu Kapat"
            >
              <i className="fa-solid fa-arrow-right-from-bracket text-[11px] w-4 text-center"></i>
              <span className={`truncate ${sidebarCollapsed ? 'md:hidden' : ''}`}>Oturumu Kapat</span>
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTAINER (Full width on mobile, offset on desktop) */}
      <div className={`flex-1 min-w-0 w-full flex flex-col min-h-screen transition-all duration-300 ease-in-out pb-24 md:pb-6 ${
        sidebarCollapsed ? 'md:ml-20' : 'md:ml-64'
      }`}>
        {/* KITCHEN LOUD CONTINUOUS POS BELL & EMERGENCY VISUAL ALERT */}
        <KitchenPosBell
          orders={orders}
          products={products}
          onOpenOrderDetail={handleOpenDetail}
          onAcceptOrder={(id) => handleProgressStatus(id, 'Hazırlanıyor')}
        />

        {/* TOP BAR & QUICK ACTIONS */}
        <header className="min-h-14 sm:h-16 py-2 bg-white border-t-[3px] border-t-brand-600 border-b border-brand-200/60 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sticky top-0 z-20 shadow-xs transition-colors">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {/* Mobile Hamburger Drawer Button */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-900 font-bold transition-all shadow-2xs cursor-pointer active:scale-95 shrink-0"
              aria-label="Menüyü Aç"
              title="Yönetim Menüsünü Aç"
            >
              <i className="fa-solid fa-bars text-sm text-brand-600"></i>
            </button>

            <img
              src="/logo.png?v=2"
              alt="Sandviç Diyarı"
              className="md:hidden h-7 w-auto object-contain shrink-0 drop-shadow-2xs"
            />

            {/* Desktop Sidebar Toggle Button */}
            <button
              type="button"
              onClick={toggleSidebar}
              className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 border border-brand-200 text-brand-900 font-bold transition-all shadow-2xs cursor-pointer active:scale-95 group shrink-0"
              title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
              aria-label="Menü Aç / Kapat"
            >
              <i className={`fa-solid ${sidebarCollapsed ? 'fa-bars-staggered' : 'fa-bars'} text-sm text-brand-600`}></i>
              <span className="text-xs font-bold text-brand-900">
                {sidebarCollapsed ? 'Menüyü Aç' : 'Menü'}
              </span>
            </button>

            <h2 className="font-bold text-stone-900 text-xs sm:text-sm truncate min-w-0">
              {currentTab === 'overview' && 'Genel Bakış & Performans'}
              {currentTab === 'orders' && 'Sipariş Durumu & Operasyon'}
              {currentTab === 'members' && 'Kayıtlı Üye & Müşteri Yönetimi'}
              {currentTab === 'inventory' && 'Stok & Satış Yönetimi'}
              {currentTab === 'products' && 'Menü & Ürün Yönetimi'}
              {currentTab === 'options' && 'Soslar, Ekstralar & Sepet Seçenekleri'}
              {currentTab === 'users' && 'Kullanıcılar & Rol Modelleri Yönetimi'}
              {currentTab === 'reviews' && 'Müşteri Değerlendirmeleri'}
              {currentTab === 'logs' && 'Kullanıcı İşlem & Güvenlik Logları'}
              {currentTab === 'site_content' && 'Sayfa Düzenleri & Vitrin Stüdyosu'}
              {currentTab === 'settings' && (
                selectedSettingsSubTab === 'delivery' ? 'Sistem Ayarları • Teslimat & Mesafe Tarifesi' :
                selectedSettingsSubTab === 'sound' ? 'Sistem Ayarları • Ses & Sipariş Bildirimleri' :
                selectedSettingsSubTab === 'receipt' ? 'Sistem Ayarları • Fiş & Adisyon Baskısı' :
                selectedSettingsSubTab === 'qr' ? 'Sistem Ayarları • QR Kod & Masa Kartı Yönetimi' :
                selectedSettingsSubTab === 'seo' ? 'Sistem Ayarları • SEO & Meta Ayarları' :
                selectedSettingsSubTab === 'system' ? 'Sistem Ayarları • Yedekleme & Sistem' :
                'Sistem Ayarları • Arayüz & Renk Seçenekleri'
              )}
            </h2>
          </div>

          {/* SAĞ TARAF: OPERASYON ÖZETİ & SADE AYARLAR MENÜSÜ */}
          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            {/* Operasyon Ticker (Desktop) */}
            <div className="hidden lg:flex items-center gap-6 text-stone-600 text-xs pr-4 border-r border-stone-200">
              <div>
                <span className="text-stone-400 block text-[10px]">Yeni / Bekleyen</span>
                <span className="font-bold text-red-600">{newOrdersCount} Sipariş</span>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">{isCourierEnabled ? 'Mutfak / Kurye' : 'Mutfakta'}</span>
                <span className="font-bold text-amber-600">{isCourierEnabled ? `${kitchenCount} / ${courierCount}` : `${kitchenCount} Sipariş`}</span>
              </div>
              <div>
                <span className="text-stone-400 block text-[10px]">Teslim Edilen</span>
                <span className="font-bold text-emerald-700">{completedCount} Adet</span>
              </div>
            </div>

            {/* Sade Ayarlar Açılır Menüsü */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMobileActionsOpen((v) => !v)}
                className={`relative h-9 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs active:scale-95 ${
                  orderPause.paused
                    ? 'px-3 bg-rose-600 hover:bg-rose-700 border-rose-700 text-white animate-pulse'
                    : mobileActionsOpen
                    ? 'w-9 bg-brand-600 border-brand-600 text-white'
                    : 'w-9 bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
                }`}
                aria-label="Hızlı Ayarlar"
                title="Hızlı Ayarlar (Canlı, Sipariş, Ses, Tema, Vitrin)"
              >
                <i
                  className={`fa-solid fa-gear text-sm transition-transform duration-200 ${
                    mobileActionsOpen ? 'rotate-90' : ''
                  }`}
                ></i>
                {orderPause.paused ? (
                  <span className="hidden sm:inline">Durduruldu</span>
                ) : (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white animate-pulse"></span>
                )}
              </button>

              {mobileActionsOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMobileActionsOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 z-50 w-64 max-w-[calc(100vw-1.5rem)] bg-white border border-stone-200 rounded-2xl shadow-xl p-2.5 divide-y divide-stone-100">
                    {/* 1. Durum + Ses & Yenile Hızlı İkonları */}
                    <div className="pb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span>Canlı</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSoundEnabled(!soundEnabled)}
                          title={soundEnabled ? 'Sesli Uyarılar Açık (Kapat)' : 'Sesli Uyarılar Kapalı (Aç)'}
                          className={`w-7 h-7 rounded-lg border text-xs flex items-center justify-center transition-colors cursor-pointer ${
                            soundEnabled
                              ? 'bg-brand-50 border-brand-200 text-brand-700'
                              : 'bg-stone-50 border-stone-200 text-stone-400'
                          }`}
                        >
                          <i className={soundEnabled ? 'fa-solid fa-volume-high text-[11px]' : 'fa-solid fa-volume-xmark text-[11px]'}></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            fetchOrders();
                            setMobileActionsOpen(false);
                          }}
                          title="Siparişleri Yenile"
                          className="w-7 h-7 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600 text-xs flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <i className={`fa-solid fa-rotate-right text-[11px] ${loadingOrders ? 'fa-spin text-brand-600' : ''}`}></i>
                        </button>
                      </div>
                    </div>

                    {/* 2. Sipariş Alımı */}
                    <div className="py-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-stone-700">Sipariş Alımı</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            orderPause.paused ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {orderPause.paused
                            ? orderPause.remainingMinutes > 0
                              ? `Durdu (${orderPause.remainingMinutes} dk)`
                              : 'Durduruldu'
                            : 'Açık'}
                        </span>
                      </div>

                      {orderPause.paused ? (
                        <button
                          type="button"
                          disabled={pauseSaving}
                          onClick={() => {
                            handleSetOrderPause(null);
                            setMobileActionsOpen(false);
                          }}
                          className="w-full py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <i className="fa-solid fa-play text-[9px]"></i>
                          <span>Tekrar Aç</span>
                        </button>
                      ) : (
                        <div className="grid grid-cols-4 gap-1">
                          {[
                            { m: 15, label: '15 dk' },
                            { m: 30, label: '30 dk' },
                            { m: 60, label: '1 sa' },
                            { m: 0, label: 'Süresiz' }
                          ].map((opt) => (
                            <button
                              key={opt.m}
                              type="button"
                              disabled={pauseSaving}
                              onClick={() => {
                                handleSetOrderPause(opt.m);
                                setMobileActionsOpen(false);
                              }}
                              className="py-1 rounded-lg bg-stone-50 hover:bg-rose-50 border border-stone-200 hover:border-rose-200 text-stone-600 hover:text-rose-700 text-[10px] font-bold cursor-pointer text-center transition-colors disabled:opacity-60"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 3. Tema Rengi */}
                    <div className="py-2">
                      <ThemeColorPicker
                        variant="inline"
                        onThemeChanged={() => {
                          showToast('Arayüz renk teması güncellendi! 🎨', 'success');
                        }}
                      />
                    </div>

                    {/* 4. Sayfa Düzenleri & Vitrin */}
                    {canEditSiteContent && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileActionsOpen(false);
                            setSiteEditorDrawerOpen(true);
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold cursor-pointer transition-colors"
                        >
                          <span className="flex items-center gap-2">
                            <i className="fa-solid fa-paintbrush text-[11px]"></i>
                            <span>Sayfa Düzenleri &amp; Vitrin</span>
                          </span>
                          <i className="fa-solid fa-chevron-right text-[10px] opacity-70"></i>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* MOBİL & TABLET ÖZET BAR (Sadece lg altı ekranlarda görünür) */}
        <div className="lg:hidden bg-white border-b border-stone-200 px-3 py-2 grid grid-cols-3 gap-2 text-center">
          <div className="bg-stone-50 rounded-lg py-1 px-2 border border-stone-100 min-w-0">
            <span className="text-stone-400 block text-[9px] uppercase font-semibold truncate">Yeni Bekleyen</span>
            <span className="font-bold text-red-600 text-[11px] sm:text-xs block truncate">{newOrdersCount} Sipariş</span>
          </div>
          <div className="bg-stone-50 rounded-lg py-1 px-2 border border-stone-100 min-w-0">
            <span className="text-stone-400 block text-[9px] uppercase font-semibold truncate">{isCourierEnabled ? 'Mutfak / Kurye' : 'Mutfakta'}</span>
            <span className="font-bold text-amber-600 text-[11px] sm:text-xs block truncate">{isCourierEnabled ? `${kitchenCount} / ${courierCount}` : `${kitchenCount} Adet`}</span>
          </div>
          <div className="bg-stone-50 rounded-lg py-1 px-2 border border-stone-100 min-w-0">
            <span className="text-stone-400 block text-[9px] uppercase font-semibold truncate">Teslim Edilen</span>
            <span className="font-bold text-emerald-700 text-[11px] sm:text-xs block truncate">{completedCount} Adet</span>
          </div>
        </div>

        {/* TAB 0: GENEL BAKIŞ & İŞLETME PERFORMANSI */}
        {currentTab === 'overview' && (
          <OverviewDashboard
            orders={orders}
            products={products}
            canViewRevenue={canViewRevenue}
            isCourierEnabled={isCourierEnabled}
            onOpenOrderDetail={handleOpenDetail}
            onAcceptOrder={(id) => handleProgressStatus(id, 'Hazırlanıyor')}
            onNavigateToOrders={(targetStage) => {
              setCurrentTab('orders');
              if (targetStage) {
                if (targetStage === 'new') setOrderStageFilter('new');
                else if (targetStage === 'kitchen') setOrderStageFilter('kitchen');
                else if (targetStage === 'courier') setOrderStageFilter('courier');
                else if (targetStage === 'delivered') setOrderStageFilter('completed');
                else if (targetStage === 'cancelled') setOrderStageFilter('cancelled');
                else setOrderStageFilter('all');
              }
            }}
            onRefresh={fetchOrders}
            onExportCsv={() => exportOrdersToCsv(orders)}
            onPrintZReport={() => printZReport(orders)}
            loading={loadingOrders}
          />
        )}

        {/* TAB 1: SİPARİŞ YÖNETİMİ & OPERASYON */}
        {currentTab === 'orders' && (
          <div className="p-3 sm:p-5 lg:p-6 space-y-4 w-full min-w-0">
            {/* Üst Satır: Sol Durum Sekmeleri + Sağ 4 Kompakt Özet Kartı */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              {/* MOBİL: Ekrana tam oturan Açılır Menü */}
              <div className="sm:hidden bg-white p-1.5 rounded-xl border border-stone-200/90 shadow-2xs">
                <select
                  value={orderStageFilter}
                  onChange={(e) => setOrderStageFilter(e.target.value)}
                  className="app-select w-full bg-stone-50 hover:bg-white border border-stone-300 hover:border-brand-500 text-stone-900 text-xs font-bold rounded-xl px-3 py-2 cursor-pointer shadow-2xs"
                >
                  <option value="all">Tüm Siparişler ({orders.length})</option>
                  <option value="new">Yeni ({newOrdersCount})</option>
                  <option value="kitchen">Hazırlanıyor ({kitchenCount})</option>
                  {isCourierEnabled && <option value="courier">Kuryede ({courierCount})</option>}
                  <option value="completed">Teslim Edilen ({completedCount})</option>
                  <option value="cancelled">İptal Edilen ({cancelledCount})</option>
                </select>
              </div>

              {/* MASAÜSTÜ: Temiz Yatay Segmented Sekme Çubuğu */}
              <div className="hidden sm:inline-flex flex-wrap items-center gap-1 bg-stone-100/90 border border-stone-200/80 p-1 rounded-xl self-start">
                {[
                  { id: 'all', label: 'Tüm Siparişler', count: orders.length },
                  { id: 'new', label: 'Yeni', count: newOrdersCount, alert: newOrdersCount > 0 },
                  { id: 'kitchen', label: 'Hazırlanıyor', count: kitchenCount },
                  ...(isCourierEnabled ? [{ id: 'courier', label: 'Kuryede', count: courierCount }] : []),
                  { id: 'completed', label: 'Teslim Edilen', count: completedCount },
                  { id: 'cancelled', label: 'İptal Edilen', count: cancelledCount },
                ].map((st) => {
                  const isActive = orderStageFilter === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderStageFilter(st.id)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-stone-600 hover:text-stone-900 hover:bg-white/80'
                      }`}
                    >
                      {st.alert && !isActive && (
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                      )}
                      <span>
                        {st.label} ({st.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Sağ 4 Özet KPI Kartı */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setOrderStageFilter('new')}
                  className={`text-left bg-white rounded-xl border px-3.5 py-2.5 min-w-[118px] transition-all cursor-pointer shadow-2xs hover:shadow-xs ${
                    orderStageFilter === 'new' ? 'border-slate-400 ring-2 ring-slate-900/10' : 'border-stone-200/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500">
                    <span className={`w-2 h-2 rounded-full ${newOrdersCount > 0 ? 'bg-rose-500 animate-pulse' : 'bg-slate-400'}`}></span>
                    <span>Yeni / Bekleyen</span>
                  </div>
                  <div className="text-lg font-black text-slate-900 mt-0.5 leading-tight">{newOrdersCount}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderStageFilter('kitchen')}
                  className={`text-left bg-white rounded-xl border px-3.5 py-2.5 min-w-[118px] transition-all cursor-pointer shadow-2xs hover:shadow-xs ${
                    orderStageFilter === 'kitchen' ? 'border-amber-400 ring-2 ring-amber-500/15' : 'border-stone-200/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500">
                    <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                    <span>Hazırlanıyor</span>
                  </div>
                  <div className="text-lg font-black text-amber-600 mt-0.5 leading-tight">{kitchenCount}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderStageFilter('completed')}
                  className={`text-left bg-white rounded-xl border px-3.5 py-2.5 min-w-[118px] transition-all cursor-pointer shadow-2xs hover:shadow-xs ${
                    orderStageFilter === 'completed' ? 'border-emerald-400 ring-2 ring-emerald-500/15' : 'border-stone-200/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500">
                    <i className="fa-solid fa-circle-check text-emerald-500 text-[11px]"></i>
                    <span>Teslim Edilen</span>
                  </div>
                  <div className="text-lg font-black text-emerald-600 mt-0.5 leading-tight">{completedCount}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setOrderStageFilter('cancelled')}
                  className={`text-left bg-white rounded-xl border px-3.5 py-2.5 min-w-[118px] transition-all cursor-pointer shadow-2xs hover:shadow-xs ${
                    orderStageFilter === 'cancelled' ? 'border-rose-400 ring-2 ring-rose-500/15' : 'border-stone-200/90'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-500">
                    <i className="fa-solid fa-circle-xmark text-rose-500 text-[11px]"></i>
                    <span>İptal Edilen</span>
                  </div>
                  <div className="text-lg font-black text-rose-600 mt-0.5 leading-tight">{cancelledCount}</div>
                </button>
              </div>
            </div>

            {/* Arama, Filtre & Dışa Aktarma Çubuğu */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 bg-white p-3 rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
                {/* Search */}
                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Sipariş no, müşteri adı, telefon..."
                    className="w-full bg-white border border-stone-200 rounded-xl pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-slate-400 font-medium text-stone-800 placeholder:text-stone-400"
                  />
                  <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
                </div>

                {/* Filter dropdowns */}
                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <select
                    value={paymentMethodFilter}
                    onChange={(e) => setPaymentMethodFilter(e.target.value)}
                    className="app-select bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 rounded-xl px-3 py-2 text-xs text-stone-700 font-semibold focus:ring-2 focus:ring-slate-900/10 cursor-pointer truncate"
                  >
                    <option value="all">Yöntem: Tüm Yöntemler</option>
                    <option value="Kapıda Nakit">Yöntem: Kapıda Nakit</option>
                    <option value="Kredi Kartı">Yöntem: Kapıda Kart / POS</option>
                  </select>

                  <select
                    value={paymentStatusFilter}
                    onChange={(e) => setPaymentStatusFilter(e.target.value)}
                    className="app-select bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 rounded-xl px-3 py-2 text-xs text-stone-700 font-semibold focus:ring-2 focus:ring-slate-900/10 cursor-pointer truncate"
                  >
                    <option value="all">Durum: Tüm Durumlar</option>
                    <option value="Bekleniyor">Durum: Bekleniyor</option>
                    <option value="Ödendi">Durum: Ödendi</option>
                    <option value="İade Edildi">Durum: İade Edildi</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-stone-100">
                <span className="text-xs text-stone-500 font-medium whitespace-nowrap">
                  <strong className="text-stone-800">{filteredOrders.length}</strong> sipariş listeleniyor
                </span>

                <button
                  type="button"
                  onClick={() => exportOrdersToCsv(filteredOrders)}
                  className="bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 hover:border-stone-300 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                  title="Seçili Siparişleri Excel / CSV Olarak İndir"
                >
                  <i className="fa-solid fa-download text-stone-600 text-[11px]"></i>
                  <span>Excel / CSV Dışa Aktar</span>
                </button>
              </div>
            </div>

            {/* Sipariş Kartları Listesi */}
            <div className="space-y-3.5">
              {filteredOrders.length === 0 ? (
                <div className="bg-white rounded-2xl border border-stone-200 p-12 text-center text-stone-400 space-y-2">
                  <i className="fa-solid fa-inbox text-4xl text-stone-300"></i>
                  <p className="font-semibold text-stone-600">Seçili filtrelere uygun sipariş bulunamadı.</p>
                </div>
              ) : (
                paginatedOrders.map((order) => {
                  const statusConf = STATUS_CONFIG[order.status] || STATUS_CONFIG['Yeni'];
                  const nextAction = getNextStep(order.status, isCourierEnabled);
                  const isTerminal = order.status === 'Teslim Edildi' || order.status === 'İptal Edildi';
                  const isNewUnviewed = order.status === 'Yeni' && !order.isViewed;

                  const initials = (order.customerName || 'MŞ')
                    .split(' ')
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((n) => n[0]?.toUpperCase())
                    .join('');

                  const leftAccentClass =
                    order.status === 'Teslim Edildi'
                      ? 'bg-emerald-500'
                      : order.status === 'İptal Edildi'
                      ? 'bg-rose-400'
                      : order.status === 'Yolda' || order.status === 'Kurye Teslim Aldı'
                      ? 'bg-sky-500'
                      : order.status === 'Hazırlanıyor' || order.status === 'Hazır'
                      ? 'bg-amber-500'
                      : 'bg-rose-500';

                  const parsedItems = Array.isArray(order.items)
                    ? order.items.map((item) => {
                        if (typeof item === 'string') {
                          const match = item.match(/^(\d+)x\s+(.+)$/i);
                          return match
                            ? { qty: Number(match[1]), name: match[2], details: '' }
                            : { qty: 1, name: item, details: '' };
                        }
                        return {
                          qty: Number(item.quantity || 1),
                          name: item.name || 'Ürün',
                          details: item.details || '',
                        };
                      })
                    : String(order.items || '')
                        .split('|')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .map((s) => {
                          const match = s.match(/^(\d+)x\s+(.+)$/i);
                          return match
                            ? { qty: Number(match[1]), name: match[2], details: '' }
                            : { qty: 1, name: s, details: '' };
                        });

                  const isPosPayment =
                    (order.paymentMethod || '').toLowerCase().includes('pos') ||
                    (order.paymentMethod || '').toLowerCase().includes('kart');

                  const rawNotesStr = String(order.notes || order.orderNote || '');
                  const parsedDelivery = parseDeliveryDistanceTag(rawNotesStr);
                  const parsedRegionCheck = parseRegionCheckTag(parsedDelivery.cleanNote);
                  const approvalInfo = parseOrderApprovalInfo(parsedRegionCheck.cleanNote);
                  const prefersPhoneConfirm = approvalInfo.isPhone;
                  const prefersWhatsappConfirm = approvalInfo.isWhatsapp;
                  const cleanCustomerNote = approvalInfo.cleanedNote;

                  const formattedOrderTotal = Number(order.total || order.subtotal || 0).toLocaleString('tr-TR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  });

                  return (
                    <div
                      key={order.id}
                      className={`rounded-2xl border shadow-2xs hover:shadow-md transition-all flex flex-row overflow-hidden bg-white ${
                        isNewUnviewed
                          ? 'border-rose-400 ring-2 ring-rose-400/20'
                          : 'border-stone-200/90'
                      }`}
                    >
                      {/* İnce Sol Durum Şeridi */}
                      <div className={`w-1.5 shrink-0 ${leftAccentClass}`} />

                      {/* Kart İçeriği */}
                      <div className="p-4 sm:px-5 sm:py-4 flex-1 min-w-0 space-y-4">
                        {/* Üst Satır: Sipariş Kodu, Durum, Ödeme | Zaman & Tutar */}
                        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-stone-100">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="bg-stone-100 text-stone-900 border border-stone-200/80 font-mono font-black text-xs px-2.5 py-1 rounded-lg tracking-wide">
                              #{order.orderNumber || order.id}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${statusConf.bg} ${statusConf.text} ${statusConf.border}`}
                            >
                              <i className={`${statusConf.icon || 'fa-solid fa-circle'} text-[10px]`}></i>
                              <span>{statusConf.label}</span>
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                                isPosPayment
                                  ? 'bg-indigo-50/80 text-indigo-700 border-indigo-200/80'
                                  : 'bg-amber-50/80 text-amber-800 border-amber-200/80'
                              }`}
                            >
                              <i className={`fa-regular ${isPosPayment ? 'fa-credit-card' : 'fa-money-bill-1'} text-[11px]`}></i>
                              <span>
                                {order.paymentMethod || 'Kapıda Nakit'} &bull; {order.paymentStatus || 'Bekleniyor'}
                              </span>
                            </span>

                            {isNewUnviewed && (
                              <span className="text-[10px] bg-rose-600 text-white font-extrabold px-2 py-0.5 rounded-full animate-pulse">
                                YENİ
                              </span>
                            )}

                            {(order.isScheduled || order.scheduledFor) && (
                              <span className="bg-amber-100 text-amber-900 border border-amber-300 font-bold px-2 py-0.5 rounded-md text-[10px] inline-flex items-center gap-1">
                                <i className="fa-solid fa-clock text-amber-700"></i>
                                {order.scheduledFor || '10:00 Açılış'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 ml-auto">
                            {order.isViewed && order.status !== 'Teslim Edildi' && (
                              <span className="text-[11px] text-stone-400 font-medium hidden sm:inline-flex items-center gap-1">
                                <i className="fa-regular fa-eye"></i>
                                <span>{order.viewedBy ? `${order.viewedBy} gördü` : 'Görüldü'}</span>
                              </span>
                            )}

                            <span className="text-xs text-stone-400 font-medium inline-flex items-center gap-1">
                              <i className="fa-regular fa-clock text-[11px]"></i>
                              <span>{formatElapsedTime(order.createdAt)}</span>
                            </span>

                            <BlurredAmount
                              canView={canViewRevenue}
                              amount={`₺${formattedOrderTotal}`}
                              className="text-lg font-black text-stone-950 tracking-tight"
                            />
                          </div>
                        </div>

                        {/* 3 Sütunlu Gövde: 1) Müşteri & Adres | 2) Sipariş İçeriği | 3) Müşteri Notu & Butonlar */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                          {/* SÜTUN 1: Müşteri, İletişim, Adres & Kurye */}
                          <div className="lg:col-span-4 space-y-2.5 min-w-0">
                            <div className="flex items-start gap-3">
                              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center font-extrabold text-xs shrink-0 shadow-xs">
                                {initials}
                              </span>
                              <div className="min-w-0 space-y-1.5">
                                <div className="font-bold text-stone-900 text-sm leading-tight truncate">
                                  {order.customerName}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {order.phone && (
                                    <a
                                      href={`tel:${order.phone}`}
                                      className="inline-flex items-center gap-1 text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200/80 px-2 py-0.5 rounded-lg font-bold text-[11px] transition-colors"
                                      title="Müşteriyi Ara"
                                    >
                                      <i className="fa-solid fa-phone text-[9.5px]"></i>
                                      <span>{order.phone}</span>
                                    </a>
                                  )}

                                  {order.phone && (
                                    <a
                                      href={buildWhatsAppOrderConfirmUrl(order)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 px-2 py-0.5 rounded-lg font-bold text-[11px] transition-colors cursor-pointer"
                                      title="WhatsApp ile Sipariş Onay Mesajı Gönder"
                                    >
                                      <i className="fa-brands fa-whatsapp text-xs"></i>
                                      <span>{prefersWhatsappConfirm ? 'WhatsApp Onay' : 'WhatsApp'}</span>
                                    </a>
                                  )}

                                  {prefersPhoneConfirm && (
                                    <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-lg font-bold text-[10px]">
                                      <i className="fa-solid fa-phone-volume text-[9px]"></i>
                                      <span>Aranmak İstiyor</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {order.address && (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-start gap-1.5 text-stone-600 hover:text-blue-700 text-xs font-medium leading-relaxed"
                                title={`Haritada Aç: ${order.address}`}
                              >
                                <i className="fa-solid fa-location-dot text-stone-400 text-[11px] mt-1 shrink-0"></i>
                                <span className="break-words">{order.address}</span>
                              </a>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              {parsedDelivery.distanceKm !== null && (
                                <span
                                  className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200/80 px-2 py-0.5 rounded-lg font-bold text-[11px]"
                                  title="Dükkana olan tahmini araç yolu mesafesi"
                                >
                                  <i className="fa-solid fa-location-dot text-amber-600 text-[9.5px]"></i>
                                  <span>{parsedDelivery.distanceKm} km</span>
                                  {Number(order.deliveryFee ?? parsedDelivery.fee ?? 0) > 0 && (
                                    <span className="text-amber-950">
                                      • ₺{Number(order.deliveryFee ?? parsedDelivery.fee).toFixed(0)}
                                    </span>
                                  )}
                                </span>
                              )}

                              {parsedRegionCheck.mismatchText && (
                                <span
                                  className="inline-flex items-center gap-1 bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-lg font-bold text-[10.5px]"
                                  title={parsedRegionCheck.mismatchText}
                                >
                                  <i className="fa-solid fa-triangle-exclamation text-rose-600 text-[9.5px]"></i>
                                  <span>Konum Farklı ({parsedRegionCheck.mismatchText})</span>
                                </span>
                              )}

                              {isCourierEnabled && (
                                ['Hazır', 'Kurye Teslim Aldı', 'Yolda', 'Teslim Edildi'].includes(order.status) ? (() => {
                                  const savedCourier = order.courierName || '';
                                  const {
                                    draftCourier,
                                    hasCourierChange,
                                    isAssigning,
                                    icon,
                                    label,
                                    className: btnClassName
                                  } = getCourierAssignButtonState({
                                    orderId: order.id,
                                    savedCourier,
                                    modalMode: false
                                  });

                                  return (
                                    <div className="inline-flex items-center gap-1.5">
                                      <select
                                        value={draftCourier}
                                        disabled={isAssigning}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setCourierDrafts(prev => ({ ...prev, [order.id]: val }));
                                        }}
                                        className={`app-select border rounded-lg px-2 py-0.5 text-[11px] font-bold focus:outline-none cursor-pointer transition-all disabled:opacity-60 ${
                                          hasCourierChange
                                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                                            : savedCourier
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                            : 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
                                        }`}
                                      >
                                        <option value="">Kurye Seç</option>
                                        {courierOptions.map((cName) => (
                                          <option key={cName} value={cName}>
                                            🛵 {cName}
                                          </option>
                                        ))}
                                        {savedCourier && !courierOptions.includes(savedCourier) && (
                                          <option value={savedCourier}>🛵 {savedCourier}</option>
                                        )}
                                      </select>
                                      <button
                                        type="button"
                                        disabled={isAssigning || !hasCourierChange}
                                        onClick={() => handleAssignCourier(order.id, draftCourier)}
                                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold transition-all shrink-0 ${btnClassName}`}
                                        title={
                                          hasCourierChange
                                            ? draftCourier
                                              ? `${draftCourier} kuryesini siparişe ata`
                                              : 'Mevcut kurye atamasını kaldır'
                                            : savedCourier
                                            ? `Atanan kurye: ${savedCourier}`
                                            : 'Önce listeden kurye seçin'
                                        }
                                      >
                                        <i className={`${icon} text-[10px]`}></i>
                                        <span>{label}</span>
                                      </button>
                                    </div>
                                  );
                                })() : (
                                  <span className="text-[10.5px] font-medium text-stone-400 bg-stone-50 border border-stone-200/80 px-2 py-0.5 rounded-lg">
                                    Kurye bekleniyor
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          {/* SÜTUN 2: Sipariş İçeriği & Onay Türü */}
                          <div className="lg:col-span-4 space-y-2.5 min-w-0">
                            <span className="block text-[11px] font-semibold text-stone-400">
                              Sipariş İçeriği
                            </span>

                            <div className="space-y-2">
                              {parsedItems.map((it, itemIdx) => (
                                <div key={itemIdx} className="flex items-start gap-2 text-xs">
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md font-extrabold text-[10.5px] shrink-0 mt-0.5 ${
                                      it.qty > 1
                                        ? 'bg-indigo-100 text-indigo-700'
                                        : 'bg-indigo-50 text-indigo-700'
                                    }`}
                                  >
                                    {it.qty}x
                                  </span>
                                  <div className="min-w-0 leading-snug">
                                    <span className="font-bold text-stone-900 block">
                                      {it.name}
                                    </span>
                                    {it.details && (
                                      <span className="text-[11px] text-stone-500 block mt-0.5 break-words">
                                        ({it.details})
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div className="pt-0.5">
                              <span
                                className="inline-flex items-center gap-1.5 bg-stone-50 border border-stone-200/90 text-stone-700 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                                title="Sipariş Onay Türü"
                              >
                                <i className={`${approvalInfo.approvalIcon} text-stone-500 text-[11px] shrink-0`}></i>
                                <span>{approvalInfo.approvalLabel}</span>
                              </span>
                            </div>
                          </div>

                          {/* SÜTUN 3: Müşteri Notu & Aksiyon Butonları */}
                          <div className="lg:col-span-4 flex flex-col justify-between gap-3 h-full min-w-0">
                            {cleanCustomerNote ? (
                              <div className="space-y-1.5">
                                <span className="block text-[11px] font-semibold text-stone-400">
                                  Müşteri Notu
                                </span>
                                <div className="bg-amber-50/75 border border-amber-200/80 rounded-xl px-3.5 py-2.5 text-xs text-stone-700 leading-relaxed break-words">
                                  {cleanCustomerNote}
                                </div>
                              </div>
                            ) : (
                              <div className="hidden lg:block" />
                            )}

                            {/* Sağ Alt İşlem Butonları */}
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-stone-100 mt-auto">
                              {nextAction && (
                                <button
                                  type="button"
                                  onClick={() => handleProgressStatus(order.id, nextAction.nextStatus)}
                                  className={`h-9 px-3.5 rounded-xl text-xs font-bold transition-all shadow-2xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 ${nextAction.color}`}
                                >
                                  <i className={`${nextAction.icon} text-xs`}></i>
                                  <span>{nextAction.label}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleOpenDetail(order)}
                                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95"
                                title="Detay & Fiş"
                              >
                                <i className="fa-regular fa-file-lines text-xs"></i>
                                <span>Detayları Gör</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  printThermalReceipt(order, adminSettings);
                                  showToast(`Sipariş #${order.orderNumber || order.id} fişi Xprinter'a gönderildi 🧾`, 'info');
                                }}
                                className="h-9 px-3 rounded-xl bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 hover:border-stone-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer active:scale-95"
                                title="Xprinter 80mm Fiş Yazdır"
                              >
                                <i className="fa-solid fa-print text-stone-500 text-xs"></i>
                                <span>Yazdır</span>
                              </button>

                              {!isTerminal && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancelModalOrder(order);
                                    setCancelReason('Müşteri talebi');
                                  }}
                                  className="h-9 px-3 rounded-xl bg-white hover:bg-amber-50 text-amber-700 border border-amber-200/90 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer active:scale-95"
                                  title="Siparişi İptal Et"
                                >
                                  <i className="fa-solid fa-ban text-xs"></i>
                                  <span>İptal</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteOrderError('');
                                  setDeleteAdminPassword('');
                                  setDeleteSupervisorEmail('');
                                  setDeleteRestoreStock(order.status !== 'İptal Edildi');
                                  setDeleteModalOrder(order);
                                }}
                                className="h-9 px-3 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200/90 text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer active:scale-95"
                                title="Siparişi Kalıcı Olarak Sil (Yönetici Onaylı)"
                              >
                                <i className="fa-regular fa-trash-can text-xs"></i>
                                <span>Sil</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {filteredOrders.length > 0 && (
              <AdminPagination
                currentPage={safeOrdersPage}
                totalItems={filteredOrders.length}
                pageSize={ordersPageSize}
                onPageChange={setOrdersPage}
                onPageSizeChange={setOrdersPageSize}
                itemLabel="sipariş"
              />
            )}
          </div>
        )}

        {/* TAB MEMBERS: ÜYE & MÜŞTERİ YÖNETİMİ (ENGELLEME & BİLDİRİM) */}
        {currentTab === 'members' && (
          <MembersTab />
        )}

        {/* TAB INVENTORY: HAMMADDE STOKLARI & REÇETE YÖNETİMİ */}
        {currentTab === 'inventory' && (
          <InventoryTab
            products={products}
            canUpdateStock={canUpdateStock}
            onRefreshProducts={() => {
              fetch('/api/products?includeAudio=1')
                .then((r) => r.json())
                .then((j) => {
                  if (j.success && j.data) dispatch(setProducts(j.data));
                });
            }}
          />
        )}

        {/* TAB USERS & ROLES: MÜSTAKİL KULLANICI & ROL YÖNETİMİ */}
        {currentTab === 'users' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <UsersRolesTab adminUser={adminUser} onNotify={showToast} />
          </div>
        )}

        {/* TAB 2: MENÜ & ÜRÜNLER (WITH IMAGE UPLOAD!) */}
        {currentTab === 'products' && (
          <div className="p-3 sm:p-5 lg:p-6 space-y-3.5 w-full min-w-0">
            {/* MOBİL: Kategori Seçici Açılır Menü */}
            <div className="sm:hidden bg-white p-1.5 rounded-xl border border-stone-200/90 shadow-2xs w-full">
              <select
                value={productFilter}
                onChange={(e) => {
                  setProductFilter(e.target.value);
                  setProductsPage(1);
                }}
                className="app-select w-full bg-stone-50 hover:bg-white border border-stone-300 hover:border-slate-500 text-stone-900 text-xs font-bold rounded-xl px-3 py-2 cursor-pointer shadow-2xs"
              >
                <option value="all">Tüm Ürünler ({products.length})</option>
                <option value="menu">Menüler ({products.filter((p) => p.category === 'menu').length})</option>
                <option value="sandwich">Sandviçler ({products.filter((p) => p.category === 'sandwich').length})</option>
                <option value="snack">Atıştırmalıklar ({products.filter((p) => p.category === 'snack').length})</option>
                <option value="drink">İçecekler ({products.filter((p) => p.category === 'drink').length})</option>
              </select>
            </div>

            {/* MASAÜSTÜ: Modern Yatay Kategori Şeridi (Koyu Aktif Sekme + Sayı Rozetleri) */}
            <div className="hidden sm:grid sm:grid-cols-5 items-center gap-2 bg-white p-2 rounded-2xl border border-stone-200/90 shadow-2xs w-full">
              {[
                { id: 'all', label: 'Tüm Ürünler', icon: 'fa-solid fa-utensils', iconBg: 'bg-indigo-50 text-indigo-600', count: products.length },
                { id: 'menu', label: 'Menüler', icon: 'fa-solid fa-box', iconBg: 'bg-amber-50 text-amber-600', count: products.filter((p) => p.category === 'menu').length },
                { id: 'sandwich', label: 'Sandviçler', icon: 'fa-solid fa-burger', iconBg: 'bg-orange-50 text-orange-600', count: products.filter((p) => p.category === 'sandwich').length },
                { id: 'snack', label: 'Atıştırmalıklar', icon: 'fa-solid fa-bowl-food', iconBg: 'bg-rose-50 text-rose-600', count: products.filter((p) => p.category === 'snack').length },
                { id: 'drink', label: 'İçecekler', icon: 'fa-solid fa-mug-hot', iconBg: 'bg-sky-50 text-sky-600', count: products.filter((p) => p.category === 'drink').length },
              ].map((c) => {
                const isActive = productFilter === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setProductFilter(c.id);
                      setProductsPage(1);
                    }}
                    className={`group px-3 py-2.5 rounded-xl transition-all duration-150 cursor-pointer flex items-center justify-between gap-2 active:scale-[0.98] ${
                      isActive
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-transparent text-stone-700 hover:bg-stone-50 hover:text-stone-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                          isActive ? 'bg-indigo-500/30 text-indigo-200' : c.iconBg
                        }`}
                      >
                        <i className={c.icon}></i>
                      </span>
                      <span className="text-xs font-extrabold truncate">{c.label}</span>
                    </div>
                    <span
                      className={`min-w-[24px] h-[22px] px-1.5 rounded-full text-[10.5px] font-extrabold flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-white/15 text-white' : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {c.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* ARAMA KUTUSU (SOL) + HIZLI AKSİYON BUTONLARI (SAĞ) */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white p-2.5 rounded-2xl border border-stone-200/90 shadow-2xs w-full">
              <div className="relative flex-1 flex items-center bg-stone-50/70 focus-within:bg-white border border-stone-200/90 focus-within:border-indigo-400 rounded-xl px-3.5 py-2 gap-2.5 transition-colors">
                <i className="fa-solid fa-magnifying-glass text-stone-400 text-xs shrink-0"></i>
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setProductsPage(1);
                  }}
                  placeholder="Ürün adı, açıklama veya malzeme ara... (Örn: Maxi, Kaşar, Pepsi)"
                  className="w-full bg-transparent text-xs sm:text-[13px] font-medium text-stone-800 placeholder:text-stone-400 focus:outline-none"
                />
                {productSearch.trim() ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                      {filteredProducts.length} sonuç
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setProductSearch('');
                        setProductsPage(1);
                      }}
                      className="w-5 h-5 rounded-full bg-stone-200/80 hover:bg-stone-300 text-stone-600 flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                      title="Aramayı temizle"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  </div>
                ) : (
                  <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white border border-stone-200 text-[10px] font-semibold text-stone-400 shrink-0 select-none">
                    ⌘K
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!canManageOptions) {
                      showToast('Bu işlem için "Soslar & Ekstralar Yönetimi" yetkiniz bulunmuyor.', 'error');
                      return;
                    }
                    setCurrentTab('options');
                  }}
                  className={`w-full sm:w-auto justify-center border text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-all ${
                    canManageOptions
                      ? 'bg-white hover:bg-stone-50 text-stone-800 border-stone-200 hover:border-stone-300 shadow-2xs'
                      : 'bg-stone-100 text-stone-400 border-stone-200 opacity-75'
                  }`}
                  title="Sosları ve ekstra malzemeleri yönetin"
                >
                  <i className={`fa-solid ${canManageOptions ? 'fa-bottle-droplet text-amber-500' : 'fa-lock text-stone-400'}`}></i>
                  <span>Soslar &amp; Ekstralar</span>
                </button>
                <button
                  onClick={openAddProductModal}
                  className={`w-full sm:w-auto justify-center text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-all shadow-xs ${
                    canAddProduct
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      : 'bg-stone-200 text-stone-500 opacity-80'
                  }`}
                >
                  <i className={`fa-solid ${canAddProduct ? 'fa-plus' : 'fa-lock'}`}></i>
                  <span>Yeni Ürün Ekle</span>
                </button>
              </div>
            </div>

            {/* Ürün Listesi (Sade Beyaz Yatay Kartlar) */}
            <div className="space-y-3">
              {paginatedProducts.map((p) => {
                const ingredientsList = extractInitialIngredients(p);
                const isMenuProd = p.category === 'menu';
                const effectiveDrinks = isMenuProd
                  ? getEffectiveMenuDrinks(p, menuDrinkGroups, productMenuDrinks)
                  : [];
                const formattedPrice = Number(p.price || 0).toLocaleString('tr-TR', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                });

                return (
                  <div
                    key={p.id}
                    className="bg-white hover:border-stone-300 hover:shadow-md px-4 py-4 sm:px-5 sm:py-4 rounded-2xl border border-stone-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all"
                  >
                    {/* SOL: Ürün Görseli & Bilgileri */}
                    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                      <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl bg-stone-50 border border-stone-200/80 overflow-hidden shrink-0 flex items-center justify-center">
                        <img
                          src={p.image}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.src =
                              'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=200';
                          }}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        {/* Satır 1: Başlık + Satış/Stok + Rozet + Özel Ses */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-stone-900 text-sm sm:text-[15px] leading-snug">
                            {p.name}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleQuickToggleAvailability(p)}
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                              p.isAvailable === false
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80'
                            }`}
                            title="Ürünü satışa aç / kapat"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                p.isAvailable === false ? 'bg-rose-500' : 'bg-emerald-500'
                              }`}
                            ></span>
                            <span>
                              {p.isAvailable === false
                                ? 'Tükendi'
                                : `Satışta (${typeof p.stock === 'number' ? p.stock + ' Adet' : 'Sınırsız'})`}
                            </span>
                          </button>

                          {p.badge && (
                            <span className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200/80 font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                              <i className="fa-solid fa-star text-amber-500 text-[9px]"></i>
                              <span>{p.badge}</span>
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => speakProductPreview(p.name, p.audioUrl)}
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              p.audioUrl
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100'
                                : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                            }`}
                            title={p.audioUrl ? 'Özel ürün sesini dinle' : 'Otomatik Türkçe sesli anonsu dinle'}
                          >
                            <i className="fa-solid fa-volume-high text-[9.5px]"></i>
                            <span>{p.audioUrl ? 'Özel Ses' : 'Sesli Oku'}</span>
                          </button>
                        </div>

                        {/* Satır 2: Kategori & Açıklama */}
                        <p className="text-xs text-stone-500 leading-relaxed line-clamp-2">
                          <span className="font-semibold text-stone-700">
                            {isMenuProd ? 'Menülü Satış' : 'Bireysel Satış'}
                          </span>{' '}
                          &bull; {p.description}
                        </p>

                        {/* Satır 3: Malzeme Etiketleri */}
                        {ingredientsList.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {ingredientsList.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1.5 bg-stone-50 text-stone-600 border border-stone-200/80 px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400/70 shrink-0"></span>
                                <span>{tag}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ORTA: Seçenekler & İçecekler (Menü ürünleri için) */}
                    {isMenuProd && effectiveDrinks.length > 0 && (
                      <div className="lg:w-[250px] xl:w-[280px] shrink-0 space-y-1.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-stone-100">
                        <span className="block text-[11px] font-semibold text-stone-500">
                          Seçenekler &amp; İçecekler
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {effectiveDrinks.map((dr) => {
                            const dPrice = Math.max(0, Number(dr.price) || 0);
                            const formattedExtra = dPrice.toLocaleString('tr-TR', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            });
                            return (
                              <span
                                key={dr.id || dr.name}
                                className="inline-flex items-center gap-1 bg-stone-50 text-stone-700 border border-stone-200/90 px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                              >
                                <i
                                  className={`fa-solid fa-glass-water text-[9.5px] ${
                                    dPrice > 0 ? 'text-rose-500' : 'text-stone-400'
                                  }`}
                                ></i>
                                <span>
                                  {dr.name} ({dPrice > 0 ? `+₺${formattedExtra}` : 'Dahil'})
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* SAĞ: Fiyat + Düzenle & Sil Butonları */}
                    <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-stone-100">
                      <div className="text-left lg:text-right">
                        <span className="block text-base sm:text-[17px] font-black text-stone-950 leading-tight">
                          ₺{formattedPrice}
                        </span>
                        <span className="block text-[11px] font-medium text-stone-400 mt-0.5">
                          Baz Fiyat
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditProductModal(p)}
                          className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                            canEditProduct
                              ? 'bg-white hover:bg-slate-900 hover:text-white text-stone-800 border border-stone-200 hover:border-slate-900 shadow-2xs'
                              : 'text-stone-400 bg-stone-100 border border-stone-200 opacity-70'
                          }`}
                          title={canEditProduct ? 'Ürünü ve Görselini Düzenle' : 'Menü & Ürün Düzenleme yetkisi gerekli'}
                        >
                          <i className={`fa-regular ${canEditProduct ? 'fa-pen-to-square' : 'fa-lock'} text-xs`}></i>
                          <span>Düzenle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          className={`w-9 h-9 flex items-center justify-center cursor-pointer transition-all rounded-xl active:scale-95 ${
                            canDeleteProduct
                              ? 'bg-white hover:bg-rose-50 text-rose-500 hover:text-rose-600 border border-rose-200/90 shadow-2xs'
                              : 'text-stone-300 bg-stone-100 border border-stone-200 opacity-60'
                          }`}
                          title={canDeleteProduct ? 'Sil' : 'Menüden Ürün Silme yetkisi gerekli'}
                        >
                          <i className={`fa-regular ${canDeleteProduct ? 'fa-trash-can' : 'fa-lock'} text-xs`}></i>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredProducts.length > 0 && (
              <AdminPagination
                currentPage={safeProductsPage}
                totalItems={filteredProducts.length}
                pageSize={productsPageSize}
                onPageChange={setProductsPage}
                onPageSizeChange={setProductsPageSize}
                itemLabel="ürün"
              />
            )}
          </div>
        )}

        {/* TAB: SOSLAR & EKSTRA MALZEMELER YÖNETİMİ */}
        {currentTab === 'options' && (
          <OptionsManagementTab />
        )}

        {/* TAB 3: GERİ BİLDİRİMLER & MÜŞTERİ DEĞERLENDİRMELERİ ONAY MERKEZİ */}
        {currentTab === 'reviews' && (
          <div className="p-2.5 sm:p-4 lg:p-5 space-y-3 w-full min-w-0 font-poppins animate-in fade-in duration-150">
            {/* 1. KOMPAKT KARE KARTLI ALT SEKMELER (SOLA) & YENİLE (SAĞA) */}
            <div className="flex flex-wrap items-stretch justify-start gap-2">
              <button
                type="button"
                onClick={() => setReviewsSubTab('reviews')}
                className={`group relative w-[calc(50%-0.25rem)] sm:w-[126px] min-h-[66px] px-2 py-2 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col items-center justify-center gap-1 text-center shadow-2xs active:scale-[0.98] ${
                  reviewsSubTab === 'reviews'
                    ? 'bg-brand-600 border-brand-600 text-white shadow-sm ring-2 ring-brand-500/20'
                    : 'bg-white border-stone-200/90 text-stone-700 hover:border-brand-300 hover:bg-stone-50/80 hover:text-stone-950'
                }`}
              >
                <span className="absolute top-1.5 right-1.5 flex items-center gap-1">
                  {adminReviews.filter((r) => r.isApproved !== true).length > 0 && (
                    <span className="px-1 h-[18px] rounded-full text-[9px] font-extrabold bg-amber-500 text-white animate-pulse flex items-center">
                      {adminReviews.filter((r) => r.isApproved !== true).length} Yeni
                    </span>
                  )}
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full text-[9.5px] font-extrabold flex items-center justify-center ${
                      reviewsSubTab === 'reviews' ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {adminReviews.length}
                  </span>
                </span>
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-transform duration-150 group-hover:scale-105 ${
                    reviewsSubTab === 'reviews'
                      ? 'bg-white/20 text-white border-white/25'
                      : 'bg-yellow-50 text-yellow-600 border-yellow-200/70'
                  }`}
                >
                  <i className="fa-solid fa-star"></i>
                </span>
                <span className="text-[10.5px] font-extrabold leading-tight">Restoran Yorumları</span>
              </button>

              <button
                type="button"
                onClick={() => setReviewsSubTab('feedbacks')}
                className={`group relative w-[calc(50%-0.25rem)] sm:w-[126px] min-h-[66px] px-2 py-2 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col items-center justify-center gap-1 text-center shadow-2xs active:scale-[0.98] ${
                  reviewsSubTab === 'feedbacks'
                    ? 'bg-brand-600 border-brand-600 text-white shadow-sm ring-2 ring-brand-500/20'
                    : 'bg-white border-stone-200/90 text-stone-700 hover:border-brand-300 hover:bg-stone-50/80 hover:text-stone-950'
                }`}
              >
                <span
                  className={`absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9.5px] font-extrabold flex items-center justify-center ${
                    reviewsSubTab === 'feedbacks' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {adminFeedbacks.length}
                </span>
                <span
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center text-xs transition-transform duration-150 group-hover:scale-105 ${
                    reviewsSubTab === 'feedbacks'
                      ? 'bg-white/20 text-white border-white/25'
                      : 'bg-sky-50 text-sky-600 border-sky-200/70'
                  }`}
                >
                  <i className="fa-solid fa-envelope"></i>
                </span>
                <span className="text-[10.5px] font-extrabold leading-tight">İletişim Mesajları</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  fetchReviews(true);
                  fetchFeedbacks(true);
                }}
                disabled={loadingReviews || loadingFeedbacks}
                className="w-full sm:w-[92px] sm:ml-auto min-h-[44px] sm:min-h-[66px] px-2.5 py-2 rounded-xl bg-white hover:bg-stone-100 border border-stone-200/90 text-stone-700 font-extrabold text-[10.5px] flex sm:flex-col items-center justify-center gap-1.5 sm:gap-1 transition-colors cursor-pointer shrink-0 shadow-2xs"
                title="Yenile"
              >
                <span className="w-7 h-7 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-xs">
                  <i className={`fa-solid fa-arrows-rotate ${loadingReviews || loadingFeedbacks ? 'fa-spin text-brand-600' : 'text-stone-600'}`}></i>
                </span>
                <span>Yenile</span>
              </button>
            </div>

            {reviewsSubTab === 'reviews' && (
              <div className="space-y-2.5">

            {/* 2. DURUM KARTLARI (KOMPAKT) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">Toplam Yorum</span>
                  <span className="text-lg font-black text-stone-900">{adminReviews.length}</span>
                </div>
                <span className="w-7 h-7 rounded-lg bg-stone-100 text-stone-600 flex items-center justify-center text-xs shrink-0">
                  <i className="fa-regular fa-comments"></i>
                </span>
              </div>

              <div className={`px-3 py-2 rounded-xl border shadow-2xs flex items-center justify-between gap-2 ${
                adminReviews.filter((r) => r.isApproved !== true).length > 0
                  ? 'bg-amber-50/60 border-amber-300'
                  : 'bg-white border-stone-200/90'
              }`}>
                <div>
                  <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1">
                    <span>Onay Bekleyen</span>
                    {adminReviews.filter((r) => r.isApproved !== true).length > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                    )}
                  </span>
                  <span className="text-lg font-black text-amber-900">
                    {adminReviews.filter((r) => r.isApproved !== true).length}
                  </span>
                </div>
                <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-xs shrink-0">
                  <i className="fa-solid fa-clock"></i>
                </span>
              </div>

              <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">Sitede Yayında</span>
                  <span className="text-lg font-black text-emerald-900">
                    {adminReviews.filter((r) => r.isApproved === true).length}
                  </span>
                </div>
                <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs shrink-0">
                  <i className="fa-solid fa-circle-check"></i>
                </span>
              </div>

              <div className="bg-white px-3 py-2 rounded-xl border border-stone-200/90 shadow-2xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider block">Ortalama Puan</span>
                  <div className="text-lg font-black text-stone-900 flex items-baseline gap-1">
                    <span>
                      {adminReviews.length > 0
                        ? (
                            adminReviews.reduce((sum, r) => sum + (Number(r.rating) || 5), 0) /
                            adminReviews.length
                          ).toFixed(1)
                        : '5.0'}
                    </span>
                    <span className="text-[11px] text-stone-400 font-semibold">/ 5.0</span>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center text-xs shrink-0">
                  <i className="fa-solid fa-star"></i>
                </span>
              </div>
            </div>

            {/* 3. FİLTRE VE ARAMA ÇUBUĞU */}
            <div className="bg-white p-2.5 rounded-xl border border-stone-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {/* Filtre Butonları */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <button
                  type="button"
                  onClick={() => setReviewFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    reviewFilter === 'all'
                      ? 'bg-stone-900 text-white shadow-2xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  Tümü ({adminReviews.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilter('pending')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    reviewFilter === 'pending'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <span>Onay Bekleyenler</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-900/20">
                    {adminReviews.filter((r) => r.isApproved !== true).length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilter('approved')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    reviewFilter === 'approved'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <span>Yayında Olanlar</span>
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-900/20">
                    {adminReviews.filter((r) => r.isApproved === true).length}
                  </span>
                </button>
              </div>

              {/* Arama Kutusu */}
              <div className="relative w-full sm:w-64">
                <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
                <input
                  type="text"
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  placeholder="İsim, şehir veya yorum ara..."
                  className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-medium focus:outline-none focus:border-stone-900 transition-colors"
                />
                {reviewSearch && (
                  <button
                    type="button"
                    onClick={() => setReviewSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </div>

            {/* 4. YORUM LİSTESİ */}
            {(() => {
              const filtered = adminReviews.filter((r) => {
                if (reviewFilter === 'pending' && r.isApproved === true) return false;
                if (reviewFilter === 'approved' && r.isApproved !== true) return false;
                if (reviewSearch.trim()) {
                  const q = reviewSearch.toLowerCase();
                  const matchName = (r.name || '').toLowerCase().includes(q);
                  const matchCity = (r.location || '').toLowerCase().includes(q);
                  const matchComment = (r.comment || '').toLowerCase().includes(q);
                  if (!matchName && !matchCity && !matchComment) return false;
                }
                return true;
              });

              if (filtered.length === 0) {
                return (
                  <div className="bg-white p-12 text-center rounded-2xl border border-stone-200 text-stone-500 shadow-xs">
                    <i className="fa-regular fa-comment-dots text-3xl text-stone-300 mb-2 block"></i>
                    <p className="text-sm font-semibold text-stone-700">Değerlendirme bulunamadı</p>
                    <p className="text-xs text-stone-400 mt-1">
                      {reviewSearch ? 'Arama kriterlerinize uyan yorum yok.' : 'Bu filtrede henüz bir yorum yer almıyor.'}
                    </p>
                  </div>
                );
              }

              const safeReviewsPage = Math.min(
                reviewsPage,
                Math.max(1, Math.ceil(filtered.length / reviewsPageSize))
              );
              const paginatedReviews = filtered.slice(
                (safeReviewsPage - 1) * reviewsPageSize,
                safeReviewsPage * reviewsPageSize
              );

              return (
                <div className="space-y-3">
                  {paginatedReviews.map((r) => {
                    const isApproved = r.isApproved === true;
                    const initials = (r.name || 'Müşteri')
                      .split(' ')
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((n) => n[0].toUpperCase())
                      .join('');

                    return (
                      <div
                        key={r.id}
                        className={`bg-white p-4 sm:p-5 rounded-2xl border shadow-xs transition-all ${
                          isApproved
                            ? 'border-stone-200 hover:border-stone-300'
                            : 'border-amber-300 bg-amber-50/20 hover:border-amber-400'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          {/* Sol Alan: Müşteri Bilgisi & Puan & Yorum */}
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            {/* Avatar */}
                            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-stone-800 to-stone-600 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                              {initials}
                            </div>

                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-stone-900 text-sm">{r.name}</span>
                                {r.location && (
                                  <span className="text-xs text-stone-500 flex items-center gap-1">
                                    <i className="fa-solid fa-location-dot text-[10px] text-stone-400"></i>
                                    <span>{r.location}</span>
                                  </span>
                                )}
                                {r.date && (
                                  <span className="text-[11px] text-stone-400">&bull; {r.date}</span>
                                )}

                                {/* Yayında / Onay Bekliyor Rozeti */}
                                {isApproved ? (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                    <span>Sitede Yayında</span>
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 animate-pulse">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                    <span>Onay Bekliyor</span>
                                  </span>
                                )}
                              </div>

                              {/* Yıldızlar */}
                              <div className="flex items-center gap-1 text-amber-400 text-xs">
                                {[...Array(5)].map((_, i) => (
                                  <i
                                    key={i}
                                    className={`fa-solid fa-star ${
                                      i < (r.rating || 5) ? 'text-amber-400' : 'text-stone-200'
                                    }`}
                                  ></i>
                                ))}
                                <span className="text-stone-400 text-[11px] ml-1 font-semibold">
                                  ({r.rating || 5}/5)
                                </span>
                              </div>

                              {/* Yorum Metni */}
                              <p className="text-stone-700 text-xs sm:text-sm leading-relaxed italic bg-stone-50 p-2.5 rounded-xl border border-stone-100">
                                "{r.comment}"
                              </p>
                            </div>
                          </div>

                          {/* Sağ Alan: Aksiyon Butonları */}
                          <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100 justify-end">
                            {/* Onayla / Yayından Kaldır Butonu */}
                            <button
                              type="button"
                              onClick={() => handleToggleReviewApproval(r.id, isApproved)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs active:scale-95 ${
                                isApproved
                                  ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                              }`}
                              title={isApproved ? 'Yayından kaldır (sitede gizle)' : 'Onayla ve sitede yayınla'}
                            >
                              <i
                                className={`fa-solid ${
                                  isApproved ? 'fa-eye-slash text-stone-500' : 'fa-check text-white'
                                }`}
                              ></i>
                              <span>{isApproved ? 'Yayından Kaldır' : 'Onayla & Yayına Al'}</span>
                            </button>

                            {/* Kalıcı Sil Butonu */}
                            <button
                              type="button"
                              onClick={() => handleDeleteReview(r.id)}
                              className="text-stone-400 hover:text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                              title="Değerlendirmeyi kalıcı olarak sil"
                            >
                              <i className="fa-regular fa-trash-can text-xs"></i>
                              <span>Sil</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <AdminPagination
                    currentPage={safeReviewsPage}
                    totalItems={filtered.length}
                    pageSize={reviewsPageSize}
                    onPageChange={setReviewsPage}
                    onPageSizeChange={setReviewsPageSize}
                    itemLabel="değerlendirme"
                  />
                </div>
              );
            })()}
            </div>
            )}

            {/* ALT SEKME 2: İLETİŞİM / ŞİKAYET / ÖNERİ GERİ BİLDİRİM MESAJLARI */}
            {reviewsSubTab === 'feedbacks' && (
              <div className="space-y-4 sm:space-y-6">
                {/* 1. ÖZET METRİK KARTLARI */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Toplam Mesaj</span>
                      <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center text-xs">
                        <i className="fa-regular fa-envelope"></i>
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-stone-900 mt-1">
                      {adminFeedbacks.length}
                    </div>
                  </div>

                  <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Öneri &amp; İstek</span>
                      <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs">
                        <i className="fa-solid fa-lightbulb"></i>
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-emerald-900 mt-1">
                      {adminFeedbacks.filter((f) => String(f.type || '').includes('Öneri') || String(f.type || '').includes('İstek')).length}
                    </div>
                  </div>

                  <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">Şikayet / Sorun</span>
                      <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center text-xs">
                        <i className="fa-solid fa-triangle-exclamation"></i>
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-rose-900 mt-1">
                      {adminFeedbacks.filter((f) => String(f.type || '').includes('Şikayet')).length}
                    </div>
                  </div>

                  <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Son 24 Saat</span>
                      <span className="w-7 h-7 rounded-lg bg-stone-100 text-stone-600 flex items-center justify-center text-xs">
                        <i className="fa-solid fa-clock"></i>
                      </span>
                    </div>
                    <div className="text-xl sm:text-2xl font-black text-stone-900 mt-1">
                      {
                        adminFeedbacks.filter((f) => {
                          if (!f.createdAt) return false;
                          const age = Date.now() - new Date(f.createdAt).getTime();
                          return !Number.isNaN(age) && age < 24 * 60 * 60 * 1000;
                        }).length
                      }
                    </div>
                  </div>
                </div>

                {/* 2. FİLTRE VE ARAMA ÇUBUĞU */}
                <div className="bg-white p-3 sm:p-4 rounded-2xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                    <button
                      type="button"
                      onClick={() => setFeedbackTypeFilter('all')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        feedbackTypeFilter === 'all'
                          ? 'bg-stone-900 text-white shadow-2xs'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      Tümü ({adminFeedbacks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedbackTypeFilter('Öneri / İstek')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        feedbackTypeFilter === 'Öneri / İstek'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      Öneri / İstek
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedbackTypeFilter('Şikayet')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        feedbackTypeFilter === 'Şikayet'
                          ? 'bg-rose-700 text-white shadow-2xs'
                          : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      Şikayetler
                    </button>
                  </div>

                  <div className="relative w-full sm:w-64">
                    <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs"></i>
                    <input
                      type="text"
                      value={feedbackSearch}
                      onChange={(e) => setFeedbackSearch(e.target.value)}
                      placeholder="İsim, e-posta veya mesaj ara..."
                      className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-300 rounded-xl text-xs font-medium focus:outline-none focus:border-stone-900 transition-colors"
                    />
                    {feedbackSearch && (
                      <button
                        type="button"
                        onClick={() => setFeedbackSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs"
                      >
                        <i className="fa-solid fa-xmark"></i>
                      </button>
                    )}
                  </div>
                </div>

                {/* 3. GERİ BİLDİRİM MESAJ LİSTESİ */}
                {(() => {
                  const filtered = adminFeedbacks.filter((f) => {
                    if (feedbackTypeFilter !== 'all' && !String(f.type || '').includes(feedbackTypeFilter)) {
                      return false;
                    }
                    if (feedbackSearch.trim()) {
                      const q = feedbackSearch.toLowerCase();
                      const matchName = String(f.name || '').toLowerCase().includes(q);
                      const matchEmail = String(f.email || '').toLowerCase().includes(q);
                      const matchMsg = String(f.message || '').toLowerCase().includes(q);
                      if (!matchName && !matchEmail && !matchMsg) return false;
                    }
                    return true;
                  });

                  if (filtered.length === 0) {
                    return (
                      <div className="bg-white p-10 rounded-2xl border border-stone-200 text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-stone-100 text-stone-400 flex items-center justify-center mx-auto text-xl">
                          <i className="fa-regular fa-folder-open"></i>
                        </div>
                        <h4 className="font-bold text-stone-800 text-sm">Geri Bildirim Bulunamadı</h4>
                        <p className="text-xs text-stone-500 max-w-sm mx-auto">
                          {feedbackSearch ? 'Arama kriterlerinize uyan mesaj yok.' : 'Henüz iletişim formundan iletilmiş bir geri bildirim mesajı bulunmuyor.'}
                        </p>
                      </div>
                    );
                  }

                  const safeFeedbacksPage = Math.min(
                    feedbacksPage,
                    Math.max(1, Math.ceil(filtered.length / feedbacksPageSize))
                  );
                  const paginatedFeedbacks = filtered.slice(
                    (safeFeedbacksPage - 1) * feedbacksPageSize,
                    safeFeedbacksPage * feedbacksPageSize
                  );

                  return (
                    <div className="space-y-3">
                      {paginatedFeedbacks.map((fb) => {
                        const initials = (fb.name || 'G')
                          .toString()
                          .trim()
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((n) => n[0]?.toUpperCase())
                          .join('') || 'G';
                        const isComplaint = String(fb.type || '').toLowerCase().includes('şikayet');
                        const isSuggestion = String(fb.type || '').toLowerCase().includes('öneri');

                        return (
                          <div
                            key={fb.id}
                            className={`bg-white p-4 sm:p-5 rounded-2xl border shadow-xs transition-all ${
                              isComplaint
                                ? 'border-rose-300 bg-rose-50/15'
                                : 'border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="flex items-start gap-3.5 flex-1 min-w-0">
                                <div className={`w-10 h-10 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs ${
                                  isComplaint
                                    ? 'bg-rose-600'
                                    : isSuggestion
                                    ? 'bg-emerald-600'
                                    : 'bg-stone-700'
                                }`}>
                                  {initials}
                                </div>

                                <div className="space-y-1.5 flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-stone-900 text-sm">{fb.name}</span>
                                    {fb.email && (
                                      <a
                                        href={`mailto:${fb.email}`}
                                        className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-medium"
                                        title="E-posta gönder"
                                      >
                                        <i className="fa-regular fa-envelope text-[10px]"></i>
                                        <span>{fb.email}</span>
                                      </a>
                                    )}
                                    {fb.createdAt && (
                                      <span className="text-[11px] text-stone-400">
                                        &bull; {new Date(fb.createdAt).toLocaleString('tr-TR')}
                                      </span>
                                    )}

                                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                                      isComplaint
                                        ? 'bg-rose-100 text-rose-900 border-rose-300'
                                        : isSuggestion
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                        : 'bg-stone-100 text-stone-700 border-stone-300'
                                    }`}>
                                      {fb.type || 'Öneri / İstek'}
                                    </span>
                                  </div>

                                  <p className="text-stone-800 text-xs sm:text-sm leading-relaxed bg-stone-50 p-3 rounded-xl border border-stone-100 whitespace-pre-wrap">
                                    {fb.message}
                                  </p>
                                </div>
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100 justify-end">
                                {fb.email && (
                                  <a
                                    href={`mailto:${fb.email}?subject=Sandviç Diyarı - Geri Bildiriminiz Hakkında`}
                                    className="px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 shadow-2xs"
                                    title="Müşteriye yanıt ver"
                                  >
                                    <i className="fa-solid fa-reply text-xs"></i>
                                    <span>Yanıtla</span>
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleDeleteFeedback(fb.id)}
                                  className="text-stone-400 hover:text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1"
                                  title="Geri bildirim mesajını sil"
                                >
                                  <i className="fa-regular fa-trash-can text-xs"></i>
                                  <span>Sil</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      <AdminPagination
                        currentPage={safeFeedbacksPage}
                        totalItems={filtered.length}
                        pageSize={feedbacksPageSize}
                        onPageChange={setFeedbacksPage}
                        onPageSizeChange={setFeedbacksPageSize}
                        itemLabel="mesaj"
                      />
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: KULLANICI İŞLEM & GÜVENLİK LOGLARI */}
        {currentTab === 'logs' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <ActivityLogsTab showToast={showToast} currentAdmin={adminUser} />
          </div>
        )}

        {/* TAB 5: MÜŞTERİ SAYFASI TASARIM & İÇERİK YÖNETİMİ */}
        {currentTab === 'site_content' && (
          <div className="p-2.5 sm:p-4 lg:p-5 w-full min-w-0">
            <SiteContentEditorTab
              initialSubTab={selectedSiteContentSubTab}
              onSubTabChange={setSelectedSiteContentSubTab}
            />
          </div>
        )}

        {/* TAB 8: SİSTEM & PANEL AYARLARI */}
        {currentTab === 'settings' && (
          <SettingsTab
            currentSettings={adminSettings}
            currentAdmin={adminUser}
            initialSubTab={selectedSettingsSubTab}
            onSubTabChange={setSelectedSettingsSubTab}
            showToast={showToast}
            onSaveSettings={(newSettings) => {
              setAdminSettings(newSettings);
              showToast('Panel ayarları başarıyla güncellendi.', 'success');
            }}
          />
        )}
      </div>

      {/* MOBILE BOTTOM NAVIGATION DOCK (Native App Experience for Smartphone Admin) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 px-1 py-1.5 pb-2 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
        {/* 1. Siparişler */}
        <button
          type="button"
          onClick={() => {
            setCurrentTab('orders');
            setMobileSidebarOpen(false);
          }}
          className={`flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all cursor-pointer relative ${
            currentTab === 'orders' ? 'text-brand-600 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <div className="relative">
            <i className="fa-solid fa-list-check text-base"></i>
            {newOrdersCount > 0 && (
              <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 bg-red-600 text-white text-[9px] font-black rounded-full flex items-center justify-center px-1 animate-pulse">
                {newOrdersCount}
              </span>
            )}
          </div>
          <span className="text-[10px] mt-0.5 leading-tight">Siparişler</span>
        </button>

        {/* 2. Stok */}
        <button
          type="button"
          onClick={() => {
            setCurrentTab('inventory');
            setMobileSidebarOpen(false);
          }}
          className={`flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all cursor-pointer relative ${
            currentTab === 'inventory' ? 'text-brand-600 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <div className="relative">
            <i className="fa-solid fa-boxes-stacked text-base"></i>
            {products.filter((p) => p.isAvailable === false).length > 0 && (
              <span className="absolute -top-1 -right-2 w-2 h-2 bg-rose-500 rounded-full animate-pulse"></span>
            )}
          </div>
          <span className="text-[10px] mt-0.5 leading-tight">Stok</span>
        </button>

        {/* 3. Menü & Ürünler */}
        <button
          type="button"
          onClick={() => {
            setCurrentTab('products');
            setMobileSidebarOpen(false);
          }}
          className={`flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all cursor-pointer relative ${
            currentTab === 'products' ? 'text-brand-600 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <i className="fa-solid fa-burger text-base"></i>
          <span className="text-[10px] mt-0.5 leading-tight">Menü</span>
        </button>

        {/* 4. Genel Bakış */}
        <button
          type="button"
          onClick={() => {
            setCurrentTab('overview');
            setMobileSidebarOpen(false);
          }}
          className={`flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all cursor-pointer relative ${
            currentTab === 'overview' ? 'text-brand-600 font-bold' : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          <i className="fa-solid fa-chart-pie text-base"></i>
          <span className="text-[10px] mt-0.5 leading-tight">Özet</span>
        </button>

        {/* 5. Menüyü Aç (Drawer) */}
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          className="flex-1 flex flex-col items-center justify-center py-1 px-1 rounded-xl text-stone-500 hover:text-stone-900 transition-all cursor-pointer relative"
        >
          <i className="fa-solid fa-bars text-base"></i>
          <span className="text-[10px] mt-0.5 leading-tight">Diğer</span>
        </button>
      </nav>

      {/* MODAL: YENİ ÜRÜN EKLEME / DÜZENLEME (MASAÜSTÜNDE SCROLLSUZ 3 SÜTUN DENGELİ DÜZEN) */}
      {isAddProductOpen && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-3 bg-stone-900/60 backdrop-blur-xs overflow-y-auto lg:overflow-hidden animate-in fade-in duration-150">
          <div
            className={`bg-white rounded-2xl sm:rounded-3xl ${
              prodCategory === 'menu' ? 'max-w-6xl' : 'max-w-5xl'
            } w-full border border-stone-200 shadow-2xl my-auto max-h-[95vh] lg:max-h-none flex flex-col overflow-hidden`}
          >
            {/* Modal Header */}
            <div className="shrink-0 flex justify-between items-center px-4 py-2.5 sm:px-5 sm:py-3 border-b border-stone-150 bg-white z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center text-xs font-bold shrink-0">
                  <i className={editingProduct ? 'fa-solid fa-pen-to-square' : 'fa-solid fa-plus'}></i>
                </div>
                <div className="min-w-0">
                  <h4 className="font-extrabold text-stone-900 text-sm sm:text-base leading-tight truncate">
                    {editingProduct ? 'Ürünü / Görseli Düzenle' : 'Menüye Yeni Ürün Ekle'}
                  </h4>
                  <p className="text-[11px] text-stone-500 truncate">
                    {editingProduct ? `"${editingProduct.name}" düzenleniyor` : 'Ürün bilgilerini, içecekleri, içeriği ve görseli tek ekranda ayarlayın'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddProductOpen(false);
                  resetProductForm();
                }}
                className="text-stone-400 hover:text-stone-700 p-1.5 rounded-xl hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
                title="Kapat"
              >
                <i className="fa-solid fa-xmark text-base"></i>
              </button>
            </div>

            <form onSubmit={handleProductSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto lg:overflow-visible overscroll-contain p-3 sm:p-4 touch-pan-y">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
                  {/* SÜTUN 1: GÖRSEL (ÜSTTE BÜYÜK), TEMEL BİLGİLER, STOK & SES */}
                  <div
                    className={`${
                      prodCategory === 'menu' ? 'lg:col-span-4' : 'lg:col-span-6'
                    } flex flex-col justify-between space-y-2 bg-stone-50/70 p-3 rounded-2xl border border-stone-200/80`}
                  >
                    <div className="space-y-2">
                      {/* Görsel Seçimi (Üstte ve Büyük) */}
                      <div className="space-y-1.5 bg-white p-2.5 rounded-xl border border-stone-200/90">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[10px] font-bold text-stone-700 uppercase tracking-wide flex items-center gap-1">
                            <i className="fa-solid fa-image text-brand-600"></i>
                            <span>Ürün Görseli</span>
                          </label>
                          <div className="flex items-center gap-0.5 bg-stone-100 p-0.5 rounded-lg text-[10px]">
                            <button
                              type="button"
                              onClick={() => setImageInputMode('upload')}
                              className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                                imageInputMode === 'upload'
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-600 hover:text-stone-900'
                              }`}
                            >
                              Yükle
                            </button>
                            <button
                              type="button"
                              onClick={() => setImageInputMode('presets')}
                              className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                                imageInputMode === 'presets'
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-600 hover:text-stone-900'
                              }`}
                            >
                              Şablon
                            </button>
                            <button
                              type="button"
                              onClick={() => setImageInputMode('url')}
                              className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                                imageInputMode === 'url'
                                  ? 'bg-white text-stone-900 shadow-2xs'
                                  : 'text-stone-600 hover:text-stone-900'
                              }`}
                            >
                              URL
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {(() => {
                            const previewUseContain =
                              prodImageFit === 'contain' ||
                              (prodImageFit === 'auto' &&
                                (prodCategory === 'drink' ||
                                  String(prodImageUrl || '').includes('/uploads/') ||
                                  String(prodImageUrl || '').startsWith('data:image/')));
                            const previewScale = (Math.min(180, Math.max(50, Number(prodImageZoom) || 100))) / 100;
                            return (
                              <div
                                className={`relative w-32 aspect-[4/3] rounded-2xl overflow-hidden border border-stone-300 shadow-sm shrink-0 ${
                                  previewUseContain
                                    ? 'bg-white p-1.5 flex items-center justify-center'
                                    : 'bg-stone-200'
                                }`}
                              >
                                {isUploadingImage ? (
                                  <div className="w-full h-full flex items-center justify-center bg-stone-900/70 text-white">
                                    <i className="fa-solid fa-spinner fa-spin text-base text-brand-400"></i>
                                  </div>
                                ) : (
                                  <img
                                    src={prodImageUrl}
                                    alt="Seçili Ürün Görseli"
                                    style={{ transform: `scale(${previewScale})` }}
                                    className={`${
                                      previewUseContain
                                        ? 'max-w-full max-h-full w-auto h-full object-contain'
                                        : 'w-full h-full object-cover'
                                    } transition-transform duration-150`}
                                    onError={(e) => {
                                      e.currentTarget.src = '/images/hero_banner.jpg';
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })()}
                          <div className="flex-1 min-w-0">
                            <input
                              type="file"
                              ref={fileInputRef}
                              onChange={handleImageUpload}
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                            />
                            {imageInputMode === 'upload' && (
                              <div
                                onClick={() => fileInputRef.current?.click()}
                                className="h-28 border border-dashed border-stone-300 hover:border-brand-400 rounded-xl px-3 flex flex-col items-center justify-center gap-1 text-center cursor-pointer bg-stone-50/70 hover:bg-brand-50/30 transition-all"
                              >
                                <i className="fa-solid fa-cloud-arrow-up text-brand-600 text-base"></i>
                                <p className="text-xs font-bold text-stone-700 leading-tight">
                                  Görsel Seç / Değiştir
                                </p>
                                <span className="text-[10px] text-stone-400 truncate max-w-full">
                                  {selectedFileName || 'PNG, JPG, WEBP'}
                                </span>
                              </div>
                            )}
                            {imageInputMode === 'presets' && (
                              <div className="flex flex-wrap items-center gap-1.5 max-h-28 overflow-y-auto p-1 bg-stone-50 rounded-xl border border-stone-200">
                                {PRODUCT_IMAGE_PRESETS.map((preset, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => {
                                      setProdImageUrl(preset.url);
                                      setSelectedFileName(`${preset.label} (Şablon)`);
                                    }}
                                    className={`p-0.5 rounded-lg border shrink-0 cursor-pointer ${
                                      prodImageUrl === preset.url
                                        ? 'border-brand-500 bg-brand-50'
                                        : 'border-stone-200 bg-white'
                                    }`}
                                    title={preset.label}
                                  >
                                    <img
                                      src={preset.url}
                                      alt={preset.label}
                                      className="w-9 h-9 rounded-md object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                            {imageInputMode === 'url' && (
                              <input
                                type="url"
                                value={prodImageUrl.startsWith('http') ? prodImageUrl : ''}
                                onChange={(e) => {
                                  setProdImageUrl(e.target.value);
                                  setSelectedFileName('Web Bağlantısı (URL)');
                                }}
                                placeholder="https://..."
                                className="w-full bg-stone-50 border border-stone-300 rounded-xl px-3 py-2 text-[11px] font-mono focus:outline-none focus:border-brand-500"
                              />
                            )}
                          </div>
                        </div>

                        {/* Dinamik Görsel Yakınlık / Uzaklık & Sığdırma Ayarı */}
                        <div className="pt-2 mt-1.5 border-t border-stone-100 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[10px] font-bold text-stone-600 flex items-center gap-1">
                              <i className="fa-solid fa-magnifying-glass-plus text-brand-600"></i>
                              <span>Görsel Yakınlık / Uzaklık</span>
                            </span>
                            <div className="flex items-center gap-0.5 bg-stone-100 p-0.5 rounded-lg text-[10px]">
                              {[
                                { id: 'auto', label: 'Otomatik' },
                                { id: 'contain', label: 'Uzak (Tam)' },
                                { id: 'cover', label: 'Yakın (Dolu)' },
                              ].map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setProdImageFit(m.id)}
                                  className={`px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                                    prodImageFit === m.id
                                      ? 'bg-white text-stone-900 shadow-2xs'
                                      : 'text-stone-500 hover:text-stone-800'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setProdImageZoom((z) => Math.max(50, (Number(z) || 100) - 5))}
                              className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs flex items-center justify-center cursor-pointer shrink-0"
                              title="Uzaklaştır"
                            >
                              -
                            </button>
                            <input
                              type="range"
                              min={50}
                              max={180}
                              step={5}
                              value={prodImageZoom}
                              onChange={(e) => setProdImageZoom(Number(e.target.value))}
                              aria-label="Görsel yakınlaştırma yüzdesi"
                              className="flex-1 accent-brand-600 cursor-pointer h-1.5"
                            />
                            <button
                              type="button"
                              onClick={() => setProdImageZoom((z) => Math.min(180, (Number(z) || 100) + 5))}
                              className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-black text-xs flex items-center justify-center cursor-pointer shrink-0"
                              title="Yakınlaştır"
                            >
                              +
                            </button>
                            <span className="min-w-[42px] text-center text-[10px] font-black text-stone-800 bg-stone-100 border border-stone-200 rounded-md px-1.5 py-0.5">
                              %{prodImageZoom}
                            </span>
                            {(prodImageZoom !== 100 || prodImageFit !== 'auto') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setProdImageZoom(100);
                                  setProdImageFit('auto');
                                }}
                                className="text-[10px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer shrink-0"
                                title="Varsayılana Sıfırla"
                              >
                                Sıfırla
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                          Ürün veya Menü Adı <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={prodName}
                          onChange={(e) => setProdName(e.target.value)}
                          placeholder="Örn: Ateşli Mega Menü"
                          className="w-full bg-white border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-semibold transition-all"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                            Satış Türü <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={prodCategory}
                            onChange={(e) => setProdCategory(e.target.value)}
                            className="app-select w-full bg-white border border-stone-200 hover:border-brand-400 rounded-xl px-2.5 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-semibold transition-all cursor-pointer"
                          >
                            <option value="menu">🍱 Menülü</option>
                            <option value="sandwich">🥪 Sandviç</option>
                            <option value="snack">🍟 Atıştırmalık</option>
                            <option value="drink">🥤 İçecek</option>
                          </select>
                        </div>
                        <div>
                          <label
                            className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1 truncate"
                            title={prodCategory === 'menu' ? 'Ek ücreti +₺0 olan içecekler bu fiyata dahildir' : undefined}
                          >
                            {prodCategory === 'menu' ? 'Baz Fiyat (₺ • +₺0 Dahil)' : 'Fiyat (₺)'}{' '}
                            <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            required
                            disabled={Boolean(editingProduct && !canManagePrices)}
                            value={prodPrice}
                            onChange={(e) => setProdPrice(e.target.value)}
                            placeholder="199.99"
                            className="w-full bg-white border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-semibold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                            Stok
                          </label>
                          <input
                            type="number"
                            min="0"
                            disabled={!canUpdateStock}
                            value={prodStock}
                            onChange={(e) => setProdStock(e.target.value)}
                            placeholder="25"
                            className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                            Durum
                          </label>
                          <button
                            type="button"
                            disabled={!canUpdateStock}
                            onClick={() => setProdIsAvailable(!prodIsAvailable)}
                            className={`w-full py-1.5 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                              prodIsAvailable
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-rose-50 text-rose-800 border-rose-300'
                            }`}
                          >
                            <i className={`fa-solid ${prodIsAvailable ? 'fa-circle-check text-emerald-600' : 'fa-ban text-rose-600'}`}></i>
                            <span>{prodIsAvailable ? 'Açık' : 'Kapalı'}</span>
                          </button>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                            Rozet
                          </label>
                          <input
                            type="text"
                            value={prodBadge}
                            onChange={(e) => setProdBadge(e.target.value)}
                            placeholder="Gurme"
                            className="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-medium transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-700 uppercase tracking-wide mb-1">
                          Kısa Açıklama (İsteğe Bağlı)
                        </label>
                        <textarea
                          rows={2}
                          value={prodDesc}
                          onChange={(e) => setProdDesc(e.target.value)}
                          placeholder="Özel susamlı sandviç ekmeğinde sıcak servis edilir..."
                          className="w-full bg-white border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-medium transition-all resize-none"
                        />
                      </div>
                    </div>

                    {/* Ürüne Özel Sipariş Sesi */}
                    <div className="bg-white p-2 rounded-xl border border-stone-200/90 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-stone-800 uppercase flex items-center gap-1">
                          <i className="fa-solid fa-volume-high text-indigo-600"></i>
                          <span className="truncate">Sipariş Sesi</span>
                        </span>
                        <span className="text-[10px] text-stone-400 block truncate">
                          {prodAudioUrl ? prodAudioFileName || 'Özel ses aktif' : 'Otomatik Türkçe okuma'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          ref={prodAudioInputRef}
                          type="file"
                          accept="audio/*,.mp3,.wav,.ogg,.m4a"
                          onChange={handleProductAudioSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => speakProductPreview(prodName || 'Örnek Menü', prodAudioUrl)}
                          className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Sesi dinle"
                        >
                          <i className="fa-solid fa-play text-[8px]"></i>
                          <span>Dinle</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => prodAudioInputRef.current?.click()}
                          className="bg-stone-900 hover:bg-black text-white px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Özel ses (.mp3, .wav) yükle"
                        >
                          <i className="fa-solid fa-upload text-[8px] text-amber-400"></i>
                          <span>{prodAudioUrl ? 'Değiştir' : 'Yükle'}</span>
                        </button>
                        {prodAudioUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setProdAudioUrl('');
                              setProdAudioFileName('');
                            }}
                            className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 p-1 rounded-lg text-[10px] cursor-pointer"
                            title="Özel Sesi Kaldır"
                          >
                            <i className="fa-solid fa-trash-can"></i>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* SÜTUN 2 (ORTA): MENÜ / ÜRÜN İÇERİĞİ & SANDVİÇ İÇERİĞİ */}
                  <div
                    className={`${
                      prodCategory === 'menu' ? 'lg:col-span-4' : 'lg:col-span-6'
                    } bg-stone-50/80 border border-stone-200 rounded-2xl p-3 flex flex-col justify-between gap-2.5`}
                  >
                    {/* Üst Bölüm: Menü İçeriği (Menülerde) veya Ürün İçeriği (Tekli Ürünlerde) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <label className="text-[11px] font-bold text-stone-800 uppercase tracking-wide flex items-center gap-1.5">
                          <i className="fa-solid fa-tags text-brand-600"></i>
                          <span>{prodCategory === 'menu' ? 'Menü İçeriği' : 'Ürün İçeriği'}</span>
                        </label>
                        <span className="text-[10px] text-stone-500 font-medium">
                          {prodCategory === 'menu' ? 'Paket özeti' : 'Müşteri çıkarabilir'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1 min-h-[44px] p-2 bg-white rounded-xl border border-stone-200">
                        {prodIngredients.length === 0 ? (
                          <span className="text-[11px] text-stone-400 italic px-1">
                            {prodCategory === 'menu'
                              ? 'Henüz menü içeriği eklenmedi...'
                              : 'Henüz içerik etiketi eklenmedi...'}
                          </span>
                        ) : (
                          prodIngredients.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 bg-brand-50 text-brand-900 border border-brand-200 px-2 py-0.5 rounded-md text-[11px] font-bold"
                            >
                              <span>{tag}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveIngredientTag(tag)}
                                className="w-3.5 h-3.5 rounded-full bg-brand-200/70 hover:bg-rose-500 hover:text-white text-brand-800 flex items-center justify-center text-[9px] transition-colors cursor-pointer"
                                title="Etiketi Kaldır"
                              >
                                <i className="fa-solid fa-xmark"></i>
                              </button>
                            </span>
                          ))
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={ingredientInput}
                          onChange={(e) => setIngredientInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddIngredientTag();
                            }
                          }}
                          placeholder={
                            prodCategory === 'menu'
                              ? "Menü öğesi yazın ve Enter'a basın..."
                              : "Malzeme yazın ve Enter'a basın..."
                          }
                          className="flex-1 min-w-0 bg-white border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-brand-500 font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddIngredientTag()}
                          className="bg-stone-900 hover:bg-black text-white text-[11px] font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                        >
                          <i className="fa-solid fa-plus text-[9px] text-amber-400"></i>
                          <span>Ekle</span>
                        </button>
                      </div>
                    </div>

                    {/* Alt Bölüm (Sadece Menülerde): Sandviç İçeriği (Müşteri 1. Ürün / 2. Ürün içinde çıkarabilir) */}
                    {prodCategory === 'menu' && (
                      <div className="space-y-2 pt-2.5 border-t border-stone-200/80">
                        <div className="flex items-center justify-between gap-1">
                          <label className="text-[11px] font-bold text-stone-800 uppercase tracking-wide flex items-center gap-1.5">
                            <i className="fa-solid fa-burger text-emerald-600"></i>
                            <span>Sandviç İçeriği</span>
                          </label>
                          <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full font-bold">
                            Müşteri çıkarabilir
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1 min-h-[54px] p-2 bg-white rounded-xl border border-emerald-200/80">
                          {prodSandwichIngredients.length === 0 ? (
                            <span className="text-[11px] text-stone-400 italic px-1">
                              Henüz sandviç malzemesi eklenmedi. Aşağıdan seçebilir veya yazabilirsiniz...
                            </span>
                          ) : (
                            prodSandwichIngredients.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-900 border border-emerald-200 px-2 py-0.5 rounded-md text-[11px] font-bold"
                              >
                                <span>{tag}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSandwichIngredientTag(tag)}
                                  className="w-3.5 h-3.5 rounded-full bg-emerald-200/70 hover:bg-rose-500 hover:text-white text-emerald-800 flex items-center justify-center text-[9px] transition-colors cursor-pointer"
                                  title="Sandviç Malzemesini Kaldır"
                                >
                                  <i className="fa-solid fa-xmark"></i>
                                </button>
                              </span>
                            ))
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={sandwichIngredientInput}
                            onChange={(e) => setSandwichIngredientInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddSandwichIngredientTag();
                              }
                            }}
                            placeholder="Sandviç malzemesi yazın ve Enter'a basın..."
                            className="flex-1 min-w-0 bg-white border border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-900 focus:outline-none focus:border-emerald-500 font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddSandwichIngredientTag()}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                          >
                            <i className="fa-solid fa-plus text-[9px]"></i>
                            <span>Ekle</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Hızlı Malzeme Seçimi (Menülerde Sandviç İçeriğine, tekli ürünlerde Ürün İçeriğine ekler) */}
                    <div className="space-y-1.5 pt-2 border-t border-stone-200/70">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-stone-400 uppercase block">
                          Hızlı Malzeme Seçimi:
                        </span>
                        {prodCategory === 'menu' && (
                          <span className="text-[9.5px] font-semibold text-emerald-600">
                            Sandviç içeriğine ekler
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {COMMON_INGREDIENT_TAGS.map((presetTag) => {
                          const targetList =
                            prodCategory === 'menu' ? prodSandwichIngredients : prodIngredients;
                          const isSelected = targetList.some(
                            (t) => t.toLocaleLowerCase('tr-TR') === presetTag.toLocaleLowerCase('tr-TR')
                          );
                          return (
                            <button
                              key={presetTag}
                              type="button"
                              onClick={() => {
                                if (prodCategory === 'menu') {
                                  if (isSelected) {
                                    setProdSandwichIngredients((prev) =>
                                      prev.filter(
                                        (t) =>
                                          t.toLocaleLowerCase('tr-TR') !==
                                          presetTag.toLocaleLowerCase('tr-TR')
                                      )
                                    );
                                  } else {
                                    handleAddSandwichIngredientTag(presetTag);
                                  }
                                } else if (isSelected) {
                                  setProdIngredients((prev) =>
                                    prev.filter(
                                      (t) =>
                                        t.toLocaleLowerCase('tr-TR') !==
                                        presetTag.toLocaleLowerCase('tr-TR')
                                    )
                                  );
                                } else {
                                  handleAddIngredientTag(presetTag);
                                }
                              }}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-all cursor-pointer flex items-center gap-1 ${
                                isSelected
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                                  : 'bg-white border-stone-200 text-stone-600 hover:border-brand-300 hover:text-stone-900'
                              }`}
                            >
                              <i
                                className={`fa-solid ${
                                  isSelected ? 'fa-check text-emerald-600' : 'fa-plus text-stone-400'
                                } text-[8px]`}
                              ></i>
                              <span>{presetTag}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* SÜTUN 3 (SAĞ): MENÜ İÇECEK FİYATLANDIRMASI (SADECE MENÜLERDE) */}
                  {prodCategory === 'menu' && (() => {
                    const modalMenuTier = getMenuSizeTier({ name: prodName });
                    const basePriceNum = parseFloat(prodPrice) || 0;
                    const canEditDrinks = canManagePrices || canManageOptions;
                    const existingLower = new Set(
                      prodMenuDrinks.map((d) => String(d.name || '').trim().toLocaleLowerCase('tr-TR'))
                    );
                    const candidateNames = [
                      ...(products || [])
                        .filter((pr) => pr.category === 'drink' && pr.isAvailable !== false)
                        .map((pr) => pr.name),
                      'Ayran',
                      'Kutu Kola',
                      '1 Litre Kola',
                      '2.5 Litre Kola',
                      'Fanta',
                      'Sprite',
                      'Şalgam',
                      'Ice Tea',
                      'Su',
                      'Soda',
                    ];
                    const quickDrinkSuggestions = [];
                    const seenSuggestions = new Set();
                    candidateNames.forEach((rawName) => {
                      const clean = String(rawName || '').trim();
                      const lower = clean.toLocaleLowerCase('tr-TR');
                      if (!clean || existingLower.has(lower) || seenSuggestions.has(lower)) return;
                      seenSuggestions.add(lower);
                      quickDrinkSuggestions.push(clean);
                    });

                    return (
                      <div className="lg:col-span-4 bg-amber-50/70 border border-amber-200 rounded-2xl p-3 flex flex-col justify-between gap-2.5">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[11px] font-extrabold text-stone-900 truncate">
                                🥤 Menü İçecekleri ({modalMenuTier}K)
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${
                                  prodMenuDrinksCustomized
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {prodMenuDrinksCustomized ? 'Özel' : `Genel ${modalMenuTier}K`}
                              </span>
                            </div>
                            {prodMenuDrinksCustomized && canEditDrinks && (
                              <button
                                type="button"
                                disabled={savingModalDrinks}
                                onClick={handleResetModalDrinksToTier}
                                className="text-[10px] font-bold text-stone-600 hover:text-stone-900 bg-white border border-stone-200 px-2 py-0.5 rounded-lg cursor-pointer transition-colors shrink-0"
                              >
                                Sıfırla
                              </button>
                            )}
                          </div>

                          {/* İçecek Satırları */}
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                            {prodMenuDrinks.map((dr) => {
                              const dPrice = Math.max(0, Number(dr.price) || 0);
                              const isActive = dr.isAvailable !== false;
                              return (
                                <div
                                  key={dr.id || dr.name}
                                  className={`flex items-center gap-1 p-1.5 rounded-xl border transition-colors ${
                                    isActive
                                      ? 'bg-white border-amber-200/80'
                                      : 'bg-stone-100/80 border-stone-200 opacity-75'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={!canEditDrinks}
                                    onClick={() => handleUpdateModalDrink(dr.id, { isAvailable: !isActive })}
                                    className={`px-1.5 py-1 rounded-md text-[10px] font-bold shrink-0 cursor-pointer border transition-colors ${
                                      isActive
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                        : 'bg-stone-200 text-stone-600 border-stone-300 hover:bg-stone-300'
                                    }`}
                                    title={isActive ? 'Aktif' : 'Pasif'}
                                  >
                                    {isActive ? 'Aktif' : 'Pasif'}
                                  </button>
                                  <input
                                    type="text"
                                    disabled={!canEditDrinks}
                                    value={dr.name}
                                    onChange={(e) => handleUpdateModalDrink(dr.id, { name: e.target.value })}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') e.preventDefault();
                                    }}
                                    placeholder="İçecek"
                                    className="flex-1 min-w-0 bg-stone-50 focus:bg-white border border-stone-200 rounded-md px-2 py-1 text-[11px] font-bold text-stone-900 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                                  />
                                  <div className="relative shrink-0">
                                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-500">
                                      +₺
                                    </span>
                                    <input
                                      type="number"
                                      min="0"
                                      max="500"
                                      step="1"
                                      disabled={!canEditDrinks}
                                      value={dr.price ?? 0}
                                      onChange={(e) => handleUpdateModalDrink(dr.id, { price: e.target.value })}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') e.preventDefault();
                                      }}
                                      aria-label={`${dr.name} ek ücreti`}
                                      className="w-[70px] bg-stone-50 focus:bg-white border border-amber-300 rounded-md pl-6 pr-1.5 py-1 text-[11px] font-extrabold text-stone-900 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                                    />
                                  </div>
                                  <span className="text-[10px] font-extrabold text-stone-700 w-16 text-right shrink-0">
                                    ₺{(basePriceNum + dPrice).toFixed(0)}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canEditDrinks}
                                    onClick={() => handleRemoveModalDrink(dr.id)}
                                    className="p-1 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                                    title="Kaldır"
                                  >
                                    <i className="fa-solid fa-trash-can text-[11px]"></i>
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          {/* Hızlı İçecek Ekleme */}
                          {canEditDrinks && quickDrinkSuggestions.length > 0 && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold text-stone-500 block">Hızlı Ekle:</span>
                              <div className="flex flex-wrap gap-1">
                                {quickDrinkSuggestions.slice(0, 8).map((suggName) => (
                                  <button
                                    key={suggName}
                                    type="button"
                                    onClick={() =>
                                      handleAddModalDrink(
                                        suggName,
                                        /kola|cola/i.test(suggName) ? menuColaExtraPrice : 0
                                      )
                                    }
                                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-white hover:bg-amber-100 text-stone-700 hover:text-amber-900 border border-amber-200 cursor-pointer transition-colors"
                                  >
                                    + {suggName}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2 pt-2 border-t border-amber-200/70">
                          {canEditDrinks && (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={newModalDrinkName}
                                onChange={(e) => setNewModalDrinkName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddModalDrink();
                                  }
                                }}
                                placeholder="İçecek adı (Fanta, Şalgam...)"
                                className="flex-1 min-w-0 bg-white border border-stone-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-stone-900 focus:outline-none focus:border-brand-500"
                              />
                              <div className="relative shrink-0">
                                <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-500">
                                  +₺
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  max="500"
                                  step="1"
                                  value={newModalDrinkPrice}
                                  onChange={(e) => setNewModalDrinkPrice(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddModalDrink();
                                    }
                                  }}
                                  aria-label="Yeni içecek ek ücreti (TL)"
                                  className="w-[70px] bg-white border border-amber-300 rounded-lg pl-6 pr-1.5 py-1 text-[11px] font-extrabold text-stone-900 focus:outline-none focus:border-brand-500"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAddModalDrink()}
                                className="bg-stone-800 hover:bg-stone-900 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer transition-colors shrink-0"
                              >
                                + Ekle
                              </button>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-stone-500 leading-tight">
                              Kaydedince bu menüye özel olur
                            </span>
                            {canEditDrinks && (
                              <button
                                type="button"
                                disabled={savingModalDrinks}
                                onClick={handleApplyModalDrinksToTier}
                                className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[10px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition-all whitespace-nowrap shrink-0"
                              >
                                {savingModalDrinks ? 'Kaydediliyor...' : `Tüm ${modalMenuTier}K Menülere Uygula`}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-2.5 sm:px-5 sm:py-3 border-t border-stone-150 bg-stone-50/90 rounded-b-2xl sm:rounded-b-3xl">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddProductOpen(false);
                    resetProductForm();
                  }}
                  className="px-4 py-2 bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={isUploadingImage}
                  className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isUploadingImage ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      <span>Görsel Yükleniyor...</span>
                    </>
                  ) : editingProduct ? (
                    <>
                      <i className="fa-solid fa-check"></i>
                      <span>Değişiklikleri Kaydet</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-plus"></i>
                      <span>Ürünü Görseliyle Ekle</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SİPARİŞ DETAYI, ADİSYON & DURUM GEÇMİŞİ */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-stone-900/50 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full p-4 sm:p-6 border border-stone-200 shadow-2xl space-y-3.5 my-auto max-h-[92vh] overflow-y-auto overscroll-contain">
            {/* Header */}
            <div className="flex justify-between items-start pb-4 border-b border-stone-100">
              <div>
                <div className="flex items-center gap-2.5">
                  <h4 className="font-extrabold text-stone-900 text-lg">
                    Sipariş #{detailOrder.orderNumber || detailOrder.id}
                  </h4>
                  <span
                    className={`text-xs font-bold px-3 py-0.5 rounded-full border ${
                      (STATUS_CONFIG[detailOrder.status] || STATUS_CONFIG['Yeni']).bg
                    } ${(STATUS_CONFIG[detailOrder.status] || STATUS_CONFIG['Yeni']).text} ${
                      (STATUS_CONFIG[detailOrder.status] || STATUS_CONFIG['Yeni']).border
                    }`}
                  >
                    {(STATUS_CONFIG[detailOrder.status] || STATUS_CONFIG['Yeni']).label}
                  </span>
                </div>
                <span className="text-xs text-stone-400 block mt-0.5">
                  {detailOrder.date} &bull; Oluşturuldu: {formatElapsedTime(detailOrder.createdAt)}
                </span>
              </div>
              <button
                onClick={() => setDetailOrder(null)}
                className="text-stone-400 hover:text-stone-600 cursor-pointer p-2 rounded-xl hover:bg-stone-100"
              >
                <i className="fa-solid fa-xmark text-xl"></i>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Customer & Address */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-100 text-xs space-y-1.5">
                <p>
                  <strong>Müşteri:</strong> {detailOrder.customerName}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p>
                    <strong>Telefon:</strong>{' '}
                    <a href={`tel:${detailOrder.phone}`} className="text-brand-600 underline font-semibold">
                      {detailOrder.phone}
                    </a>
                  </p>
                  {detailOrder.phone && (
                    <a
                      href={buildWhatsAppOrderConfirmUrl(detailOrder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer shadow-2xs"
                      title="Müşteriye WhatsApp Onay Mesajı Gönder"
                    >
                      <i className="fa-brands fa-whatsapp text-emerald-600 text-sm"></i>
                      <span>WhatsApp'tan Onay İste</span>
                    </a>
                  )}
                </div>
                <p>
                  <strong>Teslimat Adresi:</strong> {detailOrder.address}
                </p>
                {(() => {
                  const detailRawNote = String(detailOrder.notes || detailOrder.orderNote || '');
                  const detailDelivery = parseDeliveryDistanceTag(detailRawNote);
                  const detailRegion = parseRegionCheckTag(detailDelivery.cleanNote);
                  const detailApproval = parseOrderApprovalInfo(detailRegion.cleanNote);
                  return (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span
                        className={`inline-flex items-center gap-1.5 border rounded-lg px-2 py-0.5 text-[11px] font-bold ${detailApproval.approvalClass}`}
                      >
                        <i className={`${detailApproval.approvalIcon} text-[11px]`}></i>
                        <span>Onay Türü: {detailApproval.approvalLabel}</span>
                      </span>
                      {detailApproval.cleanedNote && (
                        <p className="text-brand-700 font-medium">
                          <strong>Müşteri Notu:</strong> "{detailApproval.cleanedNote}"
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Payment Summary */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-100 text-xs flex flex-col justify-between space-y-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-stone-500">
                    <span>Ödeme Yöntemi:</span>
                    <span className="font-bold text-stone-800">{detailOrder.paymentMethod || 'Kapıda Nakit'} (Elden)</span>
                  </div>
                  <div className="flex justify-between text-stone-500">
                    <span>Ödeme Durumu:</span>
                    <span className={`font-bold ${detailOrder.paymentStatus === 'Ödendi' ? 'text-green-700' : 'text-amber-700'}`}>
                      {detailOrder.paymentStatus || 'Bekleniyor'}
                    </span>
                  </div>
                </div>
                <div className="flex justify-between text-base font-black text-stone-900 pt-2 border-t border-stone-200">
                  <span>Toplam Tutar:</span>
                  <BlurredAmount
                    canView={canViewRevenue}
                    amount={`₺${Number(detailOrder.total || 0).toFixed(2)}`}
                    className="text-brand-600 font-black"
                  />
                </div>
              </div>
            </div>

            {/* Courier Assignment & Quick Routing Bar in Detail Modal */}
            {isCourierEnabled && (
              <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300/80 p-3.5 sm:p-4 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-stone-950 flex items-center justify-center font-bold shrink-0 shadow-xs">
                    <i className="fa-solid fa-motorcycle text-base"></i>
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-900 block">
                      Atanan Paket Kuryesi
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-stone-900">
                      {detailOrder.courierName ? (
                        <span className="text-emerald-700 flex items-center gap-1.5">
                          <i className="fa-solid fa-circle-check text-xs"></i>
                          {detailOrder.courierName}
                        </span>
                      ) : (
                        <span className="text-stone-500">Henüz Kurye Atanmadı</span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 sm:w-auto sm:min-w-[300px]">
                  {['Hazır', 'Kurye Teslim Aldı', 'Yolda', 'Teslim Edildi'].includes(detailOrder.status) ? (() => {
                    const savedCourier = detailOrder.courierName || '';
                    const {
                      draftCourier,
                      hasCourierChange,
                      isAssigning,
                      icon,
                      label,
                      className: btnClassName
                    } = getCourierAssignButtonState({
                      orderId: detailOrder.id,
                      savedCourier,
                      modalMode: true
                    });

                    return (
                      <div className="flex items-center gap-2 w-full">
                        <select
                          value={draftCourier}
                          disabled={isAssigning}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCourierDrafts(prev => ({ ...prev, [detailOrder.id]: val }));
                          }}
                          className={`app-select border rounded-xl px-3.5 py-2.5 text-xs font-black focus:outline-none focus:ring-2 focus:ring-amber-500/25 cursor-pointer flex-1 min-w-0 transition-all shadow-xs disabled:opacity-60 ${
                            hasCourierChange
                              ? 'bg-amber-50 border-amber-400 text-amber-950'
                              : savedCourier
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-white border-amber-300 text-stone-800'
                          }`}
                        >
                          <option value="">🛵 Kurye Seçiniz...</option>
                          {courierOptions.map((cName) => (
                            <option key={cName} value={cName}>
                              🛵 {cName}
                            </option>
                          ))}
                          {savedCourier && !courierOptions.includes(savedCourier) && (
                            <option value={savedCourier}>🛵 {savedCourier}</option>
                          )}
                        </select>
                        <button
                          type="button"
                          disabled={isAssigning || !hasCourierChange}
                          onClick={() => handleAssignCourier(detailOrder.id, draftCourier)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-black transition-all shrink-0 shadow-xs ${btnClassName}`}
                        >
                          <i className={`${icon} text-[11px]`}></i>
                          <span>{label}</span>
                        </button>
                      </div>
                    );
                  })() : (
                    <div className="w-full bg-white/80 border border-dashed border-amber-300 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-amber-800 text-center">
                      Kuryeye verildiğinde atama açılır
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Products Breakdown */}
              <div className="space-y-2 text-xs">
                <strong className="block text-stone-800">Sipariş Edilen Ürünler:</strong>
                <div className="divide-y divide-stone-100 border border-stone-100 rounded-2xl overflow-hidden">
                  {Array.isArray(detailOrder.items) ? (
                    detailOrder.items.map((it, idx) => (
                      <div key={idx} className="p-3 flex justify-between bg-white">
                        <div>
                          <span className="font-semibold text-stone-900">
                            {it.quantity}x {it.name}
                          </span>
                          {it.details && (() => {
                            const formattedLines = formatReceiptDetailLines(it.details);
                            return formattedLines.length > 0 ? (
                              <div className="mt-1 space-y-0.5 text-[10px] text-stone-500">
                                {formattedLines.map((line, lIdx) => (
                                  <div
                                    key={lIdx}
                                    className={
                                      line.type === 'heading'
                                        ? 'font-extrabold text-stone-700 pt-0.5'
                                        : line.type === 'slot'
                                        ? 'pl-2.5 text-stone-600'
                                        : ''
                                    }
                                  >
                                    {line.type === 'line' ? `↳ ${line.text}` : line.text}
                                  </div>
                                ))}
                              </div>
                            ) : null;
                          })()}
                        </div>
                        <BlurredAmount
                          canView={canViewRevenue}
                          amount={`₺${(it.price * it.quantity).toFixed(2)}`}
                          className="font-bold text-stone-800"
                        />
                      </div>
                    ))
                  ) : (
                    <div className="p-3 bg-white">{detailOrder.items}</div>
                  )}
                </div>
              </div>

              {/* Status History (Audit Trail) */}
              <div className="space-y-2">
                <strong className="block text-stone-800 text-xs">Durum Değişikliği Tarihçesi:</strong>
                <div className="space-y-1.5 text-[11px]">
                  {detailOrder.statusHistory && detailOrder.statusHistory.length > 0 ? (
                    detailOrder.statusHistory.slice(-4).map((h, i) => (
                      <div key={i} className="flex items-start gap-2 bg-stone-50 p-2.5 rounded-xl border border-stone-100">
                        <span className="w-1.5 h-1.5 rounded-full bg-stone-400 mt-1.5 shrink-0"></span>
                        <div className="flex-1">
                          <span className="font-bold text-stone-800">{h.status}</span> &bull;{' '}
                          <span className="text-stone-500">{h.user}</span>
                          <p className="text-[10px] text-stone-400">
                            {new Date(h.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} &bull; {h.note}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-stone-400 text-[11px]">Geçmiş kaydı bulunmuyor.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Primary Status Action Bar (Onayla / Hazırlamaya Başla / Kuryeye Ver / İptal Et) */}
            {(() => {
              const modalNextAction = getNextStep(detailOrder.status, isCourierEnabled);
              const modalIsTerminal =
                detailOrder.status === 'Teslim Edildi' || detailOrder.status === 'İptal Edildi';
              if (!modalNextAction && modalIsTerminal) return null;
              return (
                <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-stone-600 font-medium">
                    <span className="font-extrabold text-stone-900 block">Hızlı Sipariş İşlemi</span>
                    <span>
                      {detailOrder.status === 'Yeni' || detailOrder.status === 'Görüntülendi'
                        ? 'Bu sipariş onayınızı bekliyor. Onayladığınızda mutfak sırasına alınır.'
                        : 'Siparişi bir sonraki operasyon adımına ilerletebilirsiniz.'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {modalNextAction && (
                      <button
                        type="button"
                        onClick={() => handleProgressStatus(detailOrder.id, modalNextAction.nextStatus)}
                        className={`flex-1 sm:flex-none px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm shadow-sm transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${modalNextAction.color}`}
                      >
                        <i className={modalNextAction.icon}></i>
                        <span>{modalNextAction.label}</span>
                      </button>
                    )}
                    {!modalIsTerminal && (
                      <button
                        type="button"
                        onClick={() => setCancelModalOrder(detailOrder)}
                        className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 font-bold text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <i className="fa-solid fa-ban"></i>
                        <span>İptal Et</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Modal Footer Controls */}
            <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setReceiptPreviewHtml(generateReceiptHtml(detailOrder, adminSettings))}
                className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 py-3 px-4 rounded-2xl text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors active:scale-95 shadow-2xs"
                title="Yazdırmadan önce fiş görünümünü ekranda incele"
              >
                <i className="fa-solid fa-eye text-amber-700"></i>
                <span>Fiş Önizle</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  printThermalReceipt(detailOrder, adminSettings);
                  showToast(`Sipariş #${detailOrder.orderNumber || detailOrder.id} fişi Xprinter yazıcıya gönderildi 🧾`, 'info');
                }}
                className="bg-brand-50 hover:bg-brand-100 text-brand-800 border border-brand-200 py-3 px-5 rounded-2xl text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors active:scale-95 shadow-xs"
              >
                <i className="fa-solid fa-print text-brand-600"></i>
                <span>{isCourierEnabled ? 'Mutfak / Kurye Fişi Yazdır (80mm)' : 'Mutfak / Sipariş Fişi Yazdır (80mm)'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDeleteOrderError('');
                  setDeleteAdminPassword('');
                  setDeleteSupervisorEmail('');
                  setDeleteRestoreStock(detailOrder.status !== 'İptal Edildi');
                  setDeleteModalOrder(detailOrder);
                }}
                className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 py-3 px-4 rounded-2xl text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-2 transition-colors"
                title="Siparişi Kalıcı Olarak Sil (Yönetici Onaylı)"
              >
                <i className="fa-solid fa-trash-can text-rose-600"></i>
                <span>Siparişi Sil</span>
              </button>

              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="flex-1 bg-stone-900 hover:bg-black text-white py-3 rounded-2xl text-xs sm:text-sm font-bold cursor-pointer transition-colors text-center"
              >
                Kapat
              </button>
            </div>

            {/* Hidden Printable Thermal POS Slip (80mm) */}
            <div
              id="thermal-receipt"
              className="hidden"
              style={{
                fontFamily: resolveReceiptFontCss(adminSettings?.receiptFontFamily),
                fontSize: `${resolveReceiptBaseFontSize(adminSettings?.receiptFontSize, adminSettings?.receiptPaperWidth === '58mm')}px`,
              }}
            >
              <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                <h2 style={{ fontSize: '21px', fontWeight: 'bold', margin: '0 0 3px 0' }}>
                  {(adminSettings?.storeName || 'SANDVİÇ DİYARI').toUpperCase()}
                </h2>
                <p style={{ fontSize: '13px', margin: '0' }}>
                  {adminSettings?.storeAddress || 'Torbalı Mah. Hüseyin Kurtuldu Sk. No:32 Torbalı / İZMİR'}
                </p>
                <p style={{ fontSize: '13px', margin: '0' }}>
                  TEL: {adminSettings?.storePhone || '0 552 104 55 35'}
                </p>
                <div style={{ borderBottom: '1px dashed #000', margin: '7px 0' }}></div>
                <h3 style={{ fontSize: '18px', fontWeight: 'bold', margin: '3px 0' }}>
                  ADİSYON: #{detailOrder.orderNumber || detailOrder.id}
                </h3>
                <p style={{ fontSize: '13px', margin: '0' }}>
                  Tarih: {detailOrder.date} - {new Date(detailOrder.createdAt || Date.now()).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '7px 0' }}></div>

              <div style={{ fontSize: '14px', marginBottom: '7px', lineHeight: 1.38 }}>
                <p style={{ margin: '3px 0' }}><strong>MÜŞTERİ:</strong> {detailOrder.customerName}</p>
                <p style={{ margin: '3px 0' }}><strong>TEL:</strong> {detailOrder.phone}</p>
                <p style={{ margin: '3px 0' }}><strong>ADRES:</strong> {detailOrder.address}</p>
                {(() => {
                  const receiptNote = parseOrderApprovalInfo(
                    parseRegionCheckTag(
                      parseDeliveryDistanceTag(String(detailOrder.notes || detailOrder.orderNote || '')).cleanNote
                    ).cleanNote
                  ).cleanedNote;
                  return receiptNote ? (
                    <p style={{ margin: '3px 0', fontWeight: 'bold', fontSize: '15px' }}>*** NOT: {receiptNote} ***</p>
                  ) : null;
                })()}
                <p style={{ margin: '3px 0' }}><strong>ÖDEME:</strong> {detailOrder.paymentMethod || 'Kapıda Nakit'} ({detailOrder.paymentStatus || 'Bekleniyor'})</p>
              </div>

              <div style={{ borderBottom: '1px dashed #000', margin: '7px 0' }}></div>

              <table style={{ width: '100%', fontSize: '15px', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #000' }}>
                    <th style={{ padding: '3px 0', fontSize: '13px' }}>Ürün</th>
                    <th style={{ textAlign: 'right', padding: '3px 0', fontSize: '13px' }}>Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.isArray(detailOrder.items) ? (
                    detailOrder.items.flatMap((it, idx) => {
                      const count = Math.max(1, Math.min(100, Math.floor(Number(it.quantity || 1))));
                      const detailLines = formatReceiptDetailLines(it.details);
                      return Array.from({ length: count }).map((_, copyIdx) => (
                        <tr key={`${idx}_${copyIdx}`} style={{ verticalAlign: 'top', borderBottom: '1px dotted #999' }}>
                          <td style={{ padding: '5px 0' }}>
                            <strong style={{ fontSize: '16px' }}>1x {it.name}</strong>
                            {detailLines.length > 0 && (
                              <div style={{ fontSize: '14px', lineHeight: 1.35, marginTop: '2px' }}>
                                {detailLines.map((line, lIdx) => (
                                  <div
                                    key={lIdx}
                                    style={
                                      line.type === 'heading'
                                        ? { fontWeight: 'bold', marginTop: '3px' }
                                        : line.type === 'slot'
                                        ? { paddingLeft: '10px', fontWeight: 'bold' }
                                        : { fontWeight: 'bold' }
                                    }
                                  >
                                    {line.type === 'line' ? `↳ ${line.text}` : line.text}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', padding: '5px 0', whiteSpace: 'nowrap', fontSize: '16px', fontWeight: 'bold' }}>
                            ₺{Number(it.price || 0).toFixed(2)}
                          </td>
                        </tr>
                      ));
                    })
                  ) : (
                    <tr>
                      <td colSpan="2">{detailOrder.items}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div style={{ borderBottom: '1px dashed #000', margin: '7px 0' }}></div>

              <div style={{ fontSize: '19px', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between' }}>
                <span>TOPLAM:</span>
                <span>₺{Number(detailOrder.total || 0).toFixed(2)}</span>
              </div>

              <div style={{ textAlign: 'center', marginTop: '12px', fontSize: '13px', fontWeight: 'bold' }}>
                <p style={{ margin: '2px 0' }}>{adminSettings?.receiptFooter || 'Bizi Tercih Ettiğiniz İçin Teşekkür Ederiz!'}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FİŞ ÖNİZLEME (YAZDIRMADAN ÖNCE EKRANDA GÖR) */}
      {receiptPreviewHtml && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptPreviewHtml('');
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-stone-900/65 backdrop-blur-xs"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-4 sm:p-5 border border-stone-200 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-receipt text-amber-600"></i>
                <h4 className="font-extrabold text-stone-900 text-sm">
                  Fiş Önizleme ({adminSettings?.receiptPaperWidth || '80mm'})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setReceiptPreviewHtml('')}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center cursor-pointer"
              >
                <i className="fa-solid fa-xmark text-xs"></i>
              </button>
            </div>
            <div className="bg-stone-100 rounded-2xl p-3 flex justify-center">
              <div
                className="bg-white shadow-md border border-stone-300 rounded-lg overflow-hidden"
                style={{ width: adminSettings?.receiptPaperWidth === '58mm' ? '260px' : '340px' }}
              >
                <iframe
                  title="Sipariş Fiş Önizleme"
                  srcDoc={receiptPreviewHtml}
                  className="w-full h-[520px] border-0 bg-white"
                />
              </div>
            </div>
            <div className="flex gap-2">
              {detailOrder && (
                <button
                  type="button"
                  onClick={() => {
                    printThermalReceipt(detailOrder, adminSettings);
                    setReceiptPreviewHtml('');
                    showToast(`Sipariş #${detailOrder.orderNumber || detailOrder.id} fişi yazıcıya gönderildi 🧾`, 'info');
                  }}
                  className="flex-1 bg-brand-600 hover:bg-brand-700 text-white py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <i className="fa-solid fa-print"></i>
                  <span>Yazdır</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setReceiptPreviewHtml('')}
                className="flex-1 bg-stone-900 hover:bg-black text-white py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SİPARİŞ İPTAL ONAY & GEREKÇE */}
      {cancelModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-stone-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 border border-stone-200 shadow-2xl space-y-4 my-auto max-h-[95vh] overflow-y-auto no-scrollbar">
            <div>
              <h4 className="font-extrabold text-red-600 text-lg">Siparişi İptal Et</h4>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                #{cancelModalOrder.orderNumber || cancelModalOrder.id} numaralı siparişi iptal etmek istediğinize emin misiniz?
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 uppercase mb-1.5">
                İptal Gerekçesi
              </label>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="app-select w-full bg-stone-50 hover:bg-stone-100/60 border border-stone-200 rounded-2xl px-4 py-3.5 text-sm font-semibold focus:outline-none focus:border-red-500 cursor-pointer shadow-2xs"
              >
                <option value="Müşteri talebi">Müşteri talebi</option>
                <option value="Adres servis alanı dışı">Adres servis alanı dışı</option>
                <option value="Ürün stoğu tükendi">Ürün stoğu tükendi</option>
                <option value="Müşteriye ulaşılamadı">Müşteriye ulaşılamadı</option>
                <option value="Diğer">Diğer (Belirtin)</option>
              </select>
            </div>

            {cancelReason === 'Diğer' && (
              <div>
                <input
                  type="text"
                  value={customCancelReason}
                  onChange={(e) => setCustomCancelReason(e.target.value)}
                  placeholder="Gerekçe yazın..."
                  className="w-full bg-stone-50 border border-stone-200 rounded-2xl px-4 py-3.5 text-sm focus:outline-none focus:border-red-500"
                />
              </div>
            )}

            <div className="flex gap-3 pt-3">
              <button
                type="button"
                onClick={() => setCancelModalOrder(null)}
                className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-700 py-3.5 rounded-2xl text-sm font-bold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-3.5 rounded-2xl text-sm font-bold cursor-pointer"
              >
                İptali Onayla
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SİPARİŞİ KALICI OLARAK SİL (YETKİ DURUMUNA DUYARLI) */}
      {deleteModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-stone-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 border border-stone-200 shadow-2xl space-y-4 my-auto max-h-[95vh] overflow-y-auto no-scrollbar">
            {/* Modal Üst Başlık & Rozet */}
            <div className="flex items-start gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shrink-0 shadow-inner ${
                  canDeleteOrder ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-700'
                }`}
              >
                <i className={canDeleteOrder ? 'fa-solid fa-trash-can' : 'fa-solid fa-shield-halved'}></i>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-extrabold text-stone-900 text-base">
                    {canDeleteOrder ? 'Siparişi Kalıcı Olarak Sil' : 'Yönetici / Restoran Müdürü Onayı Gerekli'}
                  </h4>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      canDeleteOrder
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {canDeleteOrder ? '✓ Yetkiniz Doğrulandı' : '🔒 Yönetici Onayı Şart'}
                  </span>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  #{deleteModalOrder.orderNumber || deleteModalOrder.id} numaralı sipariş kaydı veritabanından kalıcı olarak silinecektir.
                </p>
              </div>
            </div>

            {/* Yetki Durumu Bilgi Kartı */}
            {canDeleteOrder ? (
              <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-2xl p-3 flex items-start gap-2.5 text-xs text-emerald-900">
                <i className="fa-solid fa-circle-check text-emerald-600 mt-0.5 shrink-0 text-sm"></i>
                <div className="min-w-0">
                  <span className="font-bold block">
                    Sipariş silme yetkiniz bulunmaktadır ({adminUser?.name || 'Siz'} • {adminUser?.role || 'Yetkili Rol'}).
                  </span>
                  <span className="text-[11px] text-emerald-700 block mt-0.5">
                    Bu işlem geri alınamaz. Siparişi kalıcı olarak kaldırmak için aşağıdaki butona tıklayabilirsiniz.
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3 flex items-start gap-2.5 text-xs text-amber-950">
                <i className="fa-solid fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0 text-sm"></i>
                <div className="min-w-0">
                  <span className="font-bold block">
                    Giriş yaptığınız hesapta ({adminUser?.name || 'Mevcut Personel'}) sipariş silme yetkisi bulunmuyor.
                  </span>
                  <span className="text-[11px] text-amber-800 block mt-0.5">
                    Siparişin silinebilmesi için bir <strong>Restoran Müdürü</strong> veya <strong>Süper Yönetici</strong> onay şifresi gereklidir. Rastgele veya hatalı şifrelerle silme işlemi yapılamaz.
                  </span>
                </div>
              </div>
            )}

            {/* Sipariş Özeti */}
            <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200/80 space-y-1.5 text-xs text-stone-700">
              <div className="flex justify-between">
                <span className="text-stone-400">Müşteri:</span>
                <span className="font-bold text-stone-900">{deleteModalOrder.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Telefon:</span>
                <span className="font-semibold">{deleteModalOrder.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Tutar & Durum:</span>
                <span className="inline-flex items-center gap-1.5">
                  <BlurredAmount
                    canView={canViewRevenue}
                    amount={`₺${Number(deleteModalOrder.total || deleteModalOrder.subtotal || 0).toFixed(2)}`}
                    className="text-brand-600 font-bold"
                  />
                  <span>&bull; {deleteModalOrder.status}</span>
                </span>
              </div>
            </div>

            {/* Stok İade Opsiyonu */}
            <label className="flex items-center gap-2.5 text-xs text-stone-700 cursor-pointer select-none bg-stone-50 p-2.5 rounded-xl border border-stone-200">
              <input
                type="checkbox"
                checked={deleteRestoreStock}
                onChange={(e) => setDeleteRestoreStock(e.target.checked)}
                className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-stone-300 cursor-pointer"
              />
              <span className="font-medium text-stone-800">
                Bu siparişteki ürünlerin stok adetlerini geri yükle (stok iadesi yap)
              </span>
            </label>

            {/* Hata Mesajı */}
            {deleteOrderError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs p-3 rounded-xl flex items-center gap-2">
                <i className="fa-solid fa-circle-exclamation shrink-0 text-rose-500"></i>
                <span className="font-medium">{deleteOrderError}</span>
              </div>
            )}

            {/* Şifre Doğrulama Formu */}
            <form onSubmit={handleConfirmDeleteOrder} className="space-y-3.5 pt-1">
              {!canDeleteOrder && (
                <div className="space-y-3 bg-stone-50/80 p-3.5 rounded-2xl border border-stone-200">
                  {/* Yönetici Seçimi */}
                  {supervisors.length > 0 && (
                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        Onay Verecek Restoran Müdürü / Yönetici
                      </label>
                      <select
                        value={deleteSupervisorEmail}
                        onChange={(e) => setDeleteSupervisorEmail(e.target.value)}
                        className="app-select w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-semibold text-stone-900 focus:outline-none focus:border-amber-500 cursor-pointer"
                      >
                        <option value="">Tüm Yetkili Yöneticiler (Herhangi biri onaylayabilir)</option>
                        {supervisors.map((s) => (
                          <option key={s.id || s.email} value={s.email}>
                            {s.name} ({s.roleName})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Yönetici Şifresi */}
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      Yönetici Onay Şifresi <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      autoFocus
                      value={deleteAdminPassword}
                      onChange={(e) => setDeleteAdminPassword(e.target.value)}
                      placeholder="Müdür / Yönetici şifresini giriniz..."
                      className="w-full bg-white border border-stone-300 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none focus:border-amber-500 font-medium transition-all"
                    />
                    <span className="text-[11px] text-stone-400 mt-1 block">
                      Yalnızca sipariş silme yetkisine sahip aktif yöneticilerin şifresi kabul edilir.
                    </span>
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isDeletingOrder}
                  onClick={() => {
                    setDeleteModalOrder(null);
                    setDeleteAdminPassword('');
                    setDeleteSupervisorEmail('');
                    setDeleteOrderError('');
                  }}
                  className="flex-1 bg-stone-100 hover:bg-stone-200 text-stone-700 py-2.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={isDeletingOrder || (!canDeleteOrder && !deleteAdminPassword.trim())}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:bg-stone-300 disabled:cursor-not-allowed text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-2 shadow-md shadow-rose-600/20 active:scale-95"
                >
                  {isDeletingOrder ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      <span>Siliniyor...</span>
                    </>
                  ) : canDeleteOrder ? (
                    <>
                      <i className="fa-solid fa-trash-can"></i>
                      <span>Evet, Siparişi Sil</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-shield-halved"></i>
                      <span>Yönetici Onayıyla Sil</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SAĞ KENAR HIZLI ERİŞİM KULAKÇIĞI (MOUSE EN SAĞA GELİNCE ÇIKAR) */}
      {canEditSiteContent && !siteEditorDrawerOpen && (
        <div className="hidden lg:flex fixed right-0 top-1/2 -translate-y-1/2 z-30 h-56 w-3.5 hover:w-14 focus-within:w-14 items-center justify-end group">
          <span
            className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-1.5 h-12 rounded-l-full bg-stone-400/55 group-hover:opacity-0 group-focus-within:opacity-0 transition-opacity duration-150"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setSiteEditorDrawerOpen(true)}
            title="Sayfa Düzenleri & Vitrin Stüdyosunu Sağda Aç"
            className="flex flex-col items-center gap-2 py-3.5 px-2.5 rounded-l-2xl bg-gradient-to-b from-stone-900 to-stone-800 hover:from-brand-600 hover:to-amber-600 text-white shadow-xl border border-r-0 border-white/15 cursor-pointer transition-all duration-200 ease-out translate-x-full opacity-0 pointer-events-none group-hover:translate-x-0 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
          >
            <span className="w-7 h-7 rounded-xl bg-amber-500/20 group-hover:bg-white/20 text-amber-400 group-hover:text-white flex items-center justify-center transition-colors">
              <i className="fa-solid fa-paintbrush text-xs"></i>
            </span>
            <span
              className="text-[10px] font-extrabold uppercase tracking-widest text-stone-200 group-hover:text-white"
              style={{ writingMode: 'vertical-rl' }}
            >
              Sayfa Düzenle
            </span>
          </button>
        </div>
      )}

      {/* SAĞDAN AÇILIR SAYFA DÜZENLERİ & VİTRİN STÜDYOSU ÇEKMECESİ (DRAWER) */}
      {canEditSiteContent && siteEditorDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Yarı Saydam Arka Plan */}
          <div
            onClick={() => setSiteEditorDrawerOpen(false)}
            className="fixed inset-0 bg-stone-950/50 backdrop-blur-xs animate-in fade-in duration-200"
            aria-hidden="true"
          />

          {/* Sağ Panel Çekmecesi */}
          <aside
            style={{ backgroundColor: '#ffffff' }}
            className={`relative z-10 h-full w-full ${
              siteEditorWide ? 'max-w-5xl' : 'max-w-3xl'
            } bg-white border-l border-stone-200 shadow-[-24px_0_64px_rgba(15,23,42,0.28)] flex flex-col transition-all duration-300 animate-in slide-in-from-right`}
          >
            {/* Sağ Çekmece Üst Başlık ve Hızlı Bölüm Sekmeleri */}
            <div className="bg-white border-b border-stone-200 px-4 sm:px-6 py-3.5 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-brand-600 to-amber-500 text-white flex items-center justify-center shadow-md shrink-0">
                    <i className="fa-solid fa-paintbrush text-sm"></i>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-stone-900 truncate">
                      Sayfa Düzenleri &amp; Vitrin Stüdyosu
                    </h3>
                    <p className="text-[11px] text-stone-500 truncate">
                      Müşteri ana sayfası manşet, kampanya, menü ve iletişim alanlarını sağ panelden yönetin
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSiteEditorWide((prev) => !prev)}
                    className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs transition-colors cursor-pointer"
                    title={siteEditorWide ? 'Paneli Daralt' : 'Paneli Genişlet'}
                  >
                    <i
                      className={`fa-solid ${
                        siteEditorWide ? 'fa-compress' : 'fa-expand'
                      } text-xs`}
                    ></i>
                    <span>{siteEditorWide ? 'Daralt' : 'Genişlet'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSiteEditorDrawerOpen(false)}
                    className="w-9 h-9 rounded-xl bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                    aria-label="Sayfa Düzenleme Panelini Kapat"
                    title="Kapat"
                  >
                    <i className="fa-solid fa-xmark text-base"></i>
                  </button>
                </div>
              </div>

              {/* Hızlı Bölüm Geçiş Hapları */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { id: 'hero', label: 'Manşet & Hero', icon: 'fa-solid fa-panorama' },
                  { id: 'campaigns', label: 'Kampanyalar', icon: 'fa-solid fa-fire' },
                  { id: 'newMenus', label: 'Yeni Menüler', icon: 'fa-solid fa-burger' },
                  { id: 'features', label: 'Neden Biz?', icon: 'fa-solid fa-shield-heart' },
                  { id: 'reviews', label: 'Müşteri Yorumları', icon: 'fa-regular fa-star' },
                  { id: 'contact', label: 'İletişim & Şube', icon: 'fa-solid fa-phone' },
                ].map((sec) => {
                  const activeSec = selectedSiteContentSubTab === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSelectedSiteContentSubTab(sec.id)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                        activeSec
                          ? 'bg-gradient-to-r from-brand-600 to-amber-500 text-white shadow-xs'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <i className={`${sec.icon} text-[11px]`}></i>
                      <span>{sec.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sağ Çekmece İçerik Alanı */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-stone-50/80">
              <SiteContentEditorTab
                initialSubTab={selectedSiteContentSubTab}
                onSubTabChange={setSelectedSiteContentSubTab}
              />
            </div>
          </aside>
        </div>
      )}

      {/* GLOBAL TOAST POPUP (Geri Bildirim & Durum Bildirimleri) */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold border ${
              toast.type === 'error'
                ? 'bg-rose-900 text-white border-rose-700 shadow-rose-950/20'
                : toast.type === 'info'
                ? 'bg-stone-900 text-white border-stone-700 shadow-stone-950/20'
                : 'bg-emerald-800 text-white border-emerald-600 shadow-emerald-950/20'
            }`}
          >
            <i
              className={`text-sm ${
                toast.type === 'error'
                  ? 'fa-solid fa-circle-exclamation text-rose-300'
                  : toast.type === 'info'
                  ? 'fa-solid fa-circle-info text-sky-300'
                  : 'fa-solid fa-circle-check text-emerald-300'
              }`}
            ></i>
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 text-stone-400 hover:text-white cursor-pointer"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      )}

      <MessageModal />
    </div>
  );
}
