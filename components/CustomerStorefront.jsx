'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useSelector, useDispatch } from 'react-redux';
import { setProducts, setCategory } from '@/store/slices/productSlice';
import { login, logout } from '@/store/slices/authSlice';
import {
  setActivePage,
  openAuthModal,
  closeAuthModal,
  showMessageModal,
  closeProfileModal,
  closeCheckoutModal,
  setFavorites,
  setOnlyFavoritesFilter
} from '@/store/slices/uiSlice';
import TopBar from '@/components/TopBar';
import Navbar from '@/components/Navbar';
import {
  getBrowserCache,
  isBrowserCacheStale,
  fetchWithBrowserCache,
  CACHE_TTL_LONG
} from '@/lib/browserDataCache';
import CustomerAnnouncementBanner from '@/components/CustomerAnnouncementBanner';
import Footer from '@/components/Footer';

// Primary Customer Pages (Instant)
import HomePage from '@/components/pages/HomePage';
import MenuPage from '@/components/pages/MenuPage';

// Secondary Customer Pages (Code-split / Lazy-loaded)
const KampanyalarPage = dynamic(() => import('@/components/pages/KampanyalarPage'), { ssr: false });
const HikayePage = dynamic(() => import('@/components/pages/HikayePage'), { ssr: false });
const IletisimPage = dynamic(() => import('@/components/pages/IletisimPage'), { ssr: false });

// Immediate Core Modals / Floating Bars
import CartDrawer from '@/components/modals/CartDrawer';
import MessageModal from '@/components/modals/MessageModal';
import FloatingCartBar from '@/components/FloatingCartBar';

// Heavy / On-demand Customer Modals (Lazy-loaded)
const OptionsModal = dynamic(() => import('@/components/modals/OptionsModal'), { ssr: false });
const AuthModal = dynamic(() => import('@/components/modals/AuthModal'), { ssr: false });
const ProfileModal = dynamic(() => import('@/components/modals/ProfileModal'), { ssr: false });
const CheckoutModal = dynamic(() => import('@/components/modals/CheckoutModal'), { ssr: false });
const TrackOrderModal = dynamic(() => import('@/components/modals/TrackOrderModal'), { ssr: false });
const LiveOrderTracker = dynamic(() => import('@/components/LiveOrderTracker'), { ssr: false });
const DraggableContactButton = dynamic(() => import('@/components/DraggableContactButton'), { ssr: false });

const VALID_CUSTOMER_PAGES = ['home', 'menu', 'kampanyalar', 'hikaye', 'iletisim'];
const VALID_MENU_CATEGORIES = ['all', 'menu', 'sandwich', 'snack', 'drink'];

// Sayfa ve modal durumu -> SEO uyumlu temiz adres
function buildStorefrontUrl(page, category, isAuthModalOpen = false, authModalTab = 'login') {
  if (isAuthModalOpen) {
    return authModalTab === 'register' ? '/kayit' : '/giris';
  }
  if (page === 'menu') {
    if (category === 'menu') return '/menuler';
    if (category && category !== 'all' && VALID_MENU_CATEGORIES.includes(category)) {
      return `/menu?kategori=${category}`;
    }
    return '/menu';
  }
  if (page === 'kampanyalar') return '/kampanyalar';
  if (page === 'hikaye') return '/hikayemiz';
  if (page === 'iletisim') return '/iletisim';
  return '/';
}

// Adres -> sayfa / modal durumu (geri / ileri tuşları için)
function parseStorefrontUrl(pathname, search) {
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch {
    params = new URLSearchParams();
  }
  if (path === '/giris') return { page: null, category: null, authTab: 'login' };
  if (path === '/kayit') return { page: null, category: null, authTab: 'register' };
  if (path === '/menuler') return { page: 'menu', category: 'menu', authTab: null };
  if (path === '/menu') {
    const qCat = (params.get('kategori') || '').toLowerCase();
    return {
      page: 'menu',
      category: VALID_MENU_CATEGORIES.includes(qCat) ? qCat : 'all',
      authTab: null
    };
  }
  if (path === '/kampanyalar') return { page: 'kampanyalar', category: null, authTab: null };
  if (path === '/hikayemiz') return { page: 'hikaye', category: null, authTab: null };
  if (path === '/iletisim') return { page: 'iletisim', category: null, authTab: null };
  const qPage = (params.get('sayfa') || '').toLowerCase();
  if (VALID_CUSTOMER_PAGES.includes(qPage)) return { page: qPage, category: null, authTab: null };
  return { page: 'home', category: null, authTab: null };
}

export default function CustomerStorefront({
  initialPage = null,
  initialCategory = null,
  initialAuthTab = null
}) {
  const dispatch = useDispatch();
  const {
    activePage,
    isOptionsModalOpen,
    isAuthModalOpen,
    authModalTab,
    isProfileModalOpen,
    isCheckoutModalOpen,
    isTrackOrderModalOpen
  } = useSelector((state) => state.ui);
  const activeCategory = useSelector((state) => state.product?.category || 'all');
  const { currentUser } = useSelector((state) => state.auth);
  const [routeSynced, setRouteSynced] = useState(false);
  const firstUrlSyncRef = useRef(true);

  // QR kod ve doğrudan bağlantılar (/menu, /menuler, /kayit, /giris, /?sayfa=menu, /?modal=register) için ilk açılış yönlendirmesi
  useEffect(() => {
    let targetPage = initialPage && VALID_CUSTOMER_PAGES.includes(initialPage) ? initialPage : null;
    let targetCategory = initialCategory && VALID_MENU_CATEGORIES.includes(initialCategory) ? initialCategory : null;
    let targetAuth = initialAuthTab || null;

    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const qPage = (params.get('sayfa') || params.get('page') || '').trim().toLowerCase();
        const qCat = (params.get('kategori') || params.get('category') || '').trim().toLowerCase();
        const qAuth = (params.get('modal') || params.get('auth') || params.get('uyelik') || '').trim().toLowerCase();

        if (!targetPage && VALID_CUSTOMER_PAGES.includes(qPage)) {
          targetPage = qPage;
        }
        if (!targetCategory && VALID_MENU_CATEGORIES.includes(qCat)) {
          targetCategory = qCat;
          if (!targetPage) targetPage = 'menu';
        }
        if (!targetAuth && qAuth) {
          if (qAuth === 'register' || qAuth === 'kayit' || qAuth === 'uyeol') targetAuth = 'register';
          else if (qAuth === 'login' || qAuth === 'giris') targetAuth = 'login';
          else if (qAuth === 'guest' || qAuth === 'misafir') targetAuth = 'guest';
        }
      } catch {}
    }

    if (targetCategory) {
      dispatch(setCategory(targetCategory));
    }
    if (targetPage) {
      dispatch(setActivePage(targetPage));
    }
    if (targetAuth) {
      dispatch(openAuthModal(targetAuth));
    }
    setRouteSynced(true);
  }, [initialPage, initialCategory, initialAuthTab, dispatch]);

  // Site içinde gezinirken adres çubuğunu aktif sayfa/modal ile eşleştir (/menu, /menuler, /kampanyalar, /hikayemiz, /iletisim, /giris, /kayit)
  useEffect(() => {
    if (!routeSynced || typeof window === 'undefined') return;
    const targetUrl = buildStorefrontUrl(activePage, activeCategory, isAuthModalOpen, authModalTab);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (currentUrl !== targetUrl) {
      try {
        const isSwitchingAuthTabs =
          (currentUrl === '/giris' || currentUrl === '/kayit') &&
          (targetUrl === '/giris' || targetUrl === '/kayit');
        if (firstUrlSyncRef.current || isSwitchingAuthTabs) {
          window.history.replaceState(window.history.state, '', targetUrl);
        } else {
          window.history.pushState(window.history.state, '', targetUrl);
        }
      } catch {}
    }
    firstUrlSyncRef.current = false;
  }, [routeSynced, activePage, activeCategory, isAuthModalOpen, authModalTab]);

  // Tarayıcının geri / ileri tuşlarıyla doğru sayfaya veya giriş/kayıt penceresine dön
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handlePopState = () => {
      const { page, category, authTab } = parseStorefrontUrl(
        window.location.pathname,
        window.location.search
      );
      if (authTab) {
        dispatch(openAuthModal(authTab));
        return;
      }
      dispatch(closeAuthModal());
      if (category) dispatch(setCategory(category));
      if (page) dispatch(setActivePage(page));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [dispatch]);

  const effectivePage = !routeSynced && initialPage && VALID_CUSTOMER_PAGES.includes(initialPage)
    ? initialPage
    : activePage;

  // Sadece giriş yapmış üyelerin kişisel favorilerini yükle; çıkışta/ziyaretçide sıfırla
  useEffect(() => {
    if (currentUser && currentUser.email) {
      const cleanEmail = String(currentUser.email).trim().toLowerCase();
      try {
        const saved = localStorage.getItem(`sd_favorites_${cleanEmail}`);
        dispatch(setFavorites(saved ? JSON.parse(saved) : []));
      } catch (e) {
        dispatch(setFavorites([]));
      }
    } else {
      dispatch(setFavorites([]));
      dispatch(setOnlyFavoritesFilter(false));
    }
  }, [currentUser, dispatch]);

  useEffect(() => {
    // ------------------------------------------------------------------------
    // OTURUM GÜVENLİK VE AKTİFLİK DOĞRULAMASI (/api/auth/me)
    // ------------------------------------------------------------------------
    // Admin panelinden üye silinmiş veya engellenmişse oturumu anında sonlandırır.
    const verifyCurrentSession = async (userCandidate) => {
      try {
        const u = userCandidate || (() => {
          try {
            const raw = localStorage.getItem('sd_current_user');
            return raw ? JSON.parse(raw) : null;
          } catch (e) {
            return null;
          }
        })();

        if (!u || (!u.email && !u.id)) return;

        const isGuestUser =
          Boolean(u.isGuest) ||
          String(u.id || '').startsWith('guest_') ||
          String(u.email || '').toLowerCase().startsWith('misafir_');

        let lastOrderId = u.lastOrderId || '';
        if (!lastOrderId) {
          try {
            const rawLast = localStorage.getItem('sd_last_order');
            if (rawLast) {
              const parsedLast = JSON.parse(rawLast);
              if (parsedLast?.id) lastOrderId = String(parsedLast.id);
            }
          } catch (e) {}
        }

        // E-posta onayı yapılmamış eski/yerel misafir kaydı varsa sessizce temizle
        if (isGuestUser && !u.emailVerified && !lastOrderId) {
          dispatch(logout());
          return;
        }

        const authHeaders = {};
        try {
          const token = localStorage.getItem('sd_auth_token');
          if (token) authHeaders.Authorization = `Bearer ${token}`;
        } catch (e) {}

        const res = await fetch('/api/auth/me', {
          cache: 'no-store',
          headers: authHeaders
        });
        const result = await res.json();

        // ÜYE SİLİNMİŞ / ENGELLENMİŞ / OTURUM SÜRESİ DOLMUŞ VEYA MİSAFİR SİPARİŞİ BİTMİŞSE OTURUMU KAPAT
        if (result && result.valid === false) {
          dispatch(logout());
          dispatch(closeProfileModal());
          dispatch(closeCheckoutModal());
          try {
            localStorage.removeItem('sd_current_user');
            localStorage.removeItem('sd_auth_token');
            localStorage.removeItem('sd_current_user_expires_at');
            if (
              result.reason === 'guest_order_delivered' ||
              result.reason === 'guest_order_cancelled' ||
              result.reason === 'guest_order_deleted'
            ) {
              localStorage.removeItem('sd_last_order');
            }
          } catch (e) {}

          const title =
            result.reason === 'guest_order_delivered'
              ? 'Siparişiniz Teslim Edildi 🎉'
              : result.reason === 'guest_order_cancelled' || result.reason === 'guest_order_deleted'
              ? 'Siparişiniz İptal Edilmiştir'
              : result.reason === 'blocked'
              ? 'Hesabınız Engellendi ⛔'
              : result.reason === 'unauthenticated'
              ? 'Oturum Süresi Doldu ℹ️'
              : 'Oturum Kapatıldı ℹ️';
          const text =
            result.reason === 'guest_order_delivered'
              ? 'Afiyet olsun! Siparişiniz teslim edildiği için misafir oturumunuz güvenlik amacıyla otomatik olarak sonlandırıldı.'
              : result.reason === 'guest_order_cancelled' || result.reason === 'guest_order_deleted'
              ? 'Siparişiniz iptal edildiği için misafir oturumunuz otomatik olarak sonlandırıldı.'
              : result.reason === 'blocked'
              ? `Hesabınız yönetici tarafından engellenmiştir. (${result.blockReason || 'Kısıtlama'})`
              : result.reason === 'unauthenticated'
              ? 'Güvenliğiniz için oturumunuz sona erdi. Devam etmek için lütfen tekrar giriş yapın.'
              : 'Hesabınız sistemden silindiği için oturumunuz otomatik olarak sonlandırıldı.';

          dispatch(
            showMessageModal({
              title,
              text,
              type: result.reason === 'guest_order_delivered' ? 'success' : result.reason === 'unauthenticated' ? 'info' : 'warning'
            })
          );
        }
      } catch (err) {
        // Çevrimdışı / geçici ağ hatası durumunda kullanıcıyı rahatsız etme
      }
    };

    try {
      const savedUser = localStorage.getItem('sd_current_user');
      const expiresAtRaw = localStorage.getItem('sd_current_user_expires_at');
      if (savedUser) {
        const expiresAt = Number(expiresAtRaw || 0);
        // 2 saatlik müşteri oturum süresi dolduysa (veya eski süresiz kayıtsa) oturumu kapat
        if (!expiresAt || Date.now() > expiresAt) {
          localStorage.removeItem('sd_current_user');
          localStorage.removeItem('sd_auth_token');
          localStorage.removeItem('sd_current_user_expires_at');
          dispatch(logout());
        } else {
          const parsedUser = JSON.parse(savedUser);
          if (parsedUser && parsedUser.email) {
            dispatch(login({ user: parsedUser, preserveExpiry: true }));
            // Sunucu ile hemen doğrula (silinmiş mi?)
            verifyCurrentSession(parsedUser);
          }
        }
      }
    } catch (e) {}

    // Müşteri sayfası açıkken 2 saat dolduğunda otomatik oturum sonlandırma
    const sessionExpiryTimer = setInterval(() => {
      try {
        const hasUser = localStorage.getItem('sd_current_user');
        if (!hasUser) return;
        const expiresAt = Number(localStorage.getItem('sd_current_user_expires_at') || 0);
        if (!expiresAt || Date.now() > expiresAt) {
          dispatch(logout());
          dispatch(
            showMessageModal({
              title: 'Oturum Süresi Doldu',
              text: 'Güvenliğiniz gereği 2 saatlik oturum süreniz sona erdi. Sipariş vermeye devam etmek için tekrar giriş yapabilirsiniz.',
              type: 'info',
            })
          );
        }
      } catch {}
    }, 30000);

    const loadProducts = (force = false) => {
      const cached = getBrowserCache('products_public');
      if (!force && cached?.data && Array.isArray(cached.data)) {
        dispatch(setProducts(cached.data));
        if (!isBrowserCacheStale('products_public', CACHE_TTL_LONG)) {
          return;
        }
      }

      fetchWithBrowserCache('products_public', '/api/products', {
        force: force === true,
        maxAgeMs: CACHE_TTL_LONG,
        persist: true,
        extract: (res) => res.data
      })
        .then((res) => {
          if (res.ok && Array.isArray(res.data)) {
            dispatch(setProducts(res.data));
          }
        })
        .catch((err) => console.error('Ürünler yüklenirken hata:', err));
    };

    loadProducts(false);

    // Günlük tekil cihaz ziyaretçi sayacı (Aynı cihaz aynı gün içinde yalnızca 1 kez sayılır)
    try {
      const todayKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Istanbul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());

      let deviceId = localStorage.getItem('sd_device_id');
      if (!deviceId) {
        deviceId = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('sd_device_id', deviceId);
      }

      const lastVisitDay = localStorage.getItem('sd_last_visit_day');
      if (lastVisitDay !== todayKey) {
        fetch('/api/visitors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId })
        })
          .then((r) => r.json())
          .then((j) => {
            if (j?.success) {
              try {
                localStorage.setItem('sd_last_visit_day', todayKey);
              } catch {}
            }
          })
          .catch(() => {});
      }
    } catch {}

    // Cross-tab real-time sync when admin changes inventory or revokes user session
    const handleStorageChange = (e) => {
      if (e.key === 'sandwich_inventory_updated') {
        loadProducts(true);
      }
      if (e.key === 'sandwich_session_event') {
        verifyCurrentSession();
      }
    };

    const handleWindowFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadProducts(false);
      verifyCurrentSession();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('visibilitychange', handleWindowFocus);

    // Akıllı ve kaynak tasarruflu senkronizasyon:
    // Sadece sekme aktif ve görünür durumdayken 45 saniyede bir kontrol (önbellek 2 dk tazeyse ağa gitmez)
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadProducts(false);
        verifyCurrentSession();
      }
    }, 45000);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('visibilitychange', handleWindowFocus);
      clearInterval(pollInterval);
      clearInterval(sessionExpiryTimer);
    };
  }, [dispatch]);

  return (
    <div className="flex flex-col min-h-screen">
      {/* Top Contact Bar */}
      <TopBar />

      {/* Main Navbar */}
      <Navbar />

      {/* Live Customer Announcement Banner (Managed via Admin Notification Settings) */}
      <CustomerAnnouncementBanner />

      {/* Active Customer Page View */}
      <main className="flex-grow">
        {effectivePage === 'home' && <HomePage />}
        {effectivePage === 'menu' && <MenuPage />}
        {effectivePage === 'kampanyalar' && <KampanyalarPage />}
        {effectivePage === 'hikaye' && <HikayePage />}
        {effectivePage === 'iletisim' && <IletisimPage />}
      </main>

      {/* Global Footer */}
      <Footer />

      {/* Interactive Global Modals (Yalnızca açıldıklarında yüklenir — ilk açılış hızını artırır) */}
      {isOptionsModalOpen && <OptionsModal />}
      <CartDrawer />
      {isAuthModalOpen && <AuthModal />}
      {isProfileModalOpen && <ProfileModal />}
      {isCheckoutModalOpen && <CheckoutModal />}
      {isTrackOrderModalOpen && <TrackOrderModal />}
      <MessageModal />
      <LiveOrderTracker />
      <FloatingCartBar />
      {!currentUser && <DraggableContactButton />}
    </div>
  );
}
