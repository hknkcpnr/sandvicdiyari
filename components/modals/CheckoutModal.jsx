'use client';

import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { closeCheckoutModal, openAuthModal, showMessageModal } from '@/store/slices/uiSlice';
import { clearCart } from '@/store/slices/cartSlice';
import { addOrderToUser, login } from '@/store/slices/authSlice';
import {
  DEFAULT_NEIGHBORHOOD_NAME,
  findNeighborhoodByName
} from '@/lib/openingHours';
import useRestaurantStatus from '@/lib/useRestaurantStatus';
import { formatTurkishPhoneInput, isValidTurkishPhone, toWhatsAppPhone } from '@/lib/phoneUtils';
import { getOrderPauseState, formatOrderPauseMessage } from '@/lib/orderPause';
import useDeliveryQuote from '@/lib/useDeliveryQuote';
import useDeliveryRegions from '@/lib/useDeliveryRegions';
import { DeliveryQuoteBadge } from '@/components/DeliveryQuotePreview';

export default function CheckoutModal() {
  const dispatch = useDispatch();
  const { isCheckoutModalOpen } = useSelector((state) => state.ui);
  const { items, subtotal, discountAmount, grandTotal, coupon } = useSelector((state) => state.cart);
  const { currentUser } = useSelector((state) => state.auth);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [neighborhood, setNeighborhood] = useState(DEFAULT_NEIGHBORHOOD_NAME);
  const [address, setAddress] = useState('');
  const [block, setBlock] = useState('');
  const [floor, setFloor] = useState('');
  const [doorNo, setDoorNo] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Kapıda Nakit');
  const [confirmationMethod, setConfirmationMethod] = useState('whatsapp');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const restaurantStatus = useRestaurantStatus();
  const [orderPause, setOrderPause] = useState({ paused: false });
  const [whatsappApprovalPhone, setWhatsappApprovalPhone] = useState('0552 104 55 35');
  const [acceptedContracts, setAcceptedContracts] = useState(false);
  const [contractPreviewTab, setContractPreviewTab] = useState(null); // 'preinfo' | 'distance' | null
  const [legalSellerInfo, setLegalSellerInfo] = useState({
    businessTitle: 'Sandviç Diyarı',
    address: 'Torbalı Mah. Hüseyin Kurtuldu Sok. No:32 Torbalı/İZMİR',
    phone: '0232 856 81 21 / 0552 104 55 35',
    taxOffice: 'Torbalı Vergi Dairesi',
    taxNumber: '',
    mersisNumber: '',
    email: 'aykuttkanal@gmail.com'
  });

  // Yönetici sipariş alımını geçici durdurduysa ve dinamik WhatsApp / yasal künye bilgilerini çek
  useEffect(() => {
    if (!isCheckoutModalOpen) return;
    let cancelled = false;
    const loadPause = () => {
      fetch('/api/admin/settings', { cache: 'no-store' })
        .then((r) => r.json())
        .then((j) => {
          if (!cancelled && j?.data) {
            setOrderPause(getOrderPauseState(j.data));
            if (j.data.whatsappApprovalPhone) {
              setWhatsappApprovalPhone(j.data.whatsappApprovalPhone);
            }
            setLegalSellerInfo((prev) => ({
              businessTitle: j.data.legalBusinessTitle || j.data.storeName || prev.businessTitle,
              address: j.data.storeAddress || prev.address,
              phone: j.data.storePhone || prev.phone,
              taxOffice: j.data.legalTaxOffice || prev.taxOffice,
              taxNumber: j.data.legalTaxNumber || '',
              mersisNumber: j.data.legalMersisNumber || '',
              email: j.data.legalEmail || prev.email
            }));
          }
        })
        .catch(() => { });
    };
    loadPause();
    const timer = setInterval(loadPause, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isCheckoutModalOpen]);

  const [customerCoords, setCustomerCoords] = useState(null); // { lat, lng } | null
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [useDifferentAddress, setUseDifferentAddress] = useState(false);
  const [savedMemberAddress, setSavedMemberAddress] = useState(null);
  const { regions: activeRegions, deliverySettings: liveDeliverySettings } = useDeliveryRegions({
    enabled: Boolean(isCheckoutModalOpen),
    includeFallback: true
  });
  const customRegionsList = liveDeliverySettings?.customRegions || [];

  const parseAddressParts = (rawAddress = '', customRegions = []) => {
    let text = String(rawAddress || '').trim();
    let parsedNeighborhood = DEFAULT_NEIGHBORHOOD_NAME;
    const bracketMatch = text.match(/^\s*\[([^\]]+)\]\s*(.*)$/);
    if (bracketMatch) {
      const candidate = bracketMatch[1].trim();
      const matchedNh = findNeighborhoodByName(candidate, customRegions);
      if (matchedNh) {
        parsedNeighborhood = matchedNh.name;
      } else if (candidate) {
        parsedNeighborhood = candidate;
      }
      text = bracketMatch[2].trim();
    }

    let parsedBlock = '';
    let parsedFloor = '';
    let parsedDoor = '';
    const floorDoorMatch = text.match(
      /\s*\((?:Blok:\s*([^,)]+?)\s*,\s*)?Kat:\s*([^,)]+?)\s*,\s*(?:Kapı\/Daire|Kapı|Daire):\s*([^)]+?)\)\s*$/i
    );
    if (floorDoorMatch) {
      const rawBlock = (floorDoorMatch[1] || '').trim();
      const rawFloor = (floorDoorMatch[2] || '').trim();
      const rawDoor = (floorDoorMatch[3] || '').trim();
      parsedBlock = rawBlock === '-' ? '' : rawBlock;
      parsedFloor = rawFloor === '-' ? '' : rawFloor;
      parsedDoor = rawDoor === '-' ? '' : rawDoor;
      text = text.slice(0, floorDoorMatch.index).trim();
    }

    return {
      neighborhood: parsedNeighborhood,
      street: text,
      block: parsedBlock,
      floor: parsedFloor,
      doorNo: parsedDoor
    };
  };

  useEffect(() => {
    if (currentUser) {
      const parsed = parseAddressParts(currentUser.address || '', customRegionsList);
      const hasSaved = Boolean(!currentUser.isGuest && parsed.street);
      setName(currentUser.name || '');
      setPhone(formatTurkishPhoneInput(currentUser.phone || ''));
      setNeighborhood(parsed.neighborhood);
      setAddress(parsed.street);
      setBlock(parsed.block);
      setFloor(parsed.floor);
      setDoorNo(parsed.doorNo);
      setSavedMemberAddress(hasSaved ? parsed : null);
      setUseDifferentAddress(false);
      setErrorMsg('');
    } else {
      setName('');
      setPhone('');
      setNeighborhood(DEFAULT_NEIGHBORHOOD_NAME);
      setAddress('');
      setBlock('');
      setFloor('');
      setDoorNo('');
      setSavedMemberAddress(null);
      setUseDifferentAddress(false);
    }
    setCustomerCoords(null);
    setGpsError('');
    setConfirmationMethod('whatsapp');
    setAcceptedContracts(false);
    setContractPreviewTab(null);
  }, [currentUser, isCheckoutModalOpen]);

  const isRegisteredMember = Boolean(currentUser && !currentUser.isGuest);
  const hasSavedMemberAddress = Boolean(isRegisteredMember && savedMemberAddress?.street);
  const isUsingSavedAddress = Boolean(hasSavedMemberAddress && !useDifferentAddress);
  const hasValidSavedContact = Boolean(name.trim() && isValidTurkishPhone(phone));

  const handleSwitchToDifferentAddress = () => {
    setUseDifferentAddress(true);
    setAddress('');
    setBlock('');
    setFloor('');
    setDoorNo('');
    setCustomerCoords(null);
    setGpsError('');
    setErrorMsg('');
  };

  const handleRestoreSavedAddress = () => {
    if (!savedMemberAddress) return;
    setUseDifferentAddress(false);
    setName(currentUser?.name || '');
    setPhone(formatTurkishPhoneInput(currentUser?.phone || ''));
    setNeighborhood(savedMemberAddress.neighborhood);
    setAddress(savedMemberAddress.street);
    setBlock(savedMemberAddress.block || '');
    setFloor(savedMemberAddress.floor);
    setDoorNo(savedMemberAddress.doorNo);
    setCustomerCoords(null);
    setGpsError('');
    setErrorMsg('');
  };

  const handleUseMyLocation = () => {
    setGpsError('');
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
        setCustomerCoords({ lat, lng });

        try {
          const res = await fetch('/api/delivery/quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'reverse-geocode',
              lat,
              lng,
              orderAmount: grandTotal
            })
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json?.success && json?.data) {
            const { formattedAddress, matchedNeighborhood } = json.data;
            if (matchedNeighborhood) {
              const matchedNh = findNeighborhoodByName(matchedNeighborhood);
              if (matchedNh) {
                setNeighborhood(matchedNh.name);
              }
            }
            if (formattedAddress) {
              setAddress(formattedAddress);
            }
          }
        } catch {
          // GPS koordinatı zaten alındı; adres çözümlenemese bile mesafe ölçümü devam eder
        } finally {
          setGpsLoading(false);
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err?.code === 1) {
          setGpsError('Konum izni reddedildi. Adresinizi yazarak devam edebilirsiniz.');
        } else if (err?.code === 2) {
          setGpsError('Konum alınamadı. Telefonunuzun GPS/Konum servisinin açık olduğundan emin olun.');
        } else if (err?.code === 3) {
          setGpsError('Konum alma süresi doldu. Tekrar deneyin veya adresinizi elle yazın.');
        } else {
          setGpsError('Konum alınamadı. Lütfen açık adresinizi yazarak devam edin.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  };

  // Dükkan sabit koordinatı ↔ seçilen bölge / açık adres / GPS arası arka plan mesafe ve bölge alt limit kontrolü
  // Bölgesel siparişlerde fiyat artışı / teslimat ücreti uygulanmaz (daima ₺0).
  const quoteAddress = address.trim() ? `[${neighborhood}] ${address.trim()}` : `[${neighborhood}]`;
  const deliveryState = useDeliveryQuote(quoteAddress, neighborhood, grandTotal, {
    enabled: Boolean(isCheckoutModalOpen && currentUser),
    lat: customerCoords?.lat ?? null,
    lng: customerCoords?.lng ?? null
  });
  const deliveryQuote = deliveryState.quote;
  const isOutOfRange = Boolean(deliveryQuote?.outOfRange);
  const selectedNh =
    activeRegions.find((r) => r.name === neighborhood) ||
    findNeighborhoodByName(neighborhood, customRegionsList) ||
    activeRegions.find((r) => r.name === DEFAULT_NEIGHBORHOOD_NAME) ||
    activeRegions[0] || { name: neighborhood || DEFAULT_NEIGHBORHOOD_NAME, minAmount: 0, estimate: '30-40 dk' };
  const staticRegionMin = typeof selectedNh?.minAmount === 'number' ? selectedNh.minAmount : 0;
  const regionMinOrder =
    deliveryQuote && typeof deliveryQuote.regionMinOrder === 'number'
      ? Math.max(0, deliveryQuote.regionMinOrder)
      : staticRegionMin;
  const effectiveMinOrder = regionMinOrder;
  const isBelowMinOrder = effectiveMinOrder > 0 && grandTotal < effectiveMinOrder;
  const missingForMinOrder = Math.max(0, Number((effectiveMinOrder - grandTotal).toFixed(2)));
  const totalWithDelivery = Number(grandTotal.toFixed(2));

  if (!isCheckoutModalOpen) return null;

  const isVerifiedCustomer = Boolean(
    currentUser &&
    currentUser.email &&
    (!currentUser.isGuest || currentUser.emailVerified)
  );

  // GİRİŞ / E-POSTA ONAYLI MİSAFİR KONTROLÜ: Doğrulanmış oturum yoksa seçim ekranını sun
  if (!isVerifiedCustomer) {
    const totalItemCount = items.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const previewThumbs = items.filter((item) => item?.image).slice(0, 3);

    return (
      <div
        id="checkout-modal"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-stone-950/75 backdrop-blur-md overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) dispatch(closeCheckoutModal());
        }}
      >
        <div className="bg-white rounded-[1.75rem] sm:rounded-[2rem] max-w-3xl w-full shadow-2xl border border-white/15 relative overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200 grid grid-cols-1 md:grid-cols-12">
          {/* Sol Görsel Vitrin Paneli */}
          <div className="md:col-span-5 relative min-h-[210px] md:min-h-[450px] bg-stone-950 overflow-hidden flex flex-col justify-between p-5 sm:p-6">
            <img
              src="/images/reviews_showcase.jpg"
              alt="Sandviç Diyarı Lezzetleri"
              className="absolute inset-0 w-full h-full object-cover object-center scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-stone-950/20" />

            {/* Üst Rozet */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 bg-amber-500/95 text-white text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-full shadow-lg">
                <i className="fa-solid fa-fire text-[10px]"></i>
                Sıcak &amp; Taze
              </span>
              {/* Mobil Kapat Butonu */}
              <button
                type="button"
                onClick={() => dispatch(closeCheckoutModal())}
                aria-label="Kapat"
                className="md:hidden w-9 h-9 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>

            {/* Alt Özet Kartı */}
            <div className="relative z-10 space-y-3 mt-auto pt-8">
              <div>
                <p className="text-amber-300 text-[10px] font-black uppercase tracking-widest mb-1">
                  Sandviç Diyarı
                </p>
                <h4 className="text-white text-xl sm:text-2xl font-black leading-tight drop-shadow-sm">
                  Lezzet kapınıza bir adım uzakta
                </h4>
              </div>

              {totalItemCount > 0 && (
                <div className="bg-white/12 backdrop-blur-md border border-white/15 rounded-2xl p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {previewThumbs.length > 0 ? (
                      <div className="flex -space-x-2.5 shrink-0">
                        {previewThumbs.map((item, idx) => (
                          <img
                            key={`${item.id || idx}-${idx}`}
                            src={item.image}
                            alt={item.name}
                            className="w-9 h-9 rounded-full object-cover border-2 border-stone-900 bg-stone-800"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                        <i className="fa-solid fa-bag-shopping"></i>
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-stone-300 uppercase tracking-wider">
                        Sepetiniz
                      </p>
                      <p className="text-xs font-extrabold text-white truncate">
                        {totalItemCount} Ürün Seçildi
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-base font-black text-amber-400">
                      ₺{grandTotal.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sağ Aksiyon Paneli */}
          <div className="md:col-span-7 bg-stone-50/90 p-5 sm:p-7 flex flex-col justify-between relative">
            {/* Masaüstü Kapat Butonu */}
            <button
              type="button"
              onClick={() => dispatch(closeCheckoutModal())}
              aria-label="Kapat"
              className="hidden md:flex absolute top-5 right-5 w-9 h-9 rounded-full bg-white border border-stone-200 text-stone-500 hover:text-stone-900 hover:border-stone-300 items-center justify-center shadow-2xs transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>

            <div className="space-y-5">
              {/* Başlık */}
              <div className="space-y-1.5 pr-0 md:pr-10">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-100/90 border border-amber-200/80 px-2.5 py-1 rounded-full">
                  <i className="fa-solid fa-bag-shopping text-[10px]"></i>
                  Sipariş Adımı
                </div>
                <h3 className="text-2xl sm:text-[26px] font-black text-stone-900 tracking-tight">
                  Siparişe Devam Edin
                </h3>
                <p className="text-stone-500 text-xs sm:text-sm leading-relaxed">
                  Üye olmadan <strong>hızlıca devam edebilir</strong> veya hesabınızla giriş yaparak adres bilgilerinizi otomatik kullanabilirsiniz.
                </p>
              </div>

              {/* Aksiyon Butonları */}
              <div className="space-y-3">
                {/* 1. Seçenek: Misafir Olarak Devam Et (Tek Kullanımlık E-Posta Onayı) */}
                <button
                  type="button"
                  onClick={() => {
                    dispatch(closeCheckoutModal());
                    dispatch(openAuthModal('guest'));
                  }}
                  className="w-full group bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white p-4 rounded-2xl shadow-lg shadow-emerald-600/20 transition-all cursor-pointer flex items-center justify-between gap-3 active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3.5 text-left">
                    <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                      <i className="fa-solid fa-envelope-circle-check text-amber-300 text-lg"></i>
                    </div>
                    <div>
                      <span className="block font-black text-sm sm:text-base leading-tight">
                        Misafir Olarak Devam Et
                      </span>
                      <span className="block text-[11px] font-medium text-emerald-100 mt-0.5">
                        Üyelik gerekmez • Tek kullanımlık e-posta koduyla hızlı sipariş
                      </span>
                    </div>
                  </div>
                  <i className="fa-solid fa-arrow-right text-sm text-white/80 group-hover:translate-x-1 transition-transform shrink-0"></i>
                </button>

                {/* Ayraç */}
                <div className="relative py-1 flex items-center justify-center">
                  <div className="absolute inset-x-0 h-px bg-stone-200" />
                  <span className="relative bg-stone-50 px-3 text-[11px] font-bold text-stone-400">
                    veya hesabınızla devam edin
                  </span>
                </div>

                {/* Giriş Yap & Kayıt Ol */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(closeCheckoutModal());
                      dispatch(openAuthModal('login'));
                    }}
                    className="bg-stone-900 hover:bg-black text-white font-bold py-3.5 px-4 rounded-2xl text-xs sm:text-sm shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    <i className="fa-solid fa-right-to-bracket"></i>
                    <span>Giriş Yap</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(closeCheckoutModal());
                      dispatch(openAuthModal('register'));
                    }}
                    className="bg-gradient-to-r from-brand-500 to-amber-500 hover:from-brand-600 hover:to-amber-600 text-white font-bold py-3.5 px-4 rounded-2xl text-xs sm:text-sm shadow-sm shadow-amber-500/20 transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    <i className="fa-solid fa-user-plus"></i>
                    <span>Kayıt Ol</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Alt Güven Bilgisi ve Geri Dön */}
            <div className="pt-5 mt-5 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11px] font-semibold text-stone-500">
                <span className="inline-flex items-center gap-1">
                  <i className="fa-solid fa-wallet text-amber-500"></i>
                  Kapıda Ödeme
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="fa-solid fa-motorcycle text-emerald-600"></i>
                  Hızlı Kurye
                </span>
              </div>

              <button
                type="button"
                onClick={() => dispatch(closeCheckoutModal())}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-arrow-left text-[10px]"></i>
                Vazgeç ve Sepete Dön
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmitOrder = async (e, sendViaWhatsApp = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (items.length === 0) return;

    if (!restaurantStatus.isOpen) {
      setErrorMsg(
        "Restoranımız şu an kapalıdır (Çalışma saatleri: 10:00 – 03:00). Çalışma saatleri dışında sipariş kabul edilmemektedir."
      );
      return;
    }

    if (orderPause.paused) {
      setErrorMsg(formatOrderPauseMessage(orderPause));
      return;
    }

    if (!isVerifiedCustomer) {
      setErrorMsg('Sipariş verebilmek için üye girişi yapmanız veya tek kullanımlık e-posta koduyla misafir doğrulaması yapmanız zorunludur.');
      return;
    }

    const selectedNhObj =
      activeRegions.find((r) => r.name === neighborhood) ||
      findNeighborhoodByName(neighborhood, customRegionsList) ||
      activeRegions.find((r) => r.name === DEFAULT_NEIGHBORHOOD_NAME) ||
      activeRegions[0] || { name: neighborhood || DEFAULT_NEIGHBORHOOD_NAME, minAmount: 0, estimate: '30-40 dk' };
    const fallbackNhMin = typeof selectedNhObj?.minAmount === 'number' ? selectedNhObj.minAmount : 0;
    const requiredMin =
      deliveryQuote && typeof deliveryQuote.regionMinOrder === 'number'
        ? Math.max(0, deliveryQuote.regionMinOrder)
        : fallbackNhMin;

    if (requiredMin > 0 && grandTotal < requiredMin) {
      setErrorMsg(
        `${selectedNhObj.name} bölgesi için minimum sepet tutarı ₺${requiredMin.toLocaleString('tr-TR')}'dir (Sepetiniz: ₺${grandTotal.toFixed(2)}). Devam etmek için sepetinize en az ₺${(requiredMin - grandTotal).toFixed(2)} daha ekleyin.`
      );
      return;
    }

    if (!name.trim() || !address.trim()) {
      setErrorMsg('Lütfen ad soyad ve açık teslimat adresi alanlarını eksiksiz doldurunuz.');
      return;
    }

    if (!isUsingSavedAddress && (!floor.trim() || !doorNo.trim())) {
      setErrorMsg('Lütfen kat ve kapı / daire numaranızı eksiksiz giriniz.');
      return;
    }

    if (!isValidTurkishPhone(phone)) {
      setErrorMsg('Lütfen geçerli bir telefon numarası giriniz (Örn: 0532 123 45 67).');
      return;
    }

    if (isOutOfRange) {
      setErrorMsg(
        `Adresiniz dükkanımıza yaklaşık ${deliveryQuote.distanceKm} km uzaklıkta. Paket servis yalnızca ${deliveryQuote.maxKm} km'ye kadar yapılmaktadır.`
      );
      return;
    }

    if (!acceptedContracts) {
      setErrorMsg(
        'Siparişi onaylamadan önce Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi onay kutucuğunu işaretlemeniz gerekmektedir.'
      );
      return;
    }

    const formattedPhone = formatTurkishPhoneInput(phone);

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const blockPart = block.trim() ? `Blok: ${block.trim()}, ` : '';
      const floorDoorSuffix =
        block.trim() || floor.trim() || doorNo.trim()
          ? ` (${blockPart}Kat: ${floor.trim() || '-'}, Kapı/Daire: ${doorNo.trim() || '-'})`
          : '';
      const fullAddress = `[${neighborhood}] ${address.trim()}${floorDoorSuffix}`;
      const isGuestMode = Boolean(currentUser?.isGuest);
      const effectiveEmail = String(currentUser?.email || '').trim().toLowerCase();

      const orderHeaders = { 'Content-Type': 'application/json' };
      try {
        const token = localStorage.getItem('sd_auth_token');
        if (token) orderHeaders.Authorization = `Bearer ${token}`;
      } catch (e) { }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: orderHeaders,
        body: JSON.stringify({
          customerName: name.trim(),
          customerPhone: formattedPhone,
          phone: formattedPhone,
          customerAddress: fullAddress,
          address: fullAddress,
          neighborhood,
          customerLat: customerCoords?.lat ?? null,
          customerLng: customerCoords?.lng ?? null,
          paymentMethod,
          items,
          couponCode: coupon?.code || null,
          orderNote: notes.trim(),
          notes: notes.trim(),
          userEmail: effectiveEmail,
          isGuest: isGuestMode,
          confirmationMethod: isGuestMode ? confirmationMethod : undefined,
          isScheduled: !restaurantStatus.isOpen,
          scheduledFor: !restaurantStatus.isOpen ? '10:00 Sabah Açılış Siparişi' : null,
        }),
      });

      const json = await res.json();

      if (!json.success) {
        throw new Error(json.error || 'Sipariş oluşturulamadı.');
      }

      const createdOrder = json.data;

      if (isGuestMode) {
        if (json.guestToken) {
          try {
            localStorage.setItem('sd_auth_token', json.guestToken);
          } catch (e) { }
        }
        const nextGuestUser = {
          ...currentUser,
          name: name.trim(),
          phone: formattedPhone,
          address: fullAddress,
          email: effectiveEmail,
          isGuest: true,
          emailVerified: true,
          phoneVerified: true,
          lastOrderId: createdOrder.id
        };
        dispatch(login({ user: nextGuestUser, preserveExpiry: true }));
      }

      try {
        localStorage.setItem('sd_new_order_alert', String(Date.now()));
        localStorage.setItem('sd_last_order', JSON.stringify(createdOrder));
        localStorage.setItem('sandwich_inventory_updated', Date.now().toString());
        window.dispatchEvent(new Event('sd_order_created'));
      } catch (e) { }

      // Add to user in Redux
      dispatch(
        addOrderToUser({
          id: createdOrder.orderNumber || createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          date: createdOrder.date || new Date().toLocaleDateString('tr-TR'),
          total: createdOrder.total || totalWithDelivery,
          items: items.map((i) => `${i.name} (${i.quantity}x)`).join(', ') + ` [${paymentMethod}]`,
          paymentMethod,
          customerName: name.trim(),
          phone: formattedPhone,
          address: fullAddress,
          status: createdOrder.status || 'Yeni',
        })
      );

      // Saat 03:00 - 10:00 arasında WhatsApp bildirim mesajı ASLA tetiklenmez
      if (sendViaWhatsApp && restaurantStatus.isOpen) {
        const finalOrderTotal = Number(createdOrder.total ?? totalWithDelivery);
        const itemsText = items
          .map(
            (i) =>
              `• ${i.quantity}x ${i.name} (₺${(Number(i.price || 0) * Number(i.quantity || 1)).toFixed(2)})${i.details ? `\n   ${i.details}` : ''
              }`
          )
          .join('\n');
        const waMsg = encodeURIComponent(
          `🥪 *SANDVİÇ DİYARI SİPARİŞİ* (No: #${createdOrder.orderNumber || createdOrder.id})\n\n` +
          `👤 *Müşteri:* ${name.trim()} (${effectiveEmail})\n` +
          `📞 *Telefon:* ${formattedPhone}\n` +
          `📍 *Mahalle / Bölge:* ${neighborhood}\n` +
          `🏠 *Adres:* ${address.trim()}${floorDoorSuffix}\n` +
          (notes.trim() ? `📝 *Not:* ${notes.trim()}\n` : '') +
          `💳 *Ödeme:* ${paymentMethod}\n\n` +
          `📦 *Ürünler:*\n${itemsText}\n\n` +
          (discountAmount > 0 && coupon?.code
            ? `🎟️ *Kupon (${coupon.code}):* -₺${Number(discountAmount).toFixed(2)}\n`
            : '') +
          `💰 *Toplam:* ₺${finalOrderTotal.toFixed(2)}\n` +
          `🛵 *Paket Servis:* Ücretsiz`
        );
        const waTargetPhone = toWhatsAppPhone(whatsappApprovalPhone) || '905521045535';
        window.open(`https://wa.me/${waTargetPhone}?text=${waMsg}`, '_blank');
      }

      dispatch(closeCheckoutModal());
      dispatch(clearCart());

      dispatch(
        showMessageModal({
          title: !restaurantStatus.isOpen ? 'Açılış Siparişiniz Alındı! ⏰' : 'Siparişiniz Alındı! 🛵',
          text: !restaurantStatus.isOpen
            ? `Sipariş Numaranız: ${createdOrder.orderNumber || createdOrder.id}\nRestoranımız kapalı olduğundan sabah saat 10:00'da ilk sırada taze hazırlanarak adresinize ulaştırılacaktır.`
            : `Sipariş Numaranız: ${createdOrder.orderNumber || createdOrder.id}\nÖdeme (${paymentMethod}) teslimatta kapıda alınacaktır.${sendViaWhatsApp ? '\nSipariş detayınız WhatsApp üzerinden restoranımıza iletildi!' : ''
            } Şimdiden afiyet olsun!`,
          type: 'success',
        })
      );
    } catch (err) {
      setErrorMsg(err.message || 'Sipariş iletilirken bir hata oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="checkout-modal"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 bg-stone-900/60 backdrop-blur-sm overflow-y-auto no-scrollbar"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full p-4 sm:p-5 shadow-2xl relative space-y-2.5 animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[95vh] overflow-y-auto overscroll-contain no-scrollbar">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 bg-brand-50 text-brand-600 rounded-2xl flex items-center justify-center text-xl shadow-inner border border-brand-200 shrink-0">
              <i className="fa-solid fa-bag-shopping"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl sm:text-2xl font-black text-stone-900">
                  Sipariş &amp; Teslimat Bilgileri
                </h3>
                <span className={`border text-[10px] font-bold px-2 py-0.5 rounded-full ${currentUser?.isGuest
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}>
                  {currentUser?.isGuest
                    ? `Misafir (E-Posta Onaylı)${name ? `: ${name}` : ''}`
                    : `Üye: ${currentUser?.name}`}
                </span>
              </div>
              <p className="text-stone-500 text-xs sm:text-sm">
                {currentUser?.isGuest && currentUser?.email ? (
                  <>
                    Doğrulanan e-posta: <strong className="text-stone-700">{currentUser.email}</strong> • Teslimat ve ödeme bilgilerinizi onaylayın.
                  </>
                ) : (
                  'Teslimat bilgilerinizi kontrol edip kapıda ödeme yönteminizi seçiniz.'
                )}
              </p>
            </div>
          </div>

          {!restaurantStatus.isOpen ? (
            <div className="hidden sm:inline-flex items-center gap-1.5 bg-rose-100 text-rose-900 border border-rose-300 px-3 py-1.5 rounded-full text-xs font-bold shrink-0">
              <i className="fa-solid fa-moon text-rose-700"></i>
              <span>Kapalıyız (10:00 &ndash; 03:00)</span>
            </div>
          ) : (
            <div className="hidden sm:inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-full text-xs font-bold shrink-0">
              <i className="fa-solid fa-motorcycle text-emerald-600"></i>
              <span>
                {neighborhood}: {selectedNh.estimate}
              </span>
            </div>
          )}
        </div>

        {/* Misafir Siparişi Onay Tercihi (Aranmak İstiyorum / WhatsApp'tan Onay) */}
        {currentUser?.isGuest && (
          <div className="space-y-2 bg-stone-50 border border-stone-200/80 p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-extrabold text-stone-800 uppercase tracking-wide">
                Sipariş Onay Tercihiniz <span className="text-rose-500">*</span>
              </label>
              <span className="text-[10px] text-stone-500 font-semibold">
                Yönetim paneline doğrudan iletilir
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmationMethod('phone')}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${confirmationMethod === 'phone'
                  ? 'border-brand-500 bg-brand-50/90 shadow-xs'
                  : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-sm ${confirmationMethod === 'phone'
                  ? 'bg-brand-500 text-white'
                  : 'bg-stone-100 text-stone-500'
                  }`}>
                  <i className="fa-solid fa-phone-volume"></i>
                </div>
                <div>
                  <span className="font-extrabold text-xs text-stone-900 block">
                    Aranmak İstiyorum
                  </span>
                  <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                    Telefon ile aranarak sipariş onayı vermek istiyorum.
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setConfirmationMethod('whatsapp')}
                className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-start gap-2.5 ${confirmationMethod === 'whatsapp'
                  ? 'border-emerald-500 bg-emerald-50/90 shadow-xs'
                  : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-base ${confirmationMethod === 'whatsapp'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-100 text-emerald-600'
                  }`}>
                  <i className="fa-brands fa-whatsapp"></i>
                </div>
                <div>
                  <span className="font-extrabold text-xs text-stone-900 block">
                    WhatsApp'tan Onay
                  </span>
                  <span className="text-[10px] text-stone-500 leading-tight block mt-0.5">
                    WhatsApp mesajı ile siparişimi onaylamak istiyorum.
                  </span>
                </div>
              </button>
            </div>
          </div>
        )}

        {orderPause.paused && (
          <div className="bg-amber-50 border-2 border-amber-300 text-amber-900 text-xs sm:text-sm p-3.5 rounded-2xl flex items-start gap-2.5">
            <i className="fa-solid fa-hourglass-half shrink-0 text-amber-600 mt-0.5"></i>
            <div>
              <strong className="block font-extrabold">Şu an geçici olarak sipariş alamıyoruz</strong>
              <span>{formatOrderPauseMessage(orderPause)}</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm p-3.5 rounded-2xl flex items-center gap-2">
            <i className="fa-solid fa-circle-exclamation shrink-0 text-rose-500"></i>
            <span>{errorMsg}</span>
          </div>
        )}

        <form id="order-form" onSubmit={handleSubmitOrder} className="space-y-3">
          {isUsingSavedAddress ? (
            <>
              {/* Kayıtlı Üye Adresi Kartı (İkinci kez adres sormaz, isterse başka adres seçtirir) */}
              <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/70 via-white to-stone-50 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 text-sm">
                      <i className="fa-solid fa-location-dot"></i>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
                          Kayıtlı Teslimat Adresiniz
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-700">
                          {neighborhood}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-stone-800 mt-1 leading-snug break-words">
                        {address}
                        {(block.trim() || floor.trim() || doorNo.trim()) && (
                          <span className="text-stone-500 font-semibold">
                            {' '}• {block.trim() ? `Blok: ${block.trim()}, ` : ''}Kat: {floor.trim() || '-'}, Daire: {doorNo.trim() || '-'}
                          </span>
                        )}
                      </p>
                      {hasValidSavedContact && (
                        <p className="text-[11px] text-stone-500 font-medium mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>
                            <i className="fa-regular fa-user text-stone-400 mr-1"></i>
                            {name}
                          </span>
                          <span>
                            <i className="fa-solid fa-phone text-stone-400 mr-1 text-[10px]"></i>
                            {phone}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <span className={`text-[11px] font-bold shrink-0 ${isBelowMinOrder ? 'text-rose-600' : effectiveMinOrder === 0 ? 'text-emerald-600' : 'text-brand-600'}`}>
                    {effectiveMinOrder === 0 ? 'Alt Limit Yok' : `Min. Sepet: ₺${effectiveMinOrder.toLocaleString('tr-TR')}`}
                  </span>
                </div>

                {/* Başka Adres Sorusu */}
                <div className="pt-2.5 border-t border-emerald-200/60 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-semibold text-stone-600 flex items-center gap-1.5">
                    <i className="fa-solid fa-circle-question text-brand-500"></i>
                    <span>Başka bir adrese mi sipariş vermek istiyorsunuz?</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSwitchToDifferentAddress}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-brand-50 border border-stone-200 hover:border-brand-300 text-stone-800 hover:text-brand-700 text-[11px] font-extrabold transition-all cursor-pointer shadow-2xs shrink-0"
                  >
                    <i className="fa-solid fa-map-pin text-brand-500 text-[10px]"></i>
                    <span>Evet, Başka Adres Gir</span>
                  </button>
                </div>
              </div>

              {!hasValidSavedContact && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                      Ad Soyad <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      id="order-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-semibold text-stone-800"
                      placeholder="Ad Soyad"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                      Telefon Numarası <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="tel"
                      id="order-phone"
                      inputMode="numeric"
                      maxLength={14}
                      required
                      value={phone}
                      onChange={(e) => {
                        setPhone(formatTurkishPhoneInput(e.target.value));
                        setErrorMsg('');
                      }}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-semibold text-stone-800"
                      placeholder="0532 123 45 67"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                  Sipariş Notu{' '}
                  <span className="text-stone-400 font-normal lowercase">(isteğe bağlı)</span>
                </label>
                <input
                  type="text"
                  id="order-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                  placeholder="Örn: Zile basmayın, acı sos bol olsun..."
                />
              </div>

              <DeliveryQuoteBadge
                state={deliveryState}
                orderAmount={grandTotal}
                className="mt-1"
                hideDistance
                onSelectDetectedRegion={(nh) => setNeighborhood(nh)}
              />
            </>
          ) : (
            <>
              {hasSavedMemberAddress && useDifferentAddress && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-50/80 border border-brand-200 rounded-xl px-3 py-2">
                  <span className="text-[11px] font-bold text-brand-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-map-location-dot text-brand-600"></i>
                    <span>Bu sipariş için farklı adres giriyorsunuz (kayıtlı adresiniz değişmez)</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleRestoreSavedAddress}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-stone-100 border border-brand-200 text-brand-800 text-[11px] font-extrabold transition-colors cursor-pointer shrink-0"
                  >
                    <i className="fa-solid fa-rotate-left text-[10px]"></i>
                    <span>Kayıtlı Adresimi Kullan</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                    Ad Soyad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="order-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-semibold text-stone-800"
                    placeholder="Ad Soyad"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                    Telefon Numarası <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="tel"
                    id="order-phone"
                    inputMode="numeric"
                    maxLength={14}
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(formatTurkishPhoneInput(e.target.value));
                      setErrorMsg('');
                    }}
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-semibold text-stone-800"
                    placeholder="0532 123 45 67"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[11px] font-bold text-stone-700 uppercase tracking-wide">
                      Teslimat Bölgesi / Mahalle <span className="text-rose-500">*</span>
                    </label>
                    <span className={`text-[11px] font-bold ${isBelowMinOrder ? 'text-rose-600' : effectiveMinOrder === 0 ? 'text-emerald-600' : 'text-brand-600'}`}>
                      {effectiveMinOrder === 0 ? 'Alt Limit Yok' : `Min. Sepet: ₺${effectiveMinOrder.toLocaleString('tr-TR')}`}
                    </span>
                  </div>
                  <select
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="app-select w-full bg-stone-50 hover:bg-white border border-stone-200 hover:border-brand-400 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-bold text-stone-800 cursor-pointer shadow-2xs transition-all"
                  >
                    {activeRegions.map((nh) => (
                      <option key={nh.name} value={nh.name}>
                        {nh.name} &bull; {nh.minAmount === 0 ? 'Alt Limit Yok' : `Min. Sepet: ₺${nh.minAmount.toLocaleString('tr-TR')}`} ({nh.estimate})
                      </option>
                    ))}
                    {neighborhood && !activeRegions.some((r) => r.name === neighborhood) && (
                      <option value={neighborhood}>{neighborhood}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                    Sipariş Notu{' '}
                    <span className="text-stone-400 font-normal lowercase">(isteğe bağlı)</span>
                  </label>
                  <input
                    type="text"
                    id="order-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                    placeholder="Örn: Zile basmayın, acı sos bol olsun..."
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2.5 items-end">
                  <div className="col-span-12">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[11px] font-bold text-stone-700 uppercase tracking-wide">
                        Açık Adres (Sokak, Cadde, Bina No) <span className="text-rose-500">*</span>
                      </label>
                      {customerCoords ? (
                        <button
                          type="button"
                          onClick={() => setCustomerCoords(null)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full hover:bg-emerald-100 cursor-pointer shrink-0"
                          title="GPS konumunu kaldır"
                        >
                          <i className="fa-solid fa-location-dot"></i>
                          <span>Konum Alındı</span>
                          <i className="fa-solid fa-xmark text-[9px] ml-0.5"></i>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={gpsLoading}
                          onClick={handleUseMyLocation}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 px-2 py-0.5 rounded-full transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                          title="Telefon konum izni ile bölgenizi ve açık adresinizi otomatik doldurun"
                        >
                          <i className={`fa-solid ${gpsLoading ? 'fa-spinner animate-spin' : 'fa-location-dot'}`}></i>
                          <span>{gpsLoading ? 'Alınıyor...' : 'Konumumu Al'}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      id="order-address"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                      placeholder="Örn: Hüseyin Kurtuldu Sok. No:32..."
                    />
                  </div>

                  <div className="col-span-4">
                    <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                      Blok
                    </label>
                    <input
                      type="text"
                      id="order-block"
                      maxLength={20}
                      value={block}
                      onChange={(e) => setBlock(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                      placeholder="Örn: A Blok"
                    />
                  </div>

                  <div className="col-span-4">
                    <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                      Kat <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      id="order-floor"
                      required
                      maxLength={20}
                      value={floor}
                      onChange={(e) => setFloor(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                      placeholder="Örn: 3 / Zemin"
                    />
                  </div>

                  <div className="col-span-4">
                    <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                      Kapı / Daire <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      id="order-door"
                      required
                      maxLength={20}
                      value={doorNo}
                      onChange={(e) => setDoorNo(e.target.value)}
                      className="w-full bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-brand-500 font-medium text-stone-800"
                      placeholder="Örn: Daire 7"
                    />
                  </div>
                </div>

                {gpsError && (
                  <p className="text-[10px] text-rose-600 font-semibold">{gpsError}</p>
                )}
                <DeliveryQuoteBadge
                  state={deliveryState}
                  orderAmount={grandTotal}
                  className="mt-1"
                  hideDistance
                  onSelectDetectedRegion={(nh) => setNeighborhood(nh)}
                />
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
            <div className="sm:col-span-8">
              <label className="block text-[11px] font-bold text-stone-700 uppercase mb-1 tracking-wide">
                Ödeme Yöntemi (Kapıda Teslim)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition-all ${paymentMethod === 'Kapıda Nakit'
                    ? 'border-brand-500 bg-brand-50/50 shadow-2xs'
                    : 'border-stone-200 bg-stone-50 hover:border-brand-300'
                    }`}
                >
                  <input
                    type="radio"
                    name="payment-method"
                    value="Kapıda Nakit"
                    checked={paymentMethod === 'Kapıda Nakit'}
                    onChange={() => setPaymentMethod('Kapıda Nakit')}
                    className="text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-wallet text-brand-600"></i> Kapıda Nakit
                  </span>
                </label>

                <label
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition-all ${paymentMethod === 'Kapıda Kredi Kartı'
                    ? 'border-brand-500 bg-brand-50/50 shadow-2xs'
                    : 'border-stone-200 bg-stone-50 hover:border-brand-300'
                    }`}
                >
                  <input
                    type="radio"
                    name="payment-method"
                    value="Kapıda Kredi Kartı"
                    checked={paymentMethod === 'Kapıda Kredi Kartı'}
                    onChange={() => setPaymentMethod('Kapıda Kredi Kartı')}
                    className="text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-credit-card text-brand-600"></i> Kapıda Kart
                  </span>
                </label>
              </div>
            </div>

            <div className="sm:col-span-4 bg-stone-50 rounded-xl px-3 py-2 border border-stone-200 flex sm:flex-col justify-between sm:justify-center items-center">
              <span className="text-stone-500 font-bold text-[10px] uppercase">Toplam</span>
              {discountAmount > 0 && (
                <span className="text-[10px] font-bold text-emerald-600 leading-tight">
                  İndirim: -₺{Number(discountAmount).toFixed(2)}
                </span>
              )}
              {!isOutOfRange && (
                <span className="text-[10px] font-bold text-emerald-600 leading-tight">
                  Teslimat: Ücretsiz
                </span>
              )}
              <span className="text-base font-black text-brand-600 leading-tight">₺{totalWithDelivery.toFixed(2)}</span>
            </div>
          </div>

          {/* Zorunlu Ön Bilgilendirme Formu & Mesafeli Satış Sözleşmesi Onayı + KVKK Linki */}
          <div className="rounded-2xl bg-stone-50 border border-stone-200/90 p-3 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedContracts}
                onChange={(e) => {
                  setAcceptedContracts(e.target.checked);
                  if (e.target.checked && errorMsg.includes('Mesafeli Satış Sözleşmesi')) {
                    setErrorMsg('');
                  }
                }}
                className="mt-0.5 w-4 h-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
              />
              <span className="text-[11.5px] text-stone-700 leading-relaxed">
                <button
                  type="button"
                  onClick={() => setContractPreviewTab('preinfo')}
                  className="font-extrabold text-brand-700 underline underline-offset-2 hover:text-brand-800 cursor-pointer"
                >
                  Ön Bilgilendirme Formu
                </button>{' '}
                ve{' '}
                <button
                  type="button"
                  onClick={() => setContractPreviewTab('distance')}
                  className="font-extrabold text-brand-700 underline underline-offset-2 hover:text-brand-800 cursor-pointer"
                >
                  Mesafeli Satış Sözleşmesi
                </button>
                &apos;ni (taze hazırlanan gıda ürünlerinde 14 günlük cayma hakkı istisnası dahil) okudum, onaylıyorum.{' '}
                <span className="text-rose-500 font-bold">*</span>
              </span>
            </label>

            <p className="text-[10.5px] text-stone-500 flex items-center gap-1.5 pl-6">
              <i className="fa-solid fa-shield-halved text-emerald-600 shrink-0"></i>
              <span>
                Kişisel verileriniz{' '}
                <a
                  href="/kvkk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-stone-700 underline underline-offset-2 hover:text-brand-600"
                >
                  6698 sayılı KVKK Aydınlatma Metni
                </a>{' '}
                kapsamında yalnızca sipariş teslimatı için işlenir.
              </span>
            </p>
          </div>

          {!restaurantStatus.isOpen && (
            <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2">
              <i className="fa-solid fa-moon text-rose-600 mt-0.5 shrink-0"></i>
              <span>
                Restoranımız şu an kapalıdır (Çalışma saatleri: <strong>10:00 &ndash; 03:00</strong>). Çalışma saatleri dışında sipariş kabul edilmemektedir.
              </span>
            </div>
          )}

          {isBelowMinOrder && !isOutOfRange && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
              <i className="fa-solid fa-circle-exclamation text-rose-600 shrink-0"></i>
              <span>
                {selectedNh.name} bölgesi için minimum sepet tutarı ₺{effectiveMinOrder.toLocaleString('tr-TR')}&apos;dir. Devam etmek için sepetinize <strong>₺{missingForMinOrder.toFixed(2)}</strong> daha ekleyin.
              </span>
            </div>
          )}

          <div className={`grid grid-cols-1 ${restaurantStatus.isOpen ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 pt-2 border-t border-stone-100`}>
            <button
              type="button"
              onClick={() => dispatch(closeCheckoutModal())}
              className="bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold py-3.5 rounded-2xl text-xs sm:text-sm transition-colors cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !restaurantStatus.isOpen || orderPause.paused || isOutOfRange || isBelowMinOrder || !acceptedContracts}
              className="bg-brand-500 hover:bg-brand-600 text-white font-bold py-3.5 rounded-2xl shadow-lg shadow-brand-500/20 text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <i className="fa-solid fa-spinner animate-spin"></i>
                  <span>İşleniyor...</span>
                </>
              ) : (
                <>
                  <i className={`fa-solid ${!restaurantStatus.isOpen ? 'fa-moon' : 'fa-check'}`}></i>
                  <span>
                    {!restaurantStatus.isOpen
                      ? 'Çalışma Saatleri Dışındayız'
                      : isBelowMinOrder
                        ? `Min. ₺${effectiveMinOrder.toFixed(0)} Şartı Gerekli`
                        : 'Siparişi Onayla'}
                  </span>
                </>
              )}
            </button>
            {restaurantStatus.isOpen && (
              <button
                type="button"
                disabled={isSubmitting || orderPause.paused || isOutOfRange || isBelowMinOrder || !acceptedContracts}
                onClick={(e) => handleSubmitOrder(e, true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 rounded-2xl shadow-md shadow-emerald-600/20 text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 active:scale-98"
              >
                <i className="fa-brands fa-whatsapp text-base"></i>
                <span>WhatsApp ile Ver</span>
              </button>
            )}
          </div>
        </form>

        {/* ÖN BİLGİLENDİRME FORMU & MESAFELİ SATIŞ SÖZLEŞMESİ AÇILIR PENCERESİ */}
        {contractPreviewTab && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setContractPreviewTab(null);
            }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-stone-950/75 backdrop-blur-xs"
          >
            <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[86vh] shadow-2xl border border-stone-200 flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <i className="fa-solid fa-file-contract text-brand-600"></i>
                  <h4 className="text-sm sm:text-base font-extrabold text-stone-900">
                    {contractPreviewTab === 'preinfo'
                      ? 'Ön Bilgilendirme Formu'
                      : 'Mesafeli Satış Sözleşmesi'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setContractPreviewTab(null)}
                  className="w-8 h-8 rounded-full bg-stone-200/70 hover:bg-stone-300 text-stone-700 flex items-center justify-center cursor-pointer"
                >
                  <i className="fa-solid fa-xmark text-sm"></i>
                </button>
              </div>

              <div className="flex gap-1.5 px-5 py-2.5 bg-white border-b border-stone-100">
                <button
                  type="button"
                  onClick={() => setContractPreviewTab('preinfo')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    contractPreviewTab === 'preinfo'
                      ? 'bg-brand-500 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  Ön Bilgilendirme Formu
                </button>
                <button
                  type="button"
                  onClick={() => setContractPreviewTab('distance')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    contractPreviewTab === 'distance'
                      ? 'bg-brand-500 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  Mesafeli Satış Sözleşmesi
                </button>
              </div>

              <div className="p-5 overflow-y-auto text-xs sm:text-[13px] text-stone-600 space-y-3 leading-relaxed">
                {contractPreviewTab === 'preinfo' ? (
                  <>
                    <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-1">
                      <p className="font-extrabold text-stone-900">1. Satıcı Bilgileri</p>
                      <p><strong>Unvan:</strong> {legalSellerInfo.businessTitle}</p>
                      <p><strong>Adres:</strong> {legalSellerInfo.address}</p>
                      <p><strong>Telefon:</strong> {legalSellerInfo.phone}</p>
                      <p><strong>E-Posta:</strong> {legalSellerInfo.email}</p>
                      {legalSellerInfo.taxNumber && (
                        <p><strong>Vergi Dairesi / No:</strong> {legalSellerInfo.taxOffice} — {legalSellerInfo.taxNumber}</p>
                      )}
                      {legalSellerInfo.mersisNumber && (
                        <p><strong>MERSİS No:</strong> {legalSellerInfo.mersisNumber}</p>
                      )}
                    </div>

                    <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-1.5">
                      <p className="font-extrabold text-stone-900">2. Sipariş Özeti (KDV Dahil)</p>
                      <ul className="space-y-1">
                        {items.map((it, idx) => (
                          <li key={idx} className="flex justify-between gap-2">
                            <span>{it.quantity}x {it.name}</span>
                            <strong className="text-stone-900">₺{(Number(it.price) * (it.quantity || 1)).toFixed(2)}</strong>
                          </li>
                        ))}
                      </ul>
                      <div className="pt-1.5 border-t border-stone-200 space-y-0.5">
                        {discountAmount > 0 && (
                          <p className="flex justify-between text-emerald-700 font-semibold">
                            <span>İndirim:</span>
                            <span>-₺{Number(discountAmount).toFixed(2)}</span>
                          </p>
                        )}
                        <p className="flex justify-between">
                          <span>Teslimat Ücreti:</span>
                          <strong className="text-emerald-700">Ücretsiz</strong>
                        </p>
                        <p className="flex justify-between text-stone-900 font-black">
                          <span>Vergiler Dahil Toplam Tutar:</span>
                          <span>₺{totalWithDelivery.toFixed(2)}</span>
                        </p>
                      </div>
                    </div>

                    <p>
                      <strong>3. Ödeme ve Teslimat:</strong> Seçilen ödeme yöntemi <strong>{paymentMethod}</strong> olup tahsilat teslimat anında kapıda gerçekleştirilir. Teslimat bölgesi <strong>{neighborhood}</strong> için tahmini teslimat süresi <strong>{selectedNh.estimate}</strong>&apos;dır.
                    </p>
                    <p>
                      <strong>4. Cayma Hakkı İstisnası:</strong> Mesafeli Sözleşmeler Yönetmeliği m.15/ç uyarınca çabuk bozulabilen taze gıda ürünlerinde hazırlığa başlandıktan sonra 14 günlük cayma hakkı uygulanmaz.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>MADDE 1 — TARAFLAR:</strong> İşbu sözleşme, satıcı <strong>{legalSellerInfo.businessTitle}</strong> ({legalSellerInfo.address}) ile alıcı <strong>{name.trim() || 'Müşteri'}</strong> ({neighborhood}{address.trim() ? ` — ${address.trim()}` : ''}) arasında elektronik ortamda kurulmuştur.
                    </p>
                    <p>
                      <strong>MADDE 2 — KONU:</strong> Alıcının internet sitesinden sipariş ettiği, vergiler dahil toplam <strong>₺{totalWithDelivery.toFixed(2)}</strong> tutarındaki taze gıda ürünlerinin hazırlanarak belirtilen adrese ücretsiz paket servisle teslim edilmesi ve ödemenin kapıda (<strong>{paymentMethod}</strong>) tahsil edilmesine ilişkin tarafların hak ve yükümlülüklerini düzenler.
                    </p>
                    <p>
                      <strong>MADDE 3 — TESLİMAT VE İPTAL:</strong> Sipariş, çalışma saatleri (10:00 &ndash; 03:00) içinde ortalama {selectedNh.estimate} sürede alıcının adresine teslim edilir. Mutfakta hazırlığa başlanmadan önce telefon veya WhatsApp hattından ücretsiz iptal yapılabilir.
                    </p>
                    <p>
                      <strong>MADDE 4 — CAYMA HAKKI İSTİSNASI (TAZE GIDA):</strong> 6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği&apos;nin 15/ç maddesi gereği çabuk bozulabilen veya son kullanma tarihi geçebilecek nitelikteki <strong>taze hazırlanan yiyecek/içecek siparişlerinde 14 günlük cayma hakkı kullanılamaz</strong>.
                    </p>
                    <p>
                      <strong>MADDE 5 — KUSURLU / EKSİK ÜRÜN VE YETKİLİ MERCİ:</strong> Eksik, yanlış veya kusurlu teslim edilen ürünlerde alıcı aynı gün iletişime geçerek ücretsiz değişim veya ücret iadesi talep edebilir. Uyuşmazlıklarda Torbalı / İzmir Tüketici Hakem Heyetleri yetkilidir.
                    </p>
                  </>
                )}
              </div>

              <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setContractPreviewTab(null)}
                  className="px-4 py-2 rounded-xl bg-stone-200/80 hover:bg-stone-300 text-stone-700 font-bold text-xs cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAcceptedContracts(true);
                    setContractPreviewTab(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-check"></i>
                  <span>Okudum, Onaylıyorum</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
