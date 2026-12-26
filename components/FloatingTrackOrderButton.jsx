'use client';

import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { formatTurkishPhoneInput } from '@/lib/phoneUtils';

const TRACK_STEPS = [
  { label: 'Alındı', icon: 'fa-solid fa-receipt' },
  { label: 'Hazırlanıyor', icon: 'fa-solid fa-fire-burner' },
  { label: 'Yolda', icon: 'fa-solid fa-motorcycle' },
  { label: 'Teslim Edildi', icon: 'fa-solid fa-check' }
];

function getOrderStepIndex(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('iptal')) return -1;
  if (s.includes('teslim') || s.includes('tamamland')) return 3;
  if (s.includes('yolda') || s.includes('kurye') || s.includes('hazır')) return 2;
  if (s.includes('hazırlan') || s.includes('mutfak')) return 1;
  return 0;
}

export default function FloatingTrackOrderButton() {
  const { isCartOpen, isTrackOrderModalOpen } = useSelector((state) => state.ui || {});
  const [isOpen, setIsOpen] = useState(false);

  const [orderNo, setOrderNo] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [foundOrder, setFoundOrder] = useState(null);

  const containerRef = useRef(null);
  const orderInputRef = useRef(null);

  // Dışarıya tıklandığında veya ESC'ye basıldığında açılır paneli kapat
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Panel açıldığında sipariş no alanına odaklan
  useEffect(() => {
    if (isOpen && !foundOrder) {
      const timer = setTimeout(() => {
        orderInputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, foundOrder]);

  // Sepet veya mobil takip modalı açıldığında açılır paneli kapat (buton navbar'da sabit kalsın)
  useEffect(() => {
    if (isCartOpen || isTrackOrderModalOpen) {
      setIsOpen(false);
    }
  }, [isCartOpen, isTrackOrderModalOpen]);

  const handleSearch = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setFoundOrder(null);

    const cleanOrderNo = orderNo.trim().toUpperCase().replace(/^#/, '');
    const cleanPhone = phone.replace(/\D/g, '');

    if (!cleanOrderNo) {
      setErrorMsg('Lütfen sipariş numaranızı girin (Örn: HK-1).');
      return;
    }

    if (cleanPhone.length < 10) {
      setErrorMsg('Lütfen siparişte kullandığınız telefon numarasını girin (Örn: 0532 123 45 67).');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNo: cleanOrderNo,
          phone: cleanPhone
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || 'Bu bilgilerle eşleşen bir sipariş bulunamadı.');
      }

      setFoundOrder(json.data);
    } catch (err) {
      setErrorMsg(err.message || 'Sipariş sorgulanamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handlePinToLiveTracker = () => {
    if (!foundOrder) return;
    try {
      localStorage.setItem('sd_last_order', JSON.stringify(foundOrder));
      window.dispatchEvent(new Event('sd_order_created'));
    } catch {}
    setIsOpen(false);
  };

  const handleReset = () => {
    setFoundOrder(null);
    setErrorMsg('');
    setOrderNo('');
    setPhone('');
  };

  return (
    <div ref={containerRef} className="hidden md:block relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`group relative flex items-center gap-1.5 h-10 sm:h-11 px-2.5 rounded-2xl border transition-all duration-300 cursor-pointer active:scale-95 ${
          isOpen
            ? 'bg-amber-50 border-amber-400 shadow-md shadow-amber-500/20 ring-2 ring-amber-400/25'
            : 'bg-amber-50/70 hover:bg-amber-50 border-amber-200/90 hover:border-amber-300 shadow-2xs hover:shadow-md hover:shadow-amber-500/15 hover:-translate-y-0.5'
        }`}
        title="Canlı Sipariş Takibi"
        aria-label="Canlı Sipariş Takibi"
        aria-expanded={isOpen}
      >
        {/* Canlı radar halkalı konum ikonu */}
        <span className="relative w-7 h-7 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm flex items-center justify-center shrink-0">
          {!isOpen && (
            <span
              className="pointer-events-none absolute inset-0 rounded-xl bg-amber-400/55 animate-ping"
              style={{ animationDuration: '2.4s' }}
              aria-hidden="true"
            />
          )}
          <i className="fa-solid fa-location-dot text-xs relative z-10 transition-transform duration-300 group-hover:scale-110 group-hover:-translate-y-0.5"></i>
        </span>

        {/* Açılır yön oku */}
        <i
          className={`fa-solid fa-chevron-down text-[10px] transition-transform duration-300 ${
            isOpen ? 'rotate-180 text-amber-700' : 'text-amber-600/80 group-hover:text-amber-700'
          }`}
        ></i>

        {/* Hover ipucu etiketi (panel kapalıyken aşağıdan zarifçe belirir, layout kaydırmaz) */}
        {!isOpen && (
          <span className="pointer-events-none absolute right-0 top-[calc(100%+8px)] px-2.5 py-1 rounded-lg bg-stone-900 text-white text-[10.5px] font-bold whitespace-nowrap shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 z-40">
            Sipariş Takibi
          </span>
        )}
      </button>

      {/* MASAÜSTÜ AŞAĞI AÇILIR SİPARİŞ TAKİP PANELİ (DROPDOWN) */}
      {isOpen && (
        <div
          style={{ backgroundColor: '#ffffff' }}
          className="absolute right-0 mt-2.5 w-[370px] lg:w-[400px] max-h-[calc(100vh-104px)] overflow-y-auto no-scrollbar bg-white rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.22)] ring-1 ring-stone-900/5 border border-stone-200 z-50 animate-dropdown origin-top-right"
        >
          {/* Üst Başlık */}
          <div className="px-4 py-3.5 bg-gradient-to-br from-amber-50 via-white to-orange-50/70 border-b border-stone-100 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center text-sm shadow-xs shrink-0">
                <i className="fa-solid fa-location-dot"></i>
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-stone-900 leading-tight truncate">
                  Canlı Sipariş Takibi
                </h3>
                <p className="text-[11px] text-stone-500 truncate mt-0.5">
                  Misafir veya üye siparişinizi anlık sorgulayın
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Paneli Kapat"
              className="w-7 h-7 rounded-lg bg-white hover:bg-stone-100 border border-stone-200 text-stone-500 hover:text-stone-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <i className="fa-solid fa-xmark text-xs"></i>
            </button>
          </div>

          <div className="p-4 space-y-3.5 bg-[#faf9f6]">
            {/* Sorgulama Formu */}
            <form onSubmit={handleSearch} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">
                    Sipariş No <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <i className="fa-solid fa-receipt absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 text-[11px]"></i>
                    <input
                      ref={orderInputRef}
                      type="text"
                      value={orderNo}
                      onChange={(e) => setOrderNo(e.target.value)}
                      placeholder="Örn: HK-1"
                      className="w-full bg-white border border-stone-200 rounded-xl pl-7 pr-2.5 py-2 text-xs font-bold text-stone-800 uppercase placeholder:normal-case placeholder:font-normal focus:outline-none focus:border-amber-500 focus:ring-3 focus:ring-amber-500/15 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-stone-600 uppercase tracking-wider mb-1">
                    Telefon <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <i className="fa-solid fa-phone absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400 text-[11px]"></i>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(formatTurkishPhoneInput(e.target.value))}
                      placeholder="0532 123 45 67"
                      maxLength={14}
                      className="w-full bg-white border border-stone-200 rounded-xl pl-7 pr-2.5 py-2 text-xs font-bold text-stone-800 placeholder:font-normal focus:outline-none focus:border-amber-500 focus:ring-3 focus:ring-amber-500/15 transition-all"
                    />
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-start gap-2 leading-snug">
                  <i className="fa-solid fa-circle-exclamation mt-0.5 text-rose-500 shrink-0"></i>
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-stone-950 font-extrabold py-2.5 px-4 rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm shadow-amber-500/20 active:scale-[0.99] disabled:opacity-50"
              >
                <i className={`fa-solid ${loading ? 'fa-spinner animate-spin' : 'fa-magnifying-glass'}`}></i>
                <span>{loading ? 'Sorgulanıyor...' : 'Siparişimi Sorgula'}</span>
              </button>
            </form>

            {/* Boş Durum Bilgi Şeridi */}
            {!foundOrder && (
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-white border border-stone-200/80 rounded-xl px-2 py-2 text-center">
                  <i className="fa-solid fa-bolt text-amber-500 text-xs block mb-1"></i>
                  <span className="text-[10px] font-bold text-stone-700 block leading-tight">Anlık Durum</span>
                </div>
                <div className="bg-white border border-stone-200/80 rounded-xl px-2 py-2 text-center">
                  <i className="fa-solid fa-motorcycle text-orange-500 text-xs block mb-1"></i>
                  <span className="text-[10px] font-bold text-stone-700 block leading-tight">Kurye Takibi</span>
                </div>
                <div className="bg-white border border-stone-200/80 rounded-xl px-2 py-2 text-center">
                  <i className="fa-solid fa-user-check text-emerald-600 text-xs block mb-1"></i>
                  <span className="text-[10px] font-bold text-stone-700 block leading-tight">Üye &amp; Misafir</span>
                </div>
              </div>
            )}

            {/* Sorgulama Sonucu */}
            {foundOrder && (() => {
              const stepIdx = getOrderStepIndex(foundOrder.status);
              const isCancelled = stepIdx === -1;
              const formattedDate = foundOrder.createdAt
                ? new Date(foundOrder.createdAt).toLocaleString('tr-TR', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit'
                  })
                : null;
              const statusTone =
                foundOrder.status === 'Teslim Edildi'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : foundOrder.status === 'İptal Edildi'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : foundOrder.status === 'Yolda'
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';
              const dotTone =
                foundOrder.status === 'Teslim Edildi'
                  ? 'bg-emerald-500'
                  : foundOrder.status === 'İptal Edildi'
                  ? 'bg-rose-500'
                  : foundOrder.status === 'Yolda'
                  ? 'bg-indigo-500 animate-pulse'
                  : 'bg-amber-500 animate-pulse';

              return (
                <div className="rounded-xl bg-white border border-stone-200/90 shadow-xs overflow-hidden animate-in fade-in duration-200">
                  {/* Üst Bar: Sipariş No + Tarih + Durum */}
                  <div className="px-3.5 py-2.5 bg-stone-50/80 border-b border-stone-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-extrabold text-xs text-stone-900">
                        #{foundOrder.orderNumber || foundOrder.id}
                      </span>
                      {formattedDate && (
                        <span className="text-[10px] text-stone-400 font-medium truncate">
                          &bull; {formattedDate}
                        </span>
                      )}
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shrink-0 ${statusTone}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${dotTone}`}></span>
                      <span>{foundOrder.status || 'Alındı'}</span>
                    </span>
                  </div>

                  <div className="p-3 space-y-2.5">
                    {/* Aşama Çubuğu */}
                    {isCancelled ? (
                      <div className="px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-2">
                        <i className="fa-solid fa-ban"></i>
                        <span>Bu sipariş iptal edilmiştir.</span>
                      </div>
                    ) : (
                      <div className="bg-stone-50/80 border border-stone-200/70 rounded-xl px-2 py-2">
                        <div className="grid grid-cols-4 gap-1">
                          {TRACK_STEPS.map((st, idx) => {
                            const completed = idx <= stepIdx;
                            const current = idx === stepIdx;
                            return (
                              <div key={st.label} className="flex flex-col items-center text-center">
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] border transition-all ${
                                    completed
                                      ? idx === 3
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : current
                                        ? 'bg-amber-500 text-stone-950 border-amber-500 ring-3 ring-amber-500/15'
                                        : 'bg-emerald-500 text-white border-emerald-500'
                                      : 'bg-white text-stone-400 border-stone-200'
                                  }`}
                                >
                                  <i className={st.icon}></i>
                                </div>
                                <span
                                  className={`text-[9.5px] mt-1 font-semibold truncate max-w-full ${
                                    completed ? 'text-stone-900' : 'text-stone-400'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 3 Sütun Özet */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="bg-stone-50/80 border border-stone-200/70 rounded-lg px-2 py-1.5 min-w-0">
                        <span className="text-[9px] font-semibold text-stone-400 uppercase block">Müşteri</span>
                        <strong className="text-[11px] font-bold text-stone-800 truncate block mt-0.5">
                          {foundOrder.customerName}
                        </strong>
                      </div>
                      <div className="bg-stone-50/80 border border-stone-200/70 rounded-lg px-2 py-1.5 min-w-0">
                        <span className="text-[9px] font-semibold text-stone-400 uppercase block">Ödeme</span>
                        <strong className="text-[11px] font-semibold text-stone-700 truncate block mt-0.5">
                          {foundOrder.paymentMethod || 'Kapıda'}
                        </strong>
                      </div>
                      <div className="bg-stone-50/80 border border-stone-200/70 rounded-lg px-2 py-1.5 min-w-0 text-right">
                        <span className="text-[9px] font-semibold text-stone-400 uppercase block">Toplam</span>
                        <strong className="text-[11px] font-extrabold text-emerald-700 block mt-0.5">
                          ₺{Number(foundOrder.total || 0).toFixed(2)}
                        </strong>
                      </div>
                    </div>

                    {foundOrder.courierEta && (
                      <div className="flex items-center justify-between text-[11px] text-indigo-700 bg-indigo-50/90 border border-indigo-200/80 px-2.5 py-1.5 rounded-lg font-bold">
                        <span className="flex items-center gap-1.5">
                          <i className="fa-solid fa-clock"></i>
                          <span>Tahmini Varış</span>
                        </span>
                        <span>{foundOrder.courierEta}</span>
                      </div>
                    )}

                    {/* Sipariş İçeriği */}
                    {Array.isArray(foundOrder.items) && foundOrder.items.length > 0 && (
                      <div className="bg-stone-50/70 border border-stone-200/70 rounded-lg p-2.5 space-y-1.5">
                        <span className="text-[9.5px] font-bold text-stone-400 uppercase tracking-wider block">
                          Sipariş İçeriği
                        </span>
                        <ul className="space-y-1 divide-y divide-stone-200/60 max-h-28 overflow-y-auto no-scrollbar">
                          {foundOrder.items.map((it, idx) => (
                            <li key={idx} className="flex items-center justify-between gap-2 pt-1 first:pt-0 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-bold text-[9.5px] shrink-0">
                                  {it.quantity}x
                                </span>
                                <span className="text-stone-700 font-medium truncate">{it.name}</span>
                              </div>
                              <span className="font-bold text-stone-800 shrink-0">
                                ₺{(Number(it.price) * (it.quantity || 1)).toFixed(2)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Alt Aksiyonlar */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handlePinToLiveTracker}
                        className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold py-2 px-3 rounded-xl text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <i className="fa-solid fa-satellite-dish animate-pulse"></i>
                        <span>Canlı Takibe Sabitle</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-2.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 font-bold text-[11px] transition-colors cursor-pointer shrink-0"
                        title="Yeni Sorgulama"
                      >
                        Temizle
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
