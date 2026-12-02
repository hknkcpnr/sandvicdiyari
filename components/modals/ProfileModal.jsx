'use client';

import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { closeProfileModal, showMessageModal, toggleCart } from '@/store/slices/uiSlice';
import { logout } from '@/store/slices/authSlice';
import { addToCart } from '@/store/slices/cartSlice';
import { validatePasswordMatch, validatePasswordStrength } from '@/lib/passwordPolicy';
import PasswordStrengthMeter, { PasswordMatchIndicator } from '@/components/PasswordStrengthMeter';

export default function ProfileModal() {
  const dispatch = useDispatch();
  const { isProfileModalOpen } = useSelector((state) => state.ui);
  const { currentUser } = useSelector((state) => state.auth);
  const { items: products } = useSelector((state) => state.product);

  const [activeTab, setActiveTab] = useState('orders'); // 'orders' | 'notifications' | 'password'
  const [notifications, setNotifications] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [liveOrders, setLiveOrders] = useState(null);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Şifre Değiştirme Formu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passLoading, setPassLoading] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');

  useEffect(() => {
    if (!isProfileModalOpen || !currentUser) return;

    const getAuthHeaders = () => {
      try {
        const token = localStorage.getItem('sd_auth_token');
        return token ? { Authorization: `Bearer ${token}` } : {};
      } catch (e) {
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
      } catch (e) {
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
      } catch (e) {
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

  useEffect(() => {
    if (!isProfileModalOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      setPassError('');
      setPassSuccess('');
    }
  }, [isProfileModalOpen]);

  if (!isProfileModalOpen || !currentUser) return null;

  const isGuestAccount =
    Boolean(currentUser.isGuest) ||
    String(currentUser.id || '').startsWith('guest') ||
    String(currentUser.email || '').toLowerCase().startsWith('misafir_');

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
    } catch (e) {}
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
          text: `#${order.id} nolu siparişinizdeki lezzetler sepetinize aktarıldı.`,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-stone-900/60 backdrop-blur-sm"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl relative space-y-4 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[95vh] overflow-y-auto no-scrollbar">
        <div className="flex justify-between items-center border-b border-stone-100 pb-4">
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 bg-brand-100 text-brand-600 rounded-2xl flex items-center justify-center text-xl font-bold"
              id="profile-initials"
            >
              {initials}
            </div>
            <div>
              <h3 className="font-bold text-lg text-stone-900" id="profile-name-display">
                {currentUser.name}
              </h3>
              <span className="text-xs text-stone-400" id="profile-email-display">
                {currentUser.email}
              </span>
            </div>
          </div>
          <button
            onClick={() => dispatch(closeProfileModal())}
            className="text-stone-400 hover:text-stone-600 p-2 cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-xl"></i>
          </button>
        </div>

        {/* Sekme Geçişi */}
        <div className="flex items-center gap-2 bg-stone-100 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'orders'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <i className="fa-solid fa-clock-rotate-left"></i>
            <span>Bilgilerim &amp; Siparişlerim</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'notifications'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <i className="fa-solid fa-bell text-brand-600"></i>
            <span>Bildirimlerim</span>
            {notifications.length > 0 && (
              <span className="bg-brand-100 text-brand-800 text-[10px] font-black px-2 py-0.5 rounded-full">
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
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'password'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <i className="fa-solid fa-key text-amber-600"></i>
              <span>Şifre Değiştir</span>
            </button>
          )}
        </div>

        {activeTab === 'orders' ? (
          <>
            <div className="space-y-3">
              <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider">
                Kayıtlı Adres &amp; İletişim Bilgileriniz
              </h4>
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-xs space-y-2 text-stone-700">
                <p>
                  <strong>Telefon:</strong>{' '}
                  <span id="profile-phone-display">{currentUser.phone || '-'}</span>
                </p>
                <p>
                  <strong>Adres:</strong>{' '}
                  <span id="profile-address-display">{currentUser.address || '-'}</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider">
                Geçmiş Siparişlerim
              </h4>
              <div id="profile-orders-list" className="space-y-3">
                {loadingOrders && liveOrders === null ? (
                  <div className="py-6 text-center text-stone-400 text-xs">
                    <i className="fa-solid fa-spinner fa-spin mr-1.5"></i> Siparişleriniz güncelleniyor...
                  </div>
                ) : (() => {
                  const ordersToDisplay = Array.isArray(liveOrders)
                    ? liveOrders
                    : Array.isArray(currentUser.orders)
                    ? currentUser.orders
                    : [];

                  if (ordersToDisplay.length === 0) {
                    return (
                      <p className="text-stone-400 text-xs italic py-2">
                        Henüz geçmiş siparişiniz bulunmuyor.
                      </p>
                    );
                  }

                  return ordersToDisplay.map((order, idx) => {
                    const itemsSummary = Array.isArray(order.items)
                      ? order.items.map((i) => `${i.quantity || 1}x ${i.name}`).join(', ')
                      : typeof order.items === 'string'
                      ? order.items
                      : '';
                    const isCompleted = order.status === 'Teslim Edildi' || order.status === 'İptal Edildi';
                    return (
                      <div
                        key={order.id || idx}
                        className="bg-stone-50 border border-stone-200 rounded-2xl p-4 flex justify-between items-center text-xs"
                      >
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 w-full">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-stone-900 block">
                                Sipariş No: {order.orderNumber || order.id}
                              </span>
                              <span className={`font-semibold px-2 py-0.5 rounded-full text-[10px] ${
                                order.status === 'İptal Edildi'
                                  ? 'bg-rose-100 text-rose-700'
                                  : order.status === 'Teslim Edildi'
                                  ? 'bg-green-100 text-green-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}>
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
                              <span className="text-stone-500 block mt-0.5 line-clamp-2">{itemsSummary}</span>
                            )}
                            <span className="text-stone-400 block mt-1">{order.date || ''}</span>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-200">
                            <span className="font-extrabold text-brand-600 text-sm block">
                              ₺{order.total ? Number(order.total).toFixed(2) : '0.00'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleReorder(order)}
                              className="bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-[11px] font-bold px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-xs"
                            >
                              <i className="fa-solid fa-rotate-right text-[10px]"></i>
                              <span>Tekrar Sipariş Ver</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </>
        ) : activeTab === 'password' && !isGuestAccount ? (
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-lg mx-auto py-2">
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
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-900"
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
                className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500 text-stone-900"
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
                      : 'border-stone-200 focus:border-brand-500'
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
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold py-3 rounded-xl text-sm transition-all shadow-md cursor-pointer flex items-center justify-center gap-2"
            >
              <i className={`fa-solid ${passLoading ? 'fa-spinner fa-spin' : 'fa-lock'}`}></i>
              <span>{passLoading ? 'Güncelleniyor...' : 'Şifremi Güncelle'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider">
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
              <div className="bg-stone-50 border border-stone-200 rounded-2xl p-8 text-center space-y-2">
                <i className="fa-regular fa-bell-slash text-2xl text-stone-300"></i>
                <p className="text-xs font-semibold text-stone-600">Henüz bildiriminiz bulunmuyor.</p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1 dropdown-scroll">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-1 text-xs"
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

        <div className="pt-4 border-t border-stone-100 flex gap-3">
          <button
            onClick={handleLogout}
            className="bg-red-50 hover:bg-red-100 text-red-600 font-semibold px-5 py-3 rounded-xl text-sm transition-colors flex items-center gap-2 cursor-pointer"
          >
            <i className="fa-solid fa-right-from-bracket"></i> Oturumu Kapat
          </button>
          <button
            onClick={() => dispatch(closeProfileModal())}
            className="flex-1 bg-stone-900 hover:bg-stone-800 text-white font-semibold py-3 rounded-xl text-sm transition-colors cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
