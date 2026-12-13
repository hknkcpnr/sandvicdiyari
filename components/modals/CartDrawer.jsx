'use client';

import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { toggleCart, openCheckoutModal, openAuthModal, showMessageModal } from '@/store/slices/uiSlice';
import { changeQuantity, removeItem, applyCoupon, removeCoupon, addToCart, VALID_COUPONS } from '@/store/slices/cartSlice';
import {
  getRestaurantStatus,
  extractBracketNeighborhood,
  findNeighborhoodByName,
  getEffectiveRegionMinAmount
} from '@/lib/openingHours';
import { resolveSauceImage, resolveExtraImage } from '@/lib/productOptionsDefaults';
import { DEFAULT_DELIVERY_SETTINGS, normalizeDeliverySettings } from '@/lib/deliveryPricing';

function extractCartItemSelections(item) {
  const rawDetails = typeof item?.details === 'string' ? item.details : '';
  const segments = rawDetails
    .split(' | ')
    .map((s) => s.trim())
    .filter(Boolean);

  // Çoklu menü özelleştirmesi (2, 3, 4 kişilik menülerde 1. Ürün / 2. Ürün / ...)
  const hasStructuredSlots =
    Array.isArray(item?.menuCustomizations) && item.menuCustomizations.length > 1;
  const hasPrefixedSegments = segments.some((seg) => /^\[\d+\.\s*(?:Menü|Ürün|Urun)\]/i.test(seg));

  if (hasStructuredSlots || hasPrefixedSegments) {
    const otherDetails = [];
    let menuSlots = [];

    if (hasStructuredSlots) {
      menuSlots = item.menuCustomizations
        .map((slot, idx) => ({
          label: String(slot.label || `${slot.menuIndex || idx + 1}. Ürün`).replace(/Menü$/i, 'Ürün'),
          removedIngredients: Array.isArray(slot.removedIngredients)
            ? slot.removedIngredients
            : [],
          sauces: Array.isArray(slot.sauces)
            ? slot.sauces.map((s) => ({
                id: s.id || s.name,
                name: s.name,
                count: Number(s.count) || 1,
                image: resolveSauceImage(s) || '',
              }))
            : [],
          extras: Array.isArray(slot.extras)
            ? slot.extras.map((e) => ({
                id: e.id || e.name,
                name: e.name,
                price: Number(e.price) || 0,
                image: resolveExtraImage(e) || '',
              }))
            : [],
          extraSauceFee: Number(slot.extraSauceFee) || 0,
        }))
        .filter(
          (slot) =>
            slot.removedIngredients.length > 0 ||
            slot.sauces.length > 0 ||
            slot.extras.length > 0
        );

      segments.forEach((seg) => {
        if (!/^\[\d+\.\s*(?:Menü|Ürün|Urun)\]/i.test(seg)) {
          otherDetails.push(seg);
        }
      });
    } else {
      const slotMap = new Map();
      segments.forEach((seg) => {
        const prefixMatch = seg.match(/^\[(\d+)\.\s*(?:Menü|Ürün|Urun)\]\s*(.+)$/i);
        if (!prefixMatch) {
          otherDetails.push(seg);
          return;
        }
        const label = `${prefixMatch[1]}. Ürün`;
        const rest = prefixMatch[2].trim();
        if (!slotMap.has(label)) {
          slotMap.set(label, {
            label,
            removedIngredients: [],
            sauces: [],
            extras: [],
            extraSauceFee: 0,
          });
        }
        const slot = slotMap.get(label);
        if (rest.startsWith('Çıkarılanlar:') || rest.startsWith('Çıkartılanlar:')) {
          const list = rest
            .slice(rest.indexOf(':') + 1)
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);
          slot.removedIngredients.push(...list);
        } else if (rest.startsWith('Soslar:')) {
          let body = rest.slice('Soslar:'.length).trim();
          const feeMatch = body.match(/\s*\((\+\d+x\s+Ekstra Sos:[^)]*)\)$/i);
          if (feeMatch) {
            body = body.slice(0, feeMatch.index).trim();
          }
          body
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
            .forEach((part) => {
              const countMatch = part.match(/^(.+?)\s*\((\d+)x\)$/i);
              const name = countMatch ? countMatch[1].trim() : part;
              const count = countMatch ? Math.max(1, parseInt(countMatch[2], 10) || 1) : 1;
              slot.sauces.push({
                id: name,
                name,
                count,
                image: resolveSauceImage({ name }) || '',
              });
            });
        } else if (rest.startsWith('Ekstralar:')) {
          rest
            .slice('Ekstralar:'.length)
            .split(',')
            .map((rawPart) => rawPart.trim())
            .filter(Boolean)
            .forEach((rawPart) => {
              const priceMatch = rawPart.match(
                /\(\+\s*(?:₺\s*)?(\d+(?:[.,]\d+)?)\s*(?:₺|TL)?\s*\)$/i
              );
              const parsedPrice = priceMatch
                ? parseFloat(priceMatch[1].replace(',', '.')) || 0
                : 0;
              const cleanName = priceMatch ? rawPart.slice(0, priceMatch.index).trim() : rawPart;
              slot.extras.push({
                id: cleanName,
                name: cleanName,
                price: parsedPrice,
                image: resolveExtraImage({ name: cleanName }) || '',
              });
            });
        }
      });
      menuSlots = Array.from(slotMap.values());
    }

    return { sauces: [], extras: [], otherDetails, menuSlots };
  }

  const hasStructuredSauces = Array.isArray(item?.selectedSauces) && item.selectedSauces.length > 0;
  const hasStructuredExtras = Array.isArray(item?.selectedExtras) && item.selectedExtras.length > 0;

  let sauces = hasStructuredSauces
    ? item.selectedSauces.map((s) => ({
        id: s.id || s.name,
        name: s.name,
        count: Number(s.count) || 1,
        image: resolveSauceImage(s) || '',
      }))
    : [];

  let extras = hasStructuredExtras
    ? item.selectedExtras.map((e) => ({
        id: e.id || e.name,
        name: e.name,
        price: Number(e.price) || 0,
        image: resolveExtraImage(e) || '',
      }))
    : [];

  const otherDetails = [];

  segments.forEach((seg) => {
    if (seg.startsWith('Soslar:')) {
      let body = seg.slice('Soslar:'.length).trim();
      const feeMatch = body.match(/\s*\((\+\d+x\s+Ekstra Sos:[^)]*)\)$/i);
      if (feeMatch) {
        otherDetails.push(feeMatch[1].trim());
        body = body.slice(0, feeMatch.index).trim();
      }
      if (!hasStructuredSauces && body) {
        body
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
          .forEach((part) => {
            const countMatch = part.match(/^(.+?)\s*\((\d+)x\)$/i);
            const name = countMatch ? countMatch[1].trim() : part;
            const count = countMatch ? Math.max(1, parseInt(countMatch[2], 10) || 1) : 1;
            sauces.push({
              id: name,
              name,
              count,
              image: resolveSauceImage({ name }) || '',
            });
          });
      }
    } else if (seg.startsWith('Ekstralar:')) {
      const body = seg.slice('Ekstralar:'.length).trim();
      if (!hasStructuredExtras && body) {
        body
          .split(',')
          .map((rawPart) => rawPart.trim())
          .filter(Boolean)
          .forEach((rawPart) => {
            const priceMatch = rawPart.match(/\(\+\s*(?:₺\s*)?(\d+(?:[.,]\d+)?)\s*(?:₺|TL)?\s*\)$/i);
            const parsedPrice = priceMatch ? parseFloat(priceMatch[1].replace(',', '.')) || 0 : 0;
            const cleanName = priceMatch ? rawPart.slice(0, priceMatch.index).trim() : rawPart;
            extras.push({
              id: cleanName,
              name: cleanName,
              price: parsedPrice,
              image: resolveExtraImage({ name: cleanName }) || '',
            });
          });
      }
    } else {
      otherDetails.push(seg);
    }
  });

  return { sauces, extras, otherDetails, menuSlots: [] };
}

const FALLBACK_CROSS_SELLS = [
  {
    id: 30,
    name: 'Porsiyon Patates Kızartması',
    price: 180,
    image: '/images/loaded_cheddar_fries.jpg',
    category: 'snack'
  },
  {
    id: 36,
    name: 'Büyük Ayran (300ml)',
    price: 40,
    image: 'https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&q=80&w=300',
    category: 'drink'
  },
  {
    id: 34,
    name: '1 Litre Pepsi',
    price: 100,
    image: 'https://images.unsplash.com/photo-1629203851122-3726ecdf080e?auto=format&fit=crop&q=80&w=300',
    category: 'drink'
  },
  {
    id: 32,
    name: "8'li Soğan Halkası",
    price: 180,
    image: 'https://images.unsplash.com/photo-1639024471283-03518883512d?auto=format&fit=crop&q=80&w=300',
    category: 'snack'
  }
];

export default function CartDrawer() {
  const dispatch = useDispatch();
  const { isCartOpen } = useSelector((state) => state.ui);
  const { items, totalCount, subtotal, discountAmount, grandTotal, coupon } = useSelector((state) => state.cart);
  const { currentUser } = useSelector((state) => state.auth);
  const allProducts = useSelector((state) => state.product.items);

  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [deliverySettings, setDeliverySettings] = useState(DEFAULT_DELIVERY_SETTINGS);
  const restaurantStatus = getRestaurantStatus();

  useEffect(() => {
    if (!isCartOpen) return;
    let cancelled = false;
    fetch('/api/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!cancelled && j?.success && j?.data) {
          setDeliverySettings(normalizeDeliverySettings(j.data));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isCartOpen]);

  if (!isCartOpen) return null;

  const userBracketRegion = extractBracketNeighborhood(currentUser?.address || '');
  const customRegionsList = deliverySettings?.customRegions || [];
  const userRegionObj = userBracketRegion
    ? findNeighborhoodByName(userBracketRegion, customRegionsList)
    : null;
  const userRegionMin = userRegionObj
    ? getEffectiveRegionMinAmount(
        userRegionObj.name,
        deliverySettings?.regionMinAmounts || {},
        customRegionsList
      )
    : null;
  const missingForUserRegion =
    typeof userRegionMin === 'number' && userRegionMin > 0 && grandTotal < userRegionMin
      ? Math.max(0, Number((userRegionMin - grandTotal).toFixed(2)))
      : 0;

  const liveCrossSells = (() => {
    const catalog = Array.isArray(allProducts) ? allProducts : [];
    if (catalog.length === 0) return FALLBACK_CROSS_SELLS;

    const preferredIds = [30, 36, 34, 32];
    const matched = preferredIds
      .map((id) => catalog.find((p) => Number(p.id) === id && p.isAvailable !== false))
      .filter(Boolean);

    if (matched.length < 4) {
      const matchedIds = new Set(matched.map((m) => m.id));
      for (const p of catalog) {
        if (matched.length >= 4) break;
        if (!matchedIds.has(p.id) && p.isAvailable !== false && (p.category === 'snack' || p.category === 'drink')) {
          matched.push(p);
          matchedIds.add(p.id);
        }
      }
    }

    return matched.length > 0 ? matched : FALLBACK_CROSS_SELLS;
  })();

  const handleApplyCoupon = (e) => {
    e.preventDefault();
    setCouponError('');
    const code = couponCodeInput.trim().toUpperCase();
    if (!code) return;

    if (!VALID_COUPONS[code]) {
      setCouponError('Geçersiz kupon kodu! (Deneyebileceğiniz kodlar: TORBALI10, GECEIKRAMI, SANDVIC)');
      return;
    }

    const c = VALID_COUPONS[code];
    if (subtotal < c.minSubtotal) {
      setCouponError(`Bu kupon için sepet tutarınız en az ₺${c.minSubtotal} olmalıdır.`);
      return;
    }

    dispatch(applyCoupon(code));
    setCouponCodeInput('');
    dispatch(
      showMessageModal({
        title: 'Kupon Uygulandı! 🎉',
        text: `"${code}" kuponu ile ${c.label} başarıyla uygulandı.`,
        type: 'success',
      })
    );
  };

  const handleQuickAdd = (item) => {
    dispatch(
      addToCart({
        product: item,
        sauces: {},
        extras: [],
        note: '',
        drink: null
      })
    );
  };

  return (
    <div id="cart-drawer" className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-stone-900/60 backdrop-blur-sm transition-opacity"
        onClick={() => dispatch(toggleCart())}
      ></div>

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="p-6 bg-stone-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-brand-500 rounded-xl flex items-center justify-center">
                <i className="fa-solid fa-bag-shopping text-white"></i>
              </div>
              <div>
                <h3 className="font-bold text-lg leading-tight">Alışveriş Sepetim</h3>
                <span id="cart-item-count" className="text-xs text-stone-400">
                  {totalCount} ürün
                </span>
              </div>
            </div>
            <button
              onClick={() => dispatch(toggleCart())}
              className="w-9 h-9 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-xmark text-lg"></i>
            </button>
          </div>

          {/* Items Container */}
          <div
            id="cart-items-container"
            className="flex-1 overflow-y-auto p-6 space-y-4 divide-y divide-stone-100"
          >
            {items.length === 0 ? (
              <div className="text-center py-16 space-y-3">
                <div className="w-16 h-16 bg-stone-100 text-stone-400 rounded-full flex items-center justify-center text-2xl mx-auto">
                  <i className="fa-solid fa-basket-shopping"></i>
                </div>
                <h4 className="font-bold text-stone-800 text-base">Sepetiniz Boş</h4>
                <p className="text-stone-400 text-xs">
                  Lezzetli sandviçlerimizden hemen eklemeye başlayın.
                </p>
              </div>
            ) : (
              <>
                {items.map((item) => {
                  const { sauces, extras, otherDetails, menuSlots } = extractCartItemSelections(item);
                  return (
                    <div key={item.cartKey} className="flex items-start gap-4 py-4 first:pt-0 last:pb-0">
                      <img
                        src={item.image}
                        alt={item.name}
                        className="w-16 h-16 rounded-2xl object-cover bg-stone-100 border border-stone-200 shrink-0"
                        onError={(e) => {
                          e.currentTarget.src =
                            'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=200';
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <h5 className="font-bold text-sm text-stone-900 truncate">{item.name}</h5>
                        <span className="text-xs font-semibold text-brand-600 block mt-0.5">
                          ₺{Number(item.price || 0).toFixed(2)}
                        </span>
                        {menuSlots.length > 0 && (
                          <div className="mt-1.5 space-y-1.5">
                            {menuSlots.map((slot, slotIdx) => (
                              <div
                                key={`${slot.label}-${slotIdx}`}
                                className="rounded-xl bg-stone-50 border border-stone-200/80 p-1.5 space-y-1"
                              >
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[9px] font-black uppercase tracking-wide bg-amber-500 text-white px-1.5 py-0.5 rounded-md leading-none">
                                    {slot.label}
                                  </span>
                                  {slot.removedIngredients.length > 0 && (
                                    <span className="text-[10px] font-semibold text-rose-700 bg-rose-50 border border-rose-200/80 px-1.5 py-0.5 rounded-md leading-tight">
                                      Çıkarılan: {slot.removedIngredients.join(', ')}
                                    </span>
                                  )}
                                </div>
                                {(slot.sauces.length > 0 || slot.extras.length > 0) && (
                                  <div className="flex flex-wrap gap-1">
                                    {slot.sauces.map((s, sIdx) => (
                                      <span
                                        key={`${s.id || s.name}-${sIdx}`}
                                        className="inline-flex items-center gap-1 bg-amber-50/90 border border-amber-200/80 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 leading-none"
                                      >
                                        <span>{s.name}</span>
                                        <span className="text-[9px] font-extrabold text-amber-700">
                                          {s.count}x
                                        </span>
                                      </span>
                                    ))}
                                    {slot.extras.map((ex, exIdx) => (
                                      <span
                                        key={`${ex.id || ex.name}-${exIdx}`}
                                        className="inline-flex items-center gap-1 bg-emerald-50/90 border border-emerald-200/80 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 leading-none"
                                      >
                                        <span>{ex.name}</span>
                                        {ex.price > 0 && (
                                          <span className="text-[9px] font-extrabold text-emerald-700">
                                            +₺{ex.price}
                                          </span>
                                        )}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        {otherDetails.length > 0 && (
                          <p className="text-[10px] text-stone-500 mt-1 leading-relaxed bg-stone-50 p-1.5 rounded-lg border border-stone-100">
                            {otherDetails.join(' | ')}
                          </p>
                        )}
                        {sauces.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {sauces.map((s, sIdx) => (
                              <span
                                key={`${s.id || s.name}-${sIdx}`}
                                className="inline-flex items-center gap-1 bg-amber-50/80 border border-amber-200/80 rounded-lg pl-0.5 pr-1.5 py-0.5"
                              >
                                {s.image ? (
                                  <img
                                    src={s.image}
                                    alt={s.name}
                                    className="w-5 h-5 rounded-md object-cover border border-amber-200/60 bg-white shrink-0"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                  />
                                ) : (
                                  <span className="w-4 h-4 rounded bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                    <i className="fa-solid fa-droplet text-[8px]"></i>
                                  </span>
                                )}
                                <span className="text-[10px] font-semibold text-stone-700 leading-none">
                                  {s.name}
                                </span>
                                <span className="text-[9px] font-extrabold text-amber-700 bg-amber-100/90 px-1 py-0.5 rounded">
                                  {s.count}x
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                        {extras.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {extras.map((ex, exIdx) => (
                              <span
                                key={`${ex.id || ex.name}-${exIdx}`}
                                className="inline-flex items-center gap-1 bg-emerald-50/80 border border-emerald-200/80 rounded-lg pl-0.5 pr-1.5 py-0.5"
                              >
                                {ex.image ? (
                                  <img
                                    src={ex.image}
                                    alt={ex.name}
                                    className="w-5 h-5 rounded-md object-cover border border-emerald-200/60 bg-white shrink-0"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                  />
                                ) : (
                                  <span className="w-4 h-4 rounded bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                    <i className="fa-solid fa-plus text-[8px]"></i>
                                  </span>
                                )}
                                <span className="text-[10px] font-semibold text-stone-700 leading-none">
                                  {ex.name}
                                </span>
                                {ex.price > 0 && (
                                  <span className="text-[9px] font-extrabold text-emerald-700">
                                    +₺{ex.price}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() =>
                              dispatch(changeQuantity({ cartKey: item.cartKey, delta: -1 }))
                            }
                            className="w-7 h-7 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                          >
                            <i className="fa-solid fa-minus"></i>
                          </button>
                          <span className="text-xs font-bold text-stone-800 w-5 text-center">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() =>
                              dispatch(changeQuantity({ cartKey: item.cartKey, delta: 1 }))
                            }
                            className="w-7 h-7 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                          >
                            <i className="fa-solid fa-plus"></i>
                          </button>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-extrabold text-sm text-stone-900 block">
                          ₺{(Number(item.price || 0) * Number(item.quantity || 1)).toFixed(2)}
                        </span>
                        <button
                          onClick={() => dispatch(removeItem({ cartKey: item.cartKey }))}
                          className="text-stone-400 hover:text-red-500 text-xs mt-2 transition-colors cursor-pointer"
                        >
                          <i className="fa-solid fa-trash-can"></i> Kaldır
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Akıllı Çapraz Satış (Cross-Sell Önerileri) */}
                <div className="pt-4 border-t border-stone-100 space-y-2.5">
                  <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-wand-magic-sparkles text-amber-500"></i>
                    <span>Yanına Çok İyi Gider:</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {liveCrossSells.map((cs) => (
                      <div
                        key={cs.id}
                        className="bg-stone-50 border border-stone-200/80 rounded-2xl p-2.5 flex items-center justify-between gap-2 hover:border-brand-300 transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold text-stone-800 block truncate">
                            {cs.name}
                          </span>
                          <span className="text-[10px] text-brand-600 font-extrabold">
                            +₺{Number(cs.price || 0)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(cs)}
                          className="bg-white hover:bg-brand-500 hover:text-white text-stone-700 border border-stone-200 text-[10px] font-bold px-2.5 py-1.5 rounded-xl transition-all shrink-0 cursor-pointer shadow-xs active:scale-95"
                          title="Sepete Ekle"
                        >
                          + Ekle
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kupon Kodu Bölümü */}
                <div className="pt-4 border-t border-stone-100 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-stone-700">İndirim Kuponu</span>
                    <span className="text-[10px] text-stone-400">Örn: TORBALI10</span>
                  </div>

                  {coupon ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-emerald-800 font-bold">
                        <i className="fa-solid fa-tag text-emerald-600"></i>
                        <span>{coupon.label} (-₺{discountAmount.toFixed(2)})</span>
                      </div>
                      <button
                        onClick={() => dispatch(removeCoupon())}
                        className="text-stone-400 hover:text-rose-600 text-xs font-semibold cursor-pointer"
                        title="Kuponu Kaldır"
                      >
                        Kaldır
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCoupon} className="flex gap-2">
                      <input
                        type="text"
                        value={couponCodeInput}
                        onChange={(e) => setCouponCodeInput(e.target.value)}
                        placeholder="Kupon Kodunuz"
                        className="flex-1 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-xs font-medium uppercase text-stone-800 focus:outline-none focus:border-brand-500"
                      />
                      <button
                        type="submit"
                        className="bg-stone-900 hover:bg-black text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors cursor-pointer"
                      >
                        Uygula
                      </button>
                    </form>
                  )}

                  {couponError && (
                    <p className="text-[11px] text-rose-600 font-medium">{couponError}</p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="p-5 sm:p-6 bg-stone-50 border-t border-stone-200 space-y-3.5">
            {/* Kapalı Saat Uyarısı */}
            {!restaurantStatus.isOpen && items.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3 text-xs flex items-start gap-2.5">
                <i className="fa-solid fa-moon text-amber-600 text-sm mt-0.5 shrink-0"></i>
                <div className="leading-snug">
                  <span className="font-bold block">Şu An Kapalıyız (Açılış: 10:00)</span>
                  <span className="text-[11px] text-amber-800">
                    Siparişinizi tamamlayabilirsiniz; sabah saat 10:00'da fırından taptaze çıkarak ilk sırada teslim edilecektir.
                  </span>
                </div>
              </div>
            )}

            {/* Bölgesel Minimum Sepet Tutarı Bilgilendirmesi */}
            {items.length > 0 && userRegionObj && userRegionMin > 0 && grandTotal < userRegionMin && (
              <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2 font-bold text-amber-950">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <i className="fa-solid fa-basket-shopping text-amber-600 shrink-0"></i>
                    <span className="truncate">{userRegionObj.name} Min. Sepet: ₺{userRegionMin.toLocaleString('tr-TR')}</span>
                  </span>
                  <span className="text-rose-600 shrink-0">Kalan: ₺{missingForUserRegion.toFixed(2)}</span>
                </div>
                <div className="w-full bg-amber-200/80 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (grandTotal / userRegionMin) * 100)}%` }}
                  />
                </div>
                <p className="text-[10px] text-amber-900 leading-tight">
                  Teslimat ücretsizdir. Kayıtlı bölgeniz için sepetinize ₺{missingForUserRegion.toFixed(2)} tutarında ürün daha ekleyebilir veya devam ederek farklı teslimat bölgesi seçebilirsiniz.
                </p>
              </div>
            )}

            {items.length > 0 && userRegionObj && (userRegionMin === 0 || grandTotal >= userRegionMin) && (
              <div className="bg-emerald-50/85 border border-emerald-200/80 rounded-xl px-3 py-2 text-[11px] font-bold text-emerald-800 flex items-center gap-2">
                <i className="fa-solid fa-circle-check text-emerald-600 shrink-0"></i>
                <span>
                  {userRegionMin === 0
                    ? `${userRegionObj.name} bölgesi için teslimat ücretsiz • Sepet alt limiti yok.`
                    : `${userRegionObj.name} minimum sepet tutarı (₺${userRegionMin.toLocaleString('tr-TR')}) karşılandı.`}
                </span>
              </div>
            )}

            <div className="space-y-1.5 text-xs text-stone-600">
              <div className="flex justify-between">
                <span>Ara Toplam</span>
                <span id="cart-subtotal" className="font-semibold text-stone-800">
                  ₺{subtotal.toFixed(2)}
                </span>
              </div>

              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Kupon İndirimi</span>
                  <span>-₺{discountAmount.toFixed(2)}</span>
                </div>
              )}

              <div className="space-y-0.5">
                <div className="flex justify-between">
                  <span>Paket Servis Ücreti</span>
                  <span className="text-emerald-600 font-bold">Ücretsiz</span>
                </div>
                {!userRegionObj && (
                  <p className="text-[10px] text-stone-500 text-right leading-snug">
                    Ek teslimat ücreti yoktur; minimum sepet tutarı teslimat bölgesine göre belirlenir.
                  </p>
                )}
              </div>

              <div className="flex justify-between text-base font-extrabold text-stone-900 pt-2 border-t border-stone-200">
                <span>Toplam Tutar</span>
                <span id="cart-grand-total" className="text-brand-600">
                  ₺{grandTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Hızlı Sipariş / Misafir Seçeneği Bilgilendirmesi */}
            {items.length > 0 && !currentUser && (
              <div className="bg-emerald-50 border border-emerald-200/90 rounded-2xl p-3 text-xs flex items-start gap-2.5">
                <i className="fa-solid fa-bolt text-emerald-600 text-sm mt-0.5 shrink-0"></i>
                <div className="leading-snug text-emerald-950">
                  <span className="font-bold block">Hızlı Sipariş İmkanı</span>
                  <span className="text-[11px] text-emerald-800">
                    Devam ettiğinizde ister <strong>Misafir Olarak Devam Et</strong> butonuna basıp hızlıca sipariş verebilir, ister <strong>Giriş Yap</strong>abilirsiniz.
                  </span>
                </div>
              </div>
            )}

            <button
              onClick={() => {
                dispatch(openCheckoutModal());
              }}
              id="checkout-btn"
              disabled={items.length === 0}
              className={`w-full font-bold py-3.5 rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${
                items.length === 0
                  ? 'bg-stone-300 text-stone-500 cursor-not-allowed shadow-none'
                  : 'bg-brand-500 hover:bg-brand-600 text-white shadow-brand-500/20'
              }`}
            >
              <span>
                {items.length === 0
                  ? 'Sepetiniz Boş'
                  : !restaurantStatus.isOpen
                  ? '10:00 İçin Siparişi Tamamla'
                  : 'Siparişi Tamamla'}
              </span>
              <i className="fa-solid fa-arrow-right"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
