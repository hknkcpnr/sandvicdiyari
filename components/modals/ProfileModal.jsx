'use client';

import { useState, useEffect, useMemo } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  closeProfileModal,
  setActivePage,
  showMessageModal,
  toggleCart
} from '@/store/slices/uiSlice';
import { logout, updateUserProfile } from '@/store/slices/authSlice';
import { addToCart } from '@/store/slices/cartSlice';
import {
  DEFAULT_NEIGHBORHOOD_NAME,
  findNeighborhoodByName
} from '@/lib/openingHours';
import useDeliveryRegions from '@/lib/useDeliveryRegions';
import { formatTurkishPhoneInput, isValidTurkishPhone } from '@/lib/phoneUtils';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';
import PasswordStrengthMeter, { PasswordMatchIndicator } from '@/components/PasswordStrengthMeter';
import DeliveryQuotePreview from '@/components/DeliveryQuotePreview';

/**
 * Veritabanındaki "[Mahalle] Açık Adres (Kat: X, Kapı/Daire: Y)" metnini
 * düzenlenebilir alt alanlara ayrıştırır.
 */
function parseStoredCustomerAddress(rawAddress = '', customRegions = []) {
  const defaultNh = DEFAULT_NEIGHBORHOOD_NAME;
  let text = String(rawAddress || '').trim();
  let neighborhood = defaultNh;

  const bracketMatch = text.match(/^\s*\[([^\]]+)\]\s*(.*)$/);
  if (bracketMatch) {
    const candidate = bracketMatch[1].trim();
    const matched = findNeighborhoodByName(candidate, customRegions);
    if (matched) {
      neighborhood = matched.name;
    } else if (candidate) {
      neighborhood = candidate;
    }
    text = bracketMatch[2].trim();
  }

  let block = '';
  let floor = '';
  let doorNo = '';
  const floorDoorMatch = text.match(
    /\s*\((?:Blok:\s*([^,)]+?)\s*,\s*)?Kat:\s*([^,)]+?)\s*,\s*(?:Kapı\/Daire|Kapı|Daire):\s*([^)]+?)\)\s*$/i
  );
  if (floorDoorMatch) {
    const rawBlock = (floorDoorMatch[1] || '').trim();
    const rawFloor = (floorDoorMatch[2] || '').trim();
    const rawDoor = (floorDoorMatch[3] || '').trim();
    block = rawBlock === '-' ? '' : rawBlock;
    floor = rawFloor === '-' ? '' : rawFloor;
    doorNo = rawDoor === '-' ? '' : rawDoor;
    text = text.slice(0, floorDoorMatch.index).trim();
  }

  return {
    neighborhood,
    openAddress: text,
    block,
    floor,
    doorNo
  };
}

function buildComposedAddress({ neighborhood, openAddress, block, floor, doorNo }) {
  const cleanNh = neighborhood || DEFAULT_NEIGHBORHOOD_NAME;
  const cleanOpen = String(openAddress || '').trim();
  const cleanBlock = String(block || '').trim();
  const cleanFloor = String(floor || '').trim();
  const cleanDoor = String(doorNo || '').trim();
  const base = cleanOpen ? `[${cleanNh}] ${cleanOpen}` : `[${cleanNh}]`;
  if (!cleanBlock && !cleanFloor && !cleanDoor) return base;
  const blockPart = cleanBlock ? `Blok: ${cleanBlock}, ` : '';
  return `${base} (${blockPart}Kat: ${cleanFloor || '-'}, Kapı/Daire: ${cleanDoor || '-'})`;
}

export default function ProfileModal() {
  const dispatch = useDispatch();
  const { isProfileModalOpen } = useSelector((state) => state.ui);
  const { currentUser } = useSelector((state) => state.auth);
  const { items: products } = useSelector((state) => state.product);

  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'orders' | 'notifications' | 'password'
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [liveOrders, setLiveOrders] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Kişisel Bilgiler & Adres Düzenleme Durumları
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const { regions: activeRegions, deliverySettings: liveDeliverySettings } = useDeliveryRegions({
    enabled: Boolean(isProfileModalOpen),
    includeFallback: true
  });
  const [profNeighborhood, setProfNeighborhood] = useState(DEFAULT_NEIGHBORHOOD_NAME);
  const [profOpenAddress, setProfOpenAddress] = useState('');
  const [profBlock, setProfBlock] = useState('');
  const [profFloor, setProfFloor] = useState('');
  const [profDoorNo, setProfDoorNo] = useState('');
  const [profileCoords, setProfileCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  // Şifre Değiştirme Formu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passLoading, setPassLoading] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');

  // Modal açıldığında kullanıcı bilgilerini forma doldur
  useEffect(() => {
    if (!isProfileModalOpen || !currentUser) return;

    setProfName(currentUser.name || '');
    setProfPhone(formatTurkishPhoneInput(currentUser.phone || ''));
    const parsed = parseStoredCustomerAddress(
      currentUser.address || '',
      liveDeliverySettings?.customRegions || []
    );
    setProfNeighborhood(parsed.neighborhood);
    setProfOpenAddress(parsed.openAddress);
    setProfBlock(parsed.block || '');
    setProfFloor(parsed.floor);
    setProfDoorNo(parsed.doorNo);
    setProfileCoords(null);
    setGpsError('');
    setProfileError('');
    setProfileSuccess('');
  }, [isProfileModalOpen, currentUser?.id, currentUser?.email]);

  // Canlı bildirim & sipariş verilerini çek
  useEffect(() => {
    if (!isProfileModalOpen || !currentUser) return;

    const getAuthHeaders = () => {
      try {
        const token = localStorage.getItem('sd_auth_token');
        return token ? { Authorization: `Bearer ${token}` } : {};
      } catch {
        return {};
      }
    };

    const loadUserNotifs = async () => {
      setLoadingNotifs(true);
      try {
        const res = await fetch('/api/notifications', {
          cache: 'no-store',
          headers: getAuthHeaders()
        });
        const json = await res.json();
        if (json?.success && Array.isArray(json?.data?.notifications)) {
          setNotifications(json.data.notifications);
        }
      } catch {
      } finally {
        setLoadingNotifs(false);
      }
    };

    const loadUserOrders = async (isInitial = false) => {
      if (!currentUser.email) return;
      if (isInitial) setLoadingOrders(true);
      try {
        const res = await fetch(
          `/api/orders?userEmail=${encodeURIComponent(currentUser.email)}`,
          {
            cache: 'no-store',
            headers: getAuthHeaders()
          }
        );
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          setLiveOrders(json.data);
        }
      } catch {
      } finally {
        if (isInitial) setLoadingOrders(false);
      }
    };

    loadUserNotifs();
    loadUserOrders(true);

    const timer = setInterval(() => {
      loadUserNotifs();
      loadUserOrders(false);
    }, 5000);

    return () => clearInterval(timer);
  }, [isProfileModalOpen, currentUser]);

  // Modal kapanınca geçici form hatalarını sıfırla
  useEffect(() => {
    if (!isProfileModalOpen) {
      setActiveTab('profile');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      setPassError('');
      setPassSuccess('');
      setProfileError('');
      setProfileSuccess('');
      setGpsError('');
    }
  }, [isProfileModalOpen]);

  const ordersToDisplay = useMemo(() => {
    if (Array.isArray(liveOrders)) return liveOrders;
    if (Array.isArray(currentUser?.orders)) return currentUser.orders;
    return [];
  }, [liveOrders, currentUser?.orders]);

  const totalSpent = useMemo(() => {
    return ordersToDisplay
      .filter((o) => o?.status !== 'İptal Edildi')
      .reduce((sum, o) => sum + (Number(o?.total) || 0), 0);
  }, [ordersToDisplay]);

  const composedAddress = useMemo(
    () =>
      buildComposedAddress({
        neighborhood: profNeighborhood,
        openAddress: profOpenAddress,
        block: profBlock,
        floor: profFloor,
        doorNo: profDoorNo
      }),
    [profNeighborhood, profOpenAddress, profBlock, profFloor, profDoorNo]
  );

  if (!isProfileModalOpen || !currentUser) return null;

  const isGuestAccount =
    Boolean(currentUser.isGuest) ||
    String(currentUser.id || '').startsWith('guest') ||
    String(currentUser.email || '').toLowerCase().startsWith('misafir_');

  const handleUseLocation = () => {
    setGpsError('');
    setProfileSuccess('');
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setGpsError('Telefon konumu yalnızca güvenli (HTTPS) bağlantı üzerinden alınabilir.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Tarayıcınız konum paylaşımını desteklemiyor.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setProfileCoords({ lat, lng });

        try {
          const res = await fetch('/api/delivery/quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'reverse-geocode',
              lat,
              lng,
              orderAmount: 0
            })
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json?.success && json?.data) {
            const { formattedAddress, matchedNeighborhood } = json.data;
            if (matchedNeighborhood) {
              const matchedNh = findNeighborhoodByName(matchedNeighborhood);
              if (matchedNh) {
                setProfNeighborhood(matchedNh.name);
              }
            }
            if (formattedAddress) {
              setProfOpenAddress(formattedAddress);
            }
          }
        } catch {
          // GPS koordinatı alındı, adres metni elle düzenlenebilir
        } finally {
          setGpsLoading(false);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err?.code === 1) {
          setGpsError('Konum izni reddedildi. Adresinizi elle yazabilirsiniz.');
        } else if (err?.code === 2) {
          setGpsError('Konum alınamadı. Cihazınızın konum servisinin açık olduğundan emin olun.');
        } else {
          setGpsError('Konum alma süresi doldu. Lütfen açık adresinizi yazarak devam edin.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (isGuestAccount || profileSaving) return;

    setProfileError('');
    setProfileSuccess('');

    const cleanName = String(profName || '').trim();
    if (cleanName.length < 2) {
      setProfileError('Lütfen en az 2 karakterli Ad Soyad giriniz.');
      return;
    }

    if (!isValidTurkishPhone(profPhone)) {
      setProfileError('Lütfen geçerli bir cep telefonu numarası giriniz (Örn: 0532 123 45 67).');
      return;
    }

    if (String(profOpenAddress || '').trim().length < 5) {
      setProfileError('Lütfen mahalle/cadde/sokak içeren açık teslimat adresinizi giriniz.');
      return;
    }

    setProfileSaving(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      try {
        const token = localStorage.getItem('sd_auth_token');
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {}

      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          name: cleanName,
          phone: profPhone,
          address: composedAddress
        })
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success || !json?.data?.user) {
        setProfileError(json?.error || 'Bilgileriniz güncellenemedi. Lütfen tekrar deneyin.');
        return;
      }

      if (json.data.token && typeof window !== 'undefined') {
        try {
          localStorage.setItem('sd_auth_token', json.data.token);
        } catch {}
      }

      dispatch(updateUserProfile(json.data.user));
      setProfileSuccess('Kişisel bilgileriniz ve teslimat adresiniz başarıyla güncellendi!');
    } catch {
      setProfileError('Sunucu bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (!currentPassword) {
      setPassError('Lütfen mevcut şifrenizi giriniz.');
      return;
    }

    const strengthCheck = validatePasswordStrength(newPassword, {
      email: currentUser.email,
      name: currentUser.name
    });
    if (!strengthCheck.valid) {
      setPassError(strengthCheck.error);
      return;
    }

    const matchCheck = validatePasswordMatch(newPassword, confirmPassword);
    if (!matchCheck.valid) {
      setPassError(matchCheck.error);
      return;
    }

    if (currentPassword === newPassword) {
      setPassError('Yeni şifreniz mevcut şifrenizle aynı olamaz.');
      return;
    }

    setPassLoading(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      try {
        const token = localStorage.getItem('sd_auth_token');
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {}

      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword
        })
      });
      const json = await res.json();
      if (!json.success) {
        setPassError(json.error || 'Şifre değiştirilemedi.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      setPassSuccess('Şifreniz başarıyla değiştirildi!');
      dispatch(
        showMessageModal({
          title: 'Şifreniz Güncellendi! 🔐',
          text: 'Yeni şifreniz güvenle kaydedildi.',
          type: 'success'
        })
      );
    } catch {
      setPassError('Sunucu bağlantı hatası oluştu. Lütfen tekrar deneyiniz.');
    } finally {
      setPassLoading(false);
    }
  };

  const initials = (currentUser?.name || currentUser?.username || currentUser?.email || 'Ü')
    .toString()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase() || 'Ü';

  const handleLogout = () => {
    fetch('/api/auth/login', { method: 'DELETE' }).catch(() => {});
    dispatch(logout());
    dispatch(closeProfileModal());
    dispatch(
      showMessageModal({
        title: 'Oturum Kapatıldı',
        text: 'Başarıyla çıkış yapıldı.',
        type: 'success',
      })
    );
  };

  const handleClearPersonalNotifications = async () => {
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'clear_personal',
          email: currentUser.email,
          id: currentUser.id
        })
      });
      setNotifications((prev) => prev.filter((n) => n.scope !== 'personal'));
    } catch {}
  };

  const handleReorder = async (order) => {
    try {
      const res = await fetch(`/api/orders/${order.id}`);
      const json = await res.json();
      if (json.success && json.data && Array.isArray(json.data.items) && json.data.items.length > 0) {
        const catalog = Array.isArray(products) ? products : [];
        for (const item of json.data.items) {
          const liveProduct = catalog.find(
            (p) =>
              (typeof item.id !== 'undefined' && String(p.id) === String(item.id)) ||
              String(p.name || '').toLowerCase() === String(item.name || '').toLowerCase()
          );
          const itemQty = Math.max(1, Math.min(99, Number(item.quantity) || 1));
          const resolvedPrice = liveProduct
            ? Number(liveProduct.price) || 0
            : Number(item.price) || 0;
          dispatch(
            addToCart({
              product: liveProduct || {
                id: item.id || Date.now(),
                name: item.name,
                price: resolvedPrice,
                image: item.image || '/images/hero_banner.jpg',
                category: item.category || 'sandwich',
              },
              quantity: itemQty,
              sauces: {},
              extras: [],
              note: '',
              drink: null,
            })
          );
        }
      } else {
        const fallbackProd =
          products && products.length > 0
            ? products[0]
            : { id: 1, name: 'Maxi Karışık Menü', price: 450, image: '/images/hero_banner.jpg' };
        dispatch(
          addToCart({
            product: fallbackProd,
            sauces: {},
            extras: [],
            note: `Tekrar Sipariş: #${order.id}`,
            drink: null,
          })
        );
      }

      dispatch(closeProfileModal());
      dispatch(toggleCart());
      dispatch(
        showMessageModal({
          title: 'Sepete Eklendi! 🛍️',
          text: `#${order.orderNumber || order.id} nolu siparişinizdeki lezzetler sepetinize aktarıldı.`,
          type: 'success',
        })
      );
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div
      id="profile-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) dispatch(closeProfileModal());
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-stone-950/65 backdrop-blur-sm"
    >
      <div className="bg-[#FAF9F7] rounded-3xl max-w-4xl w-full shadow-2xl relative flex flex-col overflow-hidden border border-stone-200/80 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[94dvh]">
        {/* ================================================================= */}
        {/* ÜST HESAP BAŞLIĞI                                                 */}
        {/* ================================================================= */}
        <div className="bg-white px-4 sm:px-6 py-4 border-b border-stone-200/80 flex justify-between items-center gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center text-lg sm:text-xl font-black shadow-md shadow-amber-500/20 shrink-0"
              id="profile-initials"
            >
              {initials}
            </div>

            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-black text-base sm:text-lg text-stone-900 truncate" id="profile-name-display">
                  {currentUser.name}
                </h3>
                {isGuestAccount ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">
                    <i className="fa-solid fa-user-clock text-[9px]" />
                    Misafir Hesabı
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <i className="fa-solid fa-circle-check text-[9px]" />
                    Onaylı Üye
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500">
                <span className="truncate flex items-center gap-1.5" id="profile-email-display">
                  <i className="fa-regular fa-envelope text-stone-400 text-[11px]" />
                  {currentUser.email}
                </span>
                {currentUser.phone && (
                  <span className="flex items-center gap-1.5 font-medium text-stone-600">
                    <i className="fa-solid fa-mobile-screen text-stone-400 text-[11px]" />
                    <span id="profile-phone-display">{formatTurkishPhoneInput(currentUser.phone)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dispatch(closeProfileModal())}
            className="w-9 h-9 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Kapat"
          >
            <i className="fa-solid fa-xmark text-base"></i>
          </button>
        </div>

        {/* ================================================================= */}
        {/* SEKME GEÇİŞ ÇUBUĞU                                                */}
        {/* ================================================================= */}
        <div className="px-4 sm:px-6 pt-3 pb-2 bg-white border-b border-stone-100 shrink-0">
          <div className="flex items-center gap-1.5 bg-stone-100/90 p-1 rounded-2xl overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <i className="fa-solid fa-user-pen text-amber-500"></i>
              <span>Hesap &amp; Adres</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === 'orders'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <i className="fa-solid fa-clock-rotate-left text-orange-500"></i>
              <span>Siparişlerim</span>
              {ordersToDisplay.length > 0 && (
                <span className="bg-amber-100 text-amber-800 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {ordersToDisplay.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === 'notifications'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <i className="fa-solid fa-bell text-brand-600"></i>
              <span>Bildirimler</span>
              {notifications.length > 0 && (
                <span className="bg-brand-100 text-brand-800 text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {notifications.length}
                </span>
              )}
            </button>

            {!isGuestAccount && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('password');
                  setPassError('');
                  setPassSuccess('');
                }}
                className={`flex-1 min-w-[110px] py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'password'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <i className="fa-solid fa-shield-halved text-emerald-600"></i>
                <span>Güvenlik</span>
              </button>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* ORTA KAYDIRILABİLİR İÇERİK                                        */}
        {/* ================================================================= */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
          {activeTab === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {isGuestAccount && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                  <i className="fa-solid fa-circle-info text-amber-600 mt-0.5 shrink-0" />
                  <span>
                    Misafir oturumu kullanıyorsunuz. Kalıcı profil ve adres kaydı oluşturmak için ücretsiz üye olabilirsiniz.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* SOL: KİŞİSEL BİLGİLER & ÖZET */}
                <div className="lg:col-span-5 flex flex-col justify-between gap-4">
                  <div className="bg-white rounded-2xl border border-stone-200/80 p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-3.5">
                    <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                      <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-xs">
                        <i className="fa-solid fa-id-card" />
                      </span>
                      <h4 className="text-xs sm:text-sm font-black text-stone-900">
                        Kişisel Bilgilerim
                      </h4>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Ad Soyad *
                      </label>
                      <input
                        type="text"
                        required
                        disabled={isGuestAccount}
                        value={profName}
                        onChange={(e) => {
                          setProfName(e.target.value);
                          setProfileError('');
                          setProfileSuccess('');
                        }}
                        placeholder="Adınız Soyadınız"
                        className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Cep Telefonu *
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={14}
                        required
                        disabled={isGuestAccount}
                        value={profPhone}
                        onChange={(e) => {
                          setProfPhone(formatTurkishPhoneInput(e.target.value));
                          setProfileError('');
                          setProfileSuccess('');
                        }}
                        placeholder="05XX XXX XX XX"
                        className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-mono font-bold text-stone-900 focus:outline-none transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1 flex items-center justify-between">
                        <span>E-Posta Adresi</span>
                        <span className="text-[10px] font-semibold text-stone-400">
                          Giriş Kimliği
                        </span>
                      </label>
                      <div className="relative">
                        <input
                          type="email"
                          readOnly
                          disabled
                          value={currentUser.email || ''}
                          className="w-full bg-stone-100/80 border border-stone-200/80 rounded-xl pl-3.5 pr-9 py-2.5 text-xs font-medium text-stone-500 cursor-not-allowed"
                        />
                        <i className="fa-solid fa-lock text-stone-400 text-[11px] absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>

                  {/* Mini Hesap Özeti Kartı */}
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className="bg-white hover:border-amber-300 rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-amber-50 text-stone-600 group-hover:text-amber-600 flex items-center justify-center text-sm transition-colors">
                        <i className="fa-solid fa-bag-shopping" />
                      </span>
                      <div>
                        <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                          Sipariş Özeti
                        </span>
                        <span className="text-xs font-black text-stone-900">
                          {ordersToDisplay.length} Sipariş &bull; ₺{totalSpent.toFixed(2)}
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
                      <span>Gör</span>
                      <i className="fa-solid fa-chevron-right text-[9px]" />
                    </span>
                  </button>
                </div>

                {/* SAĞ: TESLİMAT ADRESİM */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between gap-3">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs">
                          <i className="fa-solid fa-location-dot" />
                        </span>
                        <h4 className="text-xs sm:text-sm font-black text-stone-900">
                          Teslimat Adresim
                        </h4>
                      </div>

                      {!isGuestAccount && (
                        <button
                          type="button"
                          disabled={gpsLoading}
                          onClick={handleUseLocation}
                          className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <i className={`fa-solid ${gpsLoading ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`} />
                          <span>{gpsLoading ? 'Konum Alınıyor...' : 'Konumumu Al'}</span>
                        </button>
                      )}
                    </div>

                    {gpsError && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-700 text-[11px] px-3 py-2 rounded-xl flex items-center gap-2">
                        <i className="fa-solid fa-circle-exclamation shrink-0" />
                        <span>{gpsError}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Mahalle / Bölge *
                      </label>
                      <select
                        disabled={isGuestAccount}
                        value={profNeighborhood}
                        onChange={(e) => {
                          setProfNeighborhood(e.target.value);
                          setProfileCoords(null);
                          setProfileError('');
                          setProfileSuccess('');
                        }}
                        className="app-select w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-stone-800 focus:outline-none cursor-pointer"
                      >
                        {activeRegions.map((nh) => (
                          <option key={nh.name} value={nh.name}>
                            {nh.name}
                          </option>
                        ))}
                        {profNeighborhood && !activeRegions.some((r) => r.name === profNeighborhood) && (
                          <option value={profNeighborhood}>{profNeighborhood}</option>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Açık Adres (Cadde, Sokak, Bina / Site Adı) *
                      </label>
                      <textarea
                        rows={2}
                        required
                        disabled={isGuestAccount}
                        value={profOpenAddress}
                        onChange={(e) => {
                          setProfOpenAddress(e.target.value);
                          setProfileError('');
                          setProfileSuccess('');
                        }}
                        placeholder="Örn: 5049. Sokak, Güneş Apartmanı No: 12..."
                        className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium text-stone-900 focus:outline-none resize-none transition-colors"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Blok
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          disabled={isGuestAccount}
                          value={profBlock}
                          onChange={(e) => {
                            setProfBlock(e.target.value);
                            setProfileError('');
                            setProfileSuccess('');
                          }}
                          placeholder="Örn: A Blok"
                          className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Kat
                        </label>
                        <input
                          type="text"
                          maxLength={12}
                          disabled={isGuestAccount}
                          value={profFloor}
                          onChange={(e) => {
                            setProfFloor(e.target.value);
                            setProfileError('');
                            setProfileSuccess('');
                          }}
                          placeholder="Örn: 3"
                          className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Kapı / Daire
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          disabled={isGuestAccount}
                          value={profDoorNo}
                          onChange={(e) => {
                            setProfDoorNo(e.target.value);
                            setProfileError('');
                            setProfileSuccess('');
                          }}
                          placeholder="Örn: 19"
                          className="w-full bg-stone-50 focus:bg-white disabled:opacity-60 border border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <DeliveryQuotePreview
                      address={composedAddress}
                      neighborhood={profNeighborhood}
                      orderAmount={0}
                      lat={profileCoords?.lat ?? null}
                      lng={profileCoords?.lng ?? null}
                      compact
                      hideDistance
                      onSelectDetectedRegion={(nh) => setProfNeighborhood(nh)}
                    />
                  </div>
                </div>
              </div>

              {profileError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2 font-semibold">
                  <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              {profileSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2 font-bold">
                  <i className="fa-solid fa-circle-check text-emerald-600 shrink-0" />
                  <span>{profileSuccess}</span>
                </div>
              )}

              {!isGuestAccount && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-stone-300 text-white font-black text-xs sm:text-sm shadow-sm shadow-amber-500/20 inline-flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98"
                  >
                    <i className={`fa-solid ${profileSaving ? 'fa-spinner fa-spin' : 'fa-floppy-disk'}`} />
                    <span>{profileSaving ? 'Kaydediliyor...' : 'Bilgilerimi Kaydet'}</span>
                  </button>
                </div>
              )}
            </form>
          ) : activeTab === 'orders' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-stone-900 text-xs uppercase tracking-wider">
                  Geçmiş Siparişlerim
                </h4>
                {ordersToDisplay.length > 0 && (
                  <span className="text-[11px] font-bold text-stone-500">
                    Toplam {ordersToDisplay.length} sipariş
                  </span>
                )}
              </div>

              <div id="profile-orders-list" className="space-y-3">
                {loadingOrders && liveOrders === null ? (
                  <div className="bg-white border border-stone-200 rounded-2xl py-10 text-center text-stone-400 text-xs">
                    <i className="fa-solid fa-spinner fa-spin mr-1.5"></i> Siparişleriniz yükleniyor...
                  </div>
                ) : ordersToDisplay.length === 0 ? (
                  <div className="bg-white border border-stone-200/80 rounded-2xl p-8 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center text-xl mx-auto">
                      <i className="fa-solid fa-bag-shopping" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-stone-900">Henüz siparişiniz bulunmuyor</p>
                      <p className="text-xs text-stone-500 max-w-sm mx-auto">
                        Sıcak ve çıtır sandviç menülerimizi inceleyerek hemen ilk siparişinizi oluşturabilirsiniz.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        dispatch(closeProfileModal());
                        dispatch(setActivePage('menu'));
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-sm cursor-pointer transition-colors"
                    >
                      <span>Menüyü Keşfet</span>
                      <i className="fa-solid fa-arrow-right text-[11px]" />
                    </button>
                  </div>
                ) : (
                  ordersToDisplay.map((order, idx) => {
                    const itemsSummary = Array.isArray(order.items)
                      ? order.items.map((i) => `${i.quantity || 1}x ${i.name}`).join(', ')
                      : typeof order.items === 'string'
                      ? order.items
                      : '';
                    const isCompleted =
                      order.status === 'Teslim Edildi' || order.status === 'İptal Edildi';
                    return (
                      <div
                        key={order.id || idx}
                        className="bg-white border border-stone-200/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] text-xs"
                      >
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 w-full">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded-md text-[11px]">
                                #{order.orderNumber || order.id}
                              </span>
                              <span
                                className={`font-bold px-2.5 py-0.5 rounded-full text-[10px] ${
                                  order.status === 'İptal Edildi'
                                    ? 'bg-rose-100 text-rose-700'
                                    : order.status === 'Teslim Edildi'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {order.status || 'Yeni'}
                              </span>
                              {order.courierEta && !isCompleted && (
                                <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold px-2 py-0.5 rounded-full text-[10px]">
                                  <i className="fa-solid fa-stopwatch text-emerald-600"></i>
                                  Tahmini Varış: {order.courierEta}
                                </span>
                              )}
                            </div>
                            {itemsSummary && (
                              <span className="text-stone-700 font-medium block line-clamp-2">
                                {itemsSummary}
                              </span>
                            )}
                            <span className="text-stone-400 text-[11px] block">
                              {order.date || ''}
                            </span>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100">
                            <span className="font-black text-stone-900 text-sm block">
                              ₺{order.total ? Number(order.total).toFixed(2) : '0.00'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleReorder(order)}
                              className="bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 hover:border-amber-500 text-[11px] font-extrabold px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                            >
                              <i className="fa-solid fa-rotate-right text-[10px]"></i>
                              <span>Tekrar Sipariş Ver</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : activeTab === 'password' && !isGuestAccount ? (
            <form onSubmit={handleChangePassword} className="bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 space-y-4 max-w-lg mx-auto shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
                <i className="fa-solid fa-shield-halved text-amber-600 mt-0.5 shrink-0"></i>
                <div>
                  <p className="font-bold">Hesap Güvenliği — Şifre Değiştir</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Güçlü şifreniz en az 8 karakter olmalı; büyük harf, küçük harf, rakam ve noktalama/özel karakter (. , ! ? @ # * vb.) içermelidir.
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-stone-700">Mevcut Şifreniz *</label>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="text-[11px] font-semibold text-stone-500 hover:text-stone-800 cursor-pointer flex items-center gap-1"
                  >
                    <i className={`fa-solid ${showPasswords ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    <span>{showPasswords ? 'Gizle' : 'Göster'}</span>
                  </button>
                </div>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Mevcut şifrenizi giriniz"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-500 text-stone-900"
                />
              </div>

              <div className="relative">
                <label className="block text-xs font-bold text-stone-700 mb-1">Yeni Şifreniz *</label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Örn: Lezzet.2026!"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-500 text-stone-900"
                />
                <PasswordStrengthMeter
                  password={newPassword}
                  context={{ email: currentUser.email, name: currentUser.name }}
                />
              </div>

              <div className="relative">
                <label className="block text-xs font-bold text-stone-700 mb-1">Yeni Şifreniz (Tekrar) *</label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Yeni şifrenizi tekrar giriniz"
                  className={`w-full bg-stone-50 border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none text-stone-900 ${
                    confirmPassword && newPassword !== confirmPassword
                      ? 'border-rose-400 focus:border-rose-500'
                      : confirmPassword && newPassword === confirmPassword
                        ? 'border-emerald-400 focus:border-emerald-500'
                        : 'border-stone-200 focus:border-amber-500'
                  }`}
                />
                <PasswordMatchIndicator password={newPassword} confirmPassword={confirmPassword} />
              </div>

              {passError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                  <i className="fa-solid fa-circle-exclamation text-rose-500 shrink-0"></i>
                  <span>{passError}</span>
                </div>
              )}

              {passSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2 font-semibold">
                  <i className="fa-solid fa-circle-check text-emerald-600 shrink-0"></i>
                  <span>{passSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={passLoading}
                className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-black py-3 rounded-xl text-sm transition-all shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <i className={`fa-solid ${passLoading ? 'fa-spinner fa-spin' : 'fa-lock'}`}></i>
                <span>{passLoading ? 'Güncelleniyor...' : 'Şifremi Güncelle'}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-black text-stone-900 text-xs uppercase tracking-wider">
                  Size Gelen Bildirimler &amp; Duyurular
                </h4>
                {notifications.some((n) => n.scope === 'personal') && (
                  <button
                    type="button"
                    onClick={handleClearPersonalNotifications}
                    className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Özel Mesajları Temizle
                  </button>
                )}
              </div>

              {loadingNotifs ? (
                <p className="text-xs text-stone-400 py-6 text-center">Bildirimler yükleniyor...</p>
              ) : notifications.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-2">
                  <i className="fa-regular fa-bell-slash text-2xl text-stone-300"></i>
                  <p className="text-xs font-semibold text-stone-600">Henüz bildiriminiz bulunmuyor.</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1 dropdown-scroll">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="bg-white border border-stone-200/90 rounded-2xl p-4 space-y-1 text-xs shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-stone-900">{n.title}</span>
                        <span className="text-[10px] text-stone-400 shrink-0">
                          {n.createdAt
                            ? new Date(n.createdAt).toLocaleString('tr-TR', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                            : ''}
                        </span>
                      </div>
                      <p className="text-stone-600 leading-relaxed">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* DENGELİ ALT ÇUBUK                                                 */}
        {/* ================================================================= */}
        <div className="bg-white px-4 sm:px-6 py-3 border-t border-stone-200/80 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/70 font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition-colors flex items-center gap-2 cursor-pointer"
          >
            <i className="fa-solid fa-right-from-bracket"></i>
            <span>Oturumu Kapat</span>
          </button>

          <button
            type="button"
            onClick={() => dispatch(closeProfileModal())}
            className="bg-stone-900 hover:bg-black text-white font-bold px-6 py-2.5 rounded-xl text-xs sm:text-sm transition-colors cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
