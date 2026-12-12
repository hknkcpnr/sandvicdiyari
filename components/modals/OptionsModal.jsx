'use client';

import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  closeOptionsModal,
  openAuthModal,
  adjustSauceCount,
  showMessageModal
} from '@/store/slices/uiSlice';
import { addToCart } from '@/store/slices/cartSlice';
import {
  DEFAULT_PRODUCT_OPTIONS,
  DEFAULT_MENU_DRINK_GROUPS,
  resolveSauceImage,
  resolveExtraImage,
  getMenuSizeTier,
  normalizeMenuDrinkGroups,
  normalizeProductMenuDrinks,
  getEffectiveMenuDrinks,
} from '@/lib/productOptionsDefaults';
import {
  getBrowserCache,
  invalidateBrowserCache,
  isBrowserCacheStale,
  fetchWithBrowserCache,
  CACHE_TTL_LONG
} from '@/lib/browserDataCache';

function extractProductIngredients(product) {
  if (!product) return [];
  if (Array.isArray(product.ingredients) && product.ingredients.length > 0) {
    return product.ingredients.map((s) => String(s).trim()).filter(Boolean);
  }
  if (
    Array.isArray(product.options) &&
    product.options.length > 0 &&
    product.options.every((s) => typeof s === 'string')
  ) {
    return product.options.map((s) => String(s).trim()).filter(Boolean);
  }
  const nameLower = String(product.name || '').toLocaleLowerCase('tr-TR');
  const rawDesc = String(product.description || product.desc || '').trim();
  const descLower = rawDesc.toLocaleLowerCase('tr-TR');

  // Menü ürünlerinde açıklama sadece "Maxi Karışık Sandviç + Patates + İçecek" şeklindeyse
  // sandviçin içindekilerini de çıkarılabilir etiket olarak sun
  if (
    (nameLower.includes('maxi karışık') || descLower.includes('maxi karışık')) &&
    !descLower.includes('sosis') &&
    !descLower.includes('sucuk')
  ) {
    return ['Sosis', 'Salam', 'Sucuk', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Kornişon turşu'];
  }

  if (!rawDesc) {
    if (product.category === 'sandwich' || product.category === 'menu') {
      return ['Sosis', 'Sucuk', 'Kaşar', 'Domates', 'Turşu', 'Ketçap', 'Mayonez'];
    }
    return [];
  }

  const cleaned = rawDesc
    .replace(/\.+$/, '')
    .replace(/^.*ekmeğinde\s+/i, '')
    .replace(/\s+ziyafeti$/i, '');
  return cleaned
    .split(/(?:,|\+|\s+ve\s+)/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.length <= 60)
    .map((p) => p.charAt(0).toLocaleUpperCase('tr-TR') + p.slice(1));
}

function isMenuDrinkIngredientLabel(label) {
  const lower = String(label || '').toLocaleLowerCase('tr-TR').trim();
  if (!lower) return false;
  if (
    /(sandviç|sandvic|patates|burger|tost|dürüm|durum|kumru|köfte|kofte|sosis|sucuk|salam|kaşar|kasar|ekmek|sos|turşu|tursu|domates|ketçap|ketcap|mayonez)/i.test(
      lower
    )
  ) {
    return false;
  }
  return /(içecek|icecek|kola|cola|pepsi|fanta|sprite|ayran|şalgam|salgam|soda|gazoz|meyve suyu|limonata|soğuk çay|ice tea|\bsu\b|\blt\b|\blitre\b)/i.test(
    lower
  );
}

function formatTrPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0,00';
  return num.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatShortPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num)
    ? String(num)
    : num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function resolveMenuDrinkImage(drinkName, drinkProducts = []) {
  const lower = String(drinkName || '').toLocaleLowerCase('tr-TR');
  if (!lower) return '';

  const findMatch = (keywords) =>
    (drinkProducts || []).find((p) => {
      const pName = String(p?.name || '').toLocaleLowerCase('tr-TR');
      return p?.image && keywords.some((kw) => pName.includes(kw));
    })?.image;

  if (lower.includes('ayran')) {
    return (
      findMatch(['ayran']) ||
      'https://images.unsplash.com/photo-1571212515416-fef01fc43637?auto=format&fit=crop&q=80&w=400'
    );
  }
  if (lower.includes('kutu') && (lower.includes('kola') || lower.includes('cola') || lower.includes('pepsi'))) {
    return (
      findMatch(['kutu']) ||
      'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&q=80&w=400'
    );
  }
  if (lower.includes('kola') || lower.includes('cola') || lower.includes('pepsi')) {
    return (
      findMatch(['pepsi', 'kola', 'cola']) ||
      'https://images.unsplash.com/photo-1629203851122-3726ecdf080e?auto=format&fit=crop&q=80&w=400'
    );
  }
  if (lower.includes('şalgam') || lower.includes('salgam')) {
    return (
      findMatch(['şalgam', 'salgam']) ||
      'https://images.unsplash.com/photo-1556881286-fc6915169721?auto=format&fit=crop&q=80&w=400'
    );
  }
  if (lower.includes('soda')) {
    return (
      findMatch(['soda']) ||
      'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&q=80&w=400'
    );
  }
  if (/\bsu\b/i.test(lower)) {
    return (
      findMatch(['su ']) ||
      'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?auto=format&fit=crop&q=80&w=400'
    );
  }
  return (
    findMatch([lower]) ||
    'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&q=80&w=400'
  );
}

export default function OptionsModal() {
  const dispatch = useDispatch();
  const { isOptionsModalOpen, selectedProductForOptions, sauceCounts } = useSelector(
    (state) => state.ui
  );
  const { currentUser } = useSelector((state) => state.auth);
  const allProducts = useSelector((state) => state.product.items);

  const [selectedDrink, setSelectedDrink] = useState('Ayran');
  const [suggestedDrinkCounts, setSuggestedDrinkCounts] = useState({});
  const [activeTab, setActiveTab] = useState('customize'); // 'customize' | 'drinks'
  const [saucesList, setSaucesList] = useState([]);
  const [freeSauceLimit, setFreeSauceLimit] = useState(DEFAULT_PRODUCT_OPTIONS.freeSauceLimit ?? 2);
  const [extraSaucePrice, setExtraSaucePrice] = useState(DEFAULT_PRODUCT_OPTIONS.extraSaucePrice ?? 5);
  const [extras, setExtras] = useState([]);
  const [drinkOptions, setDrinkOptions] = useState(
    DEFAULT_PRODUCT_OPTIONS.drinks.map((d) => (typeof d === 'string' ? d : d.name))
  );
  const [menuDrinkGroups, setMenuDrinkGroups] = useState(DEFAULT_MENU_DRINK_GROUPS);
  const [productMenuDrinks, setProductMenuDrinks] = useState({});
  const [optionsLoaded, setOptionsLoaded] = useState(false);
  const [note, setNote] = useState('');
  const [removedIngredients, setRemovedIngredients] = useState([]);

  useEffect(() => {
    if (isOptionsModalOpen) {
      setActiveTab('customize');
      setRemovedIngredients([]);
      setSuggestedDrinkCounts({});
      setNote('');
      setExtras((prev) => (prev || []).map((e) => ({ ...e, checked: false })));
      if (selectedProductForOptions?.category === 'menu') {
        const tierDrinks = getEffectiveMenuDrinks(
          selectedProductForOptions,
          menuDrinkGroups,
          productMenuDrinks
        );
        setSelectedDrink(tierDrinks[0]?.name || 'Ayran');
      }
    }
  }, [isOptionsModalOpen, selectedProductForOptions?.id]);

  // Fetch dynamic options using browser cache (instant open, syncs on updates or >2 min stale)
  useEffect(() => {
    let isMounted = true;

    const applyOptionsData = (data, { preserveChecked = true } = {}) => {
      if (!isMounted || !data) return;
      if (typeof data.freeSauceLimit === 'number') {
        setFreeSauceLimit(data.freeSauceLimit);
      }
      if (typeof data.extraSaucePrice === 'number') {
        setExtraSaucePrice(data.extraSaucePrice);
      }
      if (Array.isArray(data.sauces)) {
        setSaucesList(data.sauces);
      }
      if (Array.isArray(data.extras)) {
        setExtras((prev) => {
          const prevCheckedMap = {};
          if (preserveChecked) {
            (prev || []).forEach((p) => {
              if (p.checked) prevCheckedMap[p.id || p.name] = true;
            });
          }
          return data.extras.map((e) => ({
            ...e,
            checked: preserveChecked ? !!prevCheckedMap[e.id || e.name] : false,
          }));
        });
      }
      if (Array.isArray(data.drinks)) {
        setDrinkOptions(
          data.drinks
            .filter((d) => (typeof d === 'object' ? d.isAvailable !== false : true))
            .map((d) => (typeof d === 'string' ? d : d.name))
        );
      }
      if (data.menuDrinkGroups && typeof data.menuDrinkGroups === 'object') {
        setMenuDrinkGroups(normalizeMenuDrinkGroups(data.menuDrinkGroups));
      }
      if (data.productMenuDrinks && typeof data.productMenuDrinks === 'object') {
        setProductMenuDrinks(normalizeProductMenuDrinks(data.productMenuDrinks));
      }
      setOptionsLoaded(true);
    };

    async function fetchDynamicOptions(force = false) {
      const cached = getBrowserCache('options_all');
      if (!force && cached?.data) {
        applyOptionsData(cached.data, { preserveChecked: false });
        if (!isBrowserCacheStale('options_all', CACHE_TTL_LONG)) return;
      }

      try {
        const res = await fetchWithBrowserCache('options_all', '/api/options', {
          force: force === true,
          maxAgeMs: CACHE_TTL_LONG,
          persist: true,
          extract: (json) => json.data
        });
        if (isMounted && res.ok && res.data) {
          applyOptionsData(res.data, { preserveChecked: false });
        } else if (isMounted && !optionsLoaded && !cached?.data) {
          setSaucesList(DEFAULT_PRODUCT_OPTIONS.sauces);
          setExtras(DEFAULT_PRODUCT_OPTIONS.extras.map((e) => ({ ...e, checked: false })));
          setOptionsLoaded(true);
        }
      } catch (err) {
        console.warn('Options API fetch fallback:', err);
        if (isMounted && !optionsLoaded && !cached?.data) {
          setSaucesList(DEFAULT_PRODUCT_OPTIONS.sauces);
          setExtras(DEFAULT_PRODUCT_OPTIONS.extras.map((e) => ({ ...e, checked: false })));
          setOptionsLoaded(true);
        }
      }
    }

    fetchDynamicOptions(false);

    const handleOptionsUpdated = (e) => {
      if (e?.detail) {
        applyOptionsData(e.detail, { preserveChecked: true });
      } else {
        invalidateBrowserCache('options_all');
        fetchDynamicOptions(true);
      }
    };
    const handleStorage = (e) => {
      if (e.key === 'sandwich_options_updated') {
        invalidateBrowserCache('options_all');
        fetchDynamicOptions(true);
      }
    };

    window.addEventListener('sandwich_options_updated', handleOptionsUpdated);
    window.addEventListener('storage', handleStorage);

    return () => {
      isMounted = false;
      window.removeEventListener('sandwich_options_updated', handleOptionsUpdated);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isOptionsModalOpen]);

  // Menü boyutu veya ürüne özel liste değiştiğinde ilk uygun içeceği otomatik seç
  useEffect(() => {
    if (!isOptionsModalOpen || !selectedProductForOptions || selectedProductForOptions.category !== 'menu') return;
    const tierList = getEffectiveMenuDrinks(
      selectedProductForOptions,
      menuDrinkGroups,
      productMenuDrinks
    ).map((d) => d.name);
    const fallbackList = tierList.length > 0 ? tierList : drinkOptions;
    if (fallbackList.length > 0 && !fallbackList.includes(selectedDrink)) {
      setSelectedDrink(fallbackList[0]);
    }
  }, [isOptionsModalOpen, selectedProductForOptions, menuDrinkGroups, productMenuDrinks, drinkOptions, selectedDrink]);

  if (!isOptionsModalOpen || !selectedProductForOptions) return null;

  const isMenu = selectedProductForOptions.category === 'menu';
  const isDrink = selectedProductForOptions.category === 'drink';
  const menuTier = isMenu ? getMenuSizeTier(selectedProductForOptions) : '1';
  const activeMenuDrinkItems = isMenu
    ? (() => {
        const tierList = getEffectiveMenuDrinks(
          selectedProductForOptions,
          menuDrinkGroups,
          productMenuDrinks
        );
        if (tierList.length > 0) return tierList;
        return drinkOptions.map((name, i) => ({ id: `dr-${i}`, name, price: 0, isAvailable: true }));
      })()
    : [];
  const selectedMenuDrinkObj = isMenu
    ? activeMenuDrinkItems.find((d) => d.name === selectedDrink) || activeMenuDrinkItems[0] || null
    : null;
  const activeMenuDrinkLabel = isMenu
    ? String(selectedMenuDrinkObj?.name || selectedDrink || '').trim()
    : '';
  const isMenuDrinkRemoved = Boolean(
    isMenu && activeMenuDrinkLabel && removedIngredients.includes(activeMenuDrinkLabel)
  );
  const drinkExtraCost =
    isMenu && !isMenuDrinkRemoved ? Math.max(0, Number(selectedMenuDrinkObj?.price) || 0) : 0;

  const handleSelectMenuDrink = (drinkName) => {
    setSelectedDrink(drinkName);
    setRemovedIngredients((prev) =>
      prev.filter((item) => !isMenuDrinkIngredientLabel(item) && item !== selectedDrink)
    );
  };

  // İçecek harici tüm ürünlerde (tekli veya menü) yanına birden fazla soğuk içecek eklenebilir
  const suggestedDrinks = !isDrink
    ? (allProducts || []).filter((p) => p.category === 'drink' && p.isAvailable !== false)
    : [];

  const selectedSuggestedDrinks = suggestedDrinks
    .map((d) => ({
      product: d,
      quantity: Math.max(0, Number(suggestedDrinkCounts[d.id]) || 0),
    }))
    .filter((entry) => entry.quantity > 0);
  const totalSuggestedDrinkCount = selectedSuggestedDrinks.reduce((sum, e) => sum + e.quantity, 0);
  const suggestedDrinksCost = selectedSuggestedDrinks.reduce(
    (sum, e) => sum + (Number(e.product.price) || 0) * e.quantity,
    0
  );

  const handleAdjustSuggestedDrink = (drinkId, delta) => {
    setSuggestedDrinkCounts((prev) => {
      const current = Number(prev[drinkId]) || 0;
      const next = Math.max(0, Math.min(20, current + delta));
      const copy = { ...prev };
      if (next <= 0) {
        delete copy[drinkId];
      } else {
        copy[drinkId] = next;
      }
      return copy;
    });
  };

  // Only show available sauces and extras to the customer
  const availableSauces = (saucesList || []).filter((s) => s.isAvailable !== false);
  const availableExtras = (extras || []).filter((e) => e.isAvailable !== false);

  const totalSauceCount = Object.values(sauceCounts || {}).reduce(
    (sum, c) => sum + (Number(c) || 0),
    0
  );
  const paidSauceCount = Math.max(0, totalSauceCount - freeSauceLimit);
  const extraSauceCost = paidSauceCount * extraSaucePrice;

  const extrasCost = extras
    .filter((e) => e.checked && e.isAvailable !== false)
    .reduce((sum, e) => sum + (Number(e.price) || 0), 0);

  const currentTotalPrice =
    Number(selectedProductForOptions.price || 0) +
    extrasCost +
    extraSauceCost +
    suggestedDrinksCost +
    drinkExtraCost;

  const handleToggleExtra = (index) => {
    setExtras((prev) =>
      prev.map((extra, i) =>
        i === index ? { ...extra, checked: !extra.checked } : extra
      )
    );
  };

  const rawProductIngredients = extractProductIngredients(selectedProductForOptions);
  const productIngredients = (() => {
    if (!isMenu || !activeMenuDrinkLabel) return rawProductIngredients;

    let replacedDrink = false;
    const next = [];
    for (const item of rawProductIngredients) {
      if (isMenuDrinkIngredientLabel(item)) {
        if (!replacedDrink) {
          next.push(activeMenuDrinkLabel);
          replacedDrink = true;
        }
      } else {
        next.push(item);
      }
    }
    if (!replacedDrink && next.length > 0) {
      next.push(activeMenuDrinkLabel);
    }
    return next;
  })();

  const handleToggleIngredient = (ingredient) => {
    setRemovedIngredients((prev) =>
      prev.includes(ingredient)
        ? prev.filter((item) => item !== ingredient)
        : [...prev, ingredient]
    );
  };

  const handleConfirm = () => {
    const selectedExtras = extras
      .filter((e) => e.checked && e.isAvailable !== false)
      .map((e) => ({
        id: e.id || e.name,
        name: e.name,
        price: Number(e.price) || 0,
        image: resolveExtraImage(e) || '',
      }));

    // Build sauceLabels and sauceImages maps for dynamic cart, thumbnail, and adisyon display
    const sauceLabels = {};
    const sauceImages = {};
    (saucesList || []).forEach((s) => {
      const key = s.id || s.key || s.name;
      sauceLabels[key] = s.name || s.label;
      const img = resolveSauceImage(s);
      if (img) sauceImages[key] = img;
    });

    dispatch(
      addToCart({
        product: selectedProductForOptions,
        sauces: sauceCounts,
        sauceLabels,
        sauceImages,
        freeSauceLimit,
        extraSaucePrice,
        extras: selectedExtras,
        drink: isMenu && !isMenuDrinkRemoved ? activeMenuDrinkLabel : null,
        drinkPrice: drinkExtraCost,
        note,
        removedIngredients,
      })
    );

    // Seçilen tüm ek içecekleri adetleriyle birlikte sepete ekle
    selectedSuggestedDrinks.forEach(({ product: drinkProd, quantity }) => {
      dispatch(
        addToCart({
          product: drinkProd,
          quantity,
          sauces: {},
          extras: [],
          note: '',
          drink: null,
          removedIngredients: [],
        })
      );
    });

    dispatch(closeOptionsModal());
    dispatch(
      showMessageModal({
        title: 'Sepete Eklendi! 🥪',
        text:
          totalSuggestedDrinkCount > 0
            ? `${selectedProductForOptions.name} ve ${totalSuggestedDrinkCount} adet içecek sepetinize eklendi!`
            : `${selectedProductForOptions.name} sepetinize eklendi!`,
        type: 'success',
      })
    );
    // Reset form state
    setActiveTab('customize');
    setNote('');
    setRemovedIngredients([]);
    setSuggestedDrinkCounts({});
    if (drinkOptions.length > 0) {
      setSelectedDrink(drinkOptions[0]);
    }
    setExtras((prev) => prev.map((e) => ({ ...e, checked: false })));
  };

  const hasDrinkTab = isMenu || (!isDrink && suggestedDrinks.length > 0);
  const effectiveTab = hasDrinkTab ? activeTab : 'customize';

  const prepBadgeText = (() => {
    const raw = String(selectedProductForOptions.prepTime || '15 dk').trim();
    return /^tahmini/i.test(raw) ? raw : `Tahmini ${raw}`;
  })();

  return (
    <div
      id="options-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) dispatch(closeOptionsModal());
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-2 lg:p-3 bg-stone-900/65 backdrop-blur-xs overflow-hidden animate-in fade-in duration-200"
    >
      <div className="bg-[#FAF9F7] rounded-2xl sm:rounded-[28px] max-w-[700px] lg:max-w-5xl xl:max-w-[1220px] w-full shadow-2xl flex flex-col lg:flex-row max-h-[96dvh] lg:max-h-[95dvh] overflow-hidden border border-stone-200/80 relative">
        {/* SOL VİTRİN PANELİ */}
        <div className="shrink-0 lg:w-[275px] xl:w-[300px] bg-stone-950 relative overflow-hidden flex flex-col justify-between text-left min-h-[140px] sm:min-h-[165px] lg:min-h-0">
          <img
            id="opt-modal-img"
            src={selectedProductForOptions.image}
            alt={selectedProductForOptions.name}
            className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01] hover:scale-105 transition-transform duration-700"
            onError={(e) => {
              e.currentTarget.src =
                'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=800';
            }}
          />

          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/65 to-stone-950/10 pointer-events-none" />

          {/* Üst Satır: Tahmini Süre Rozeti & Mobil Kapat */}
          <div className="relative z-10 flex items-center justify-between gap-2 p-3.5 sm:p-4 lg:p-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-extrabold px-3 py-1 rounded-full shadow-md shadow-orange-500/30">
                <i className="fa-regular fa-clock text-[11px]"></i>
                <span>{prepBadgeText}</span>
              </span>
              {selectedProductForOptions.badge && (
                <span className="inline-flex items-center gap-1 bg-black/55 backdrop-blur-md text-white/95 text-[10px] font-bold px-2.5 py-1 rounded-full border border-white/15">
                  <i className="fa-solid fa-fire text-amber-400 text-[9px]"></i>
                  {selectedProductForOptions.badge}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => dispatch(closeOptionsModal())}
              className="lg:hidden w-8 h-8 rounded-full bg-black/55 backdrop-blur-md hover:bg-black/75 text-white border border-white/20 flex items-center justify-center shadow-md cursor-pointer transition-colors"
              title="Kapat"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>

          {/* Alt Satır: Ürün Başlığı, Açıklama, Fiyat & Taze Sıcak */}
          <div className="relative z-10 p-3.5 sm:p-4 lg:p-5 pt-8 space-y-2 mt-auto">
            <div className="space-y-1">
              <h4
                id="opt-modal-title"
                className="font-black text-lg sm:text-2xl lg:text-[26px] text-white leading-tight tracking-tight drop-shadow-sm"
              >
                {selectedProductForOptions.name}
              </h4>

              {(selectedProductForOptions.description || selectedProductForOptions.desc) && (
                <p className="text-stone-200/90 text-xs sm:text-[13px] leading-snug line-clamp-3">
                  {selectedProductForOptions.description || selectedProductForOptions.desc}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-baseline gap-2">
                <span
                  id="opt-modal-price"
                  className="text-2xl lg:text-[30px] font-black text-[#FBBF24] leading-none tracking-tight drop-shadow"
                >
                  ₺{formatTrPrice(currentTotalPrice)}
                </span>
                {(extrasCost > 0 || extraSauceCost > 0 || suggestedDrinksCost > 0 || drinkExtraCost > 0) && (
                  <span className="text-xs font-bold text-stone-300/80 line-through">
                    ₺{formatTrPrice(selectedProductForOptions.price)}
                  </span>
                )}
              </div>

              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-100 bg-emerald-900/90 backdrop-blur-xs border border-emerald-500/40 px-3 py-1 rounded-full shadow-xs">
                <i className="fa-solid fa-check text-emerald-300 text-[10px]"></i>
                <span>Taze &amp; Sıcak</span>
              </span>
            </div>
          </div>
        </div>

        {/* SAĞ ÖZELLEŞTİRME PANELİ */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#FAF9F7]">
          {/* Masaüstü Üst Başlık */}
          <div className="hidden lg:flex items-center justify-between px-4 py-2.5 border-b border-stone-100 bg-white shrink-0 gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center text-sm shadow-md shadow-orange-500/25 shrink-0">
                <i className={`fa-solid ${effectiveTab === 'drinks' ? 'fa-glass-water' : 'fa-burger'}`}></i>
              </span>
              <div className="min-w-0">
                <h5 className="text-sm sm:text-[15px] font-extrabold text-stone-900 leading-tight truncate">
                  {effectiveTab === 'drinks' ? 'İçeceğini Seç' : 'Siparişini Özelleştir'}
                </h5>
                <p className="text-[11px] text-stone-500 font-medium truncate">
                  {effectiveTab === 'drinks'
                    ? 'Siparişinin yanına dilediğin kadar soğuk içecek ekle'
                    : 'İçerik, sos ve ekstra lezzet tercihlerini seç'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasDrinkTab && (
                <div className="inline-flex items-center p-1 rounded-full bg-stone-100 border border-stone-200/80">
                  <button
                    type="button"
                    onClick={() => setActiveTab('customize')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                      effectiveTab === 'customize'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-500 hover:text-stone-800'
                    }`}
                  >
                    <i className="fa-solid fa-sliders text-[11px] text-orange-500"></i>
                    <span>Özelleştir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('drinks')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                      effectiveTab === 'drinks'
                        ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <i className={`fa-solid fa-glass-water text-[11px] ${effectiveTab === 'drinks' ? 'text-white' : 'text-orange-500'}`}></i>
                    <span>İçeceğini Seç</span>
                    {totalSuggestedDrinkCount > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                          effectiveTab === 'drinks'
                            ? 'bg-white/25 text-white'
                            : 'bg-orange-500 text-white'
                        }`}
                      >
                        {totalSuggestedDrinkCount}
                      </span>
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => dispatch(closeOptionsModal())}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                title="Kapat"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>
          </div>

          {/* Mobil Sekme Çubuğu */}
          {hasDrinkTab && (
            <div className="flex lg:hidden items-center gap-1.5 px-3 py-2 bg-white border-b border-stone-100 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('customize')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  effectiveTab === 'customize'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600'
                }`}
              >
                <i className="fa-solid fa-sliders text-[11px]"></i>
                <span>Özelleştir</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('drinks')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  effectiveTab === 'drinks'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow-xs'
                    : 'bg-orange-50 text-orange-700 border border-orange-200/80'
                }`}
              >
                <i className="fa-solid fa-glass-water text-[11px]"></i>
                <span>İçeceğini Seç</span>
                {totalSuggestedDrinkCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      effectiveTab === 'drinks'
                        ? 'bg-white/25 text-white'
                        : 'bg-orange-500 text-white'
                    }`}
                  >
                    {totalSuggestedDrinkCount}
                  </span>
                )}
              </button>
            </div>
          )}

          {/* Orta Seçenekler Alanı */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-2.5 sm:px-3.5 sm:py-3 text-left touch-pan-y space-y-2.5">
            {effectiveTab === 'customize' ? (
              <>
            {/* 1. ÜRÜN İÇERİĞİ & SOS SEÇİMİ */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-stretch">
              {productIngredients.length > 0 && (
                <div className="md:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-2.5 sm:px-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                      <i className="fa-solid fa-utensils text-orange-500 text-xs"></i>
                      <span>Ürün İçeriği</span>
                    </span>
                    <span className="text-[11px] font-semibold text-orange-500 inline-flex items-center gap-1 shrink-0">
                      <span>Çıkarmak için dokunun</span>
                      <i className="fa-solid fa-circle-info text-xs"></i>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {productIngredients.map((ing) => {
                      const isRemoved = removedIngredients.includes(ing);
                      const isSyncedDrinkChip = isMenu && ing === activeMenuDrinkLabel;
                      return (
                        <button
                          key={ing}
                          type="button"
                          onClick={() => handleToggleIngredient(ing)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                            isRemoved
                              ? 'bg-rose-50 border-rose-200 text-rose-600 line-through opacity-80 hover:opacity-100'
                              : isSyncedDrinkChip
                              ? 'bg-orange-50/70 border-orange-200 text-stone-800 hover:border-rose-300 hover:bg-rose-50/40'
                              : 'bg-white border-stone-200 text-stone-800 hover:border-rose-300 hover:bg-rose-50/40 shadow-2xs'
                          }`}
                          title={
                            isRemoved
                              ? 'Tekrar eklemek için tıklayın'
                              : isSyncedDrinkChip
                              ? 'Seçili menü içeceği (çıkarmak için tıklayın)'
                              : 'Çıkarmak için tıklayın'
                          }
                        >
                          <i
                            className={`fa-solid ${
                              isRemoved
                                ? 'fa-rotate-left text-[10px] text-rose-500'
                                : 'fa-check text-[10px] text-emerald-600'
                            }`}
                          ></i>
                          <span>{ing}</span>
                          {!isRemoved && (
                            <i className="fa-solid fa-xmark text-[10px] text-stone-400 ml-0.5"></i>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* SOS SEÇİMİ */}
              <div
                className={`${
                  productIngredients.length > 0 ? 'md:col-span-5' : 'md:col-span-12'
                } bg-white rounded-2xl border border-stone-200/80 p-2.5 sm:px-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between gap-1.5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-bottle-droplet text-orange-500 text-xs"></i>
                    <span>Sos Seçimi</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/80">
                      {freeSauceLimit > 0 ? `İlk ${freeSauceLimit} Adet Ücretsiz` : 'Tümü Ücretli'}
                    </span>
                    {extraSaucePrice > 0 && paidSauceCount > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                        +₺{formatShortPrice(extraSauceCost)}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className={`grid grid-cols-1 ${
                    productIngredients.length > 0 ? '' : 'sm:grid-cols-3'
                  } gap-1.5`}
                  id="sauces-container"
                >
                  {!optionsLoaded ? (
                    <div className="col-span-full text-center py-2 text-xs text-stone-400">
                      Soslar yükleniyor...
                    </div>
                  ) : availableSauces.length === 0 ? (
                    <div className="col-span-full text-center py-2 text-xs text-stone-400">
                      Şu an için seçilebilir sos bulunmuyor.
                    </div>
                  ) : (
                    availableSauces.map((s) => {
                      const sKey = s.id || s.key || s.name;
                      const label = s.name || s.label;
                      const count = sauceCounts[sKey] || 0;
                      const sauceImg = resolveSauceImage(s);
                      return (
                        <div
                          key={sKey}
                          className="flex items-center justify-between gap-2 py-0.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {sauceImg ? (
                              <img
                                src={sauceImg}
                                alt={label}
                                loading="lazy"
                                decoding="async"
                                className="w-7 h-7 rounded-full object-cover border border-stone-200/80 bg-stone-50 shrink-0 shadow-2xs"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-orange-50 border border-orange-200/70 text-orange-500 flex items-center justify-center text-xs shrink-0">
                                <i className="fa-solid fa-bottle-droplet"></i>
                              </span>
                            )}
                            <span
                              className="text-xs font-bold text-stone-800 truncate"
                              title={label}
                            >
                              {label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => dispatch(adjustSauceCount({ sauceKey: sKey, delta: -1 }))}
                              className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-xs font-bold text-stone-500 transition-colors cursor-pointer"
                            >
                              -
                            </button>
                            <span className="text-xs sm:text-sm font-extrabold text-stone-900 w-5 text-center">
                              {count}
                            </span>
                            <button
                              type="button"
                              onClick={() => dispatch(adjustSauceCount({ sauceKey: sKey, delta: 1 }))}
                              className="w-6 h-6 rounded-lg bg-orange-50 hover:bg-orange-500 text-orange-500 hover:text-white border border-orange-200/70 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* 2. EKSTRA LEZZETLER */}
            <div className="bg-white rounded-2xl border border-stone-200/80 p-2.5 sm:px-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                  <i className="fa-solid fa-star text-amber-400 text-xs"></i>
                  <span>Ekstra Lezzetler</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" id="extras-container">
                {!optionsLoaded ? (
                  <div className="col-span-full text-center py-2 text-xs text-stone-400">
                    Ekstralar yükleniyor...
                  </div>
                ) : availableExtras.length === 0 ? (
                  <div className="col-span-full text-center py-2 text-xs text-stone-400">
                    Şu an için seçilebilir ekstra malzeme bulunmuyor.
                  </div>
                ) : (
                  availableExtras.map((extra) => {
                    const extraKey = extra.id || extra.name;
                    const extraImg = resolveExtraImage(extra);
                    return (
                      <label
                        key={extraKey}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border transition-all text-xs cursor-pointer gap-2 ${
                          extra.checked
                            ? 'border-orange-500 bg-orange-50/70 text-stone-900 ring-1 ring-orange-400/40'
                            : 'border-stone-200 bg-white text-stone-800 hover:border-orange-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={!!extra.checked}
                            onChange={() => {
                              setExtras((prev) =>
                                prev.map((e) =>
                                  (e.id && e.id === extra.id) || e.name === extra.name
                                    ? { ...e, checked: !e.checked }
                                    : e
                                )
                              );
                            }}
                            className="w-4 h-4 rounded border-stone-300 accent-orange-500 shrink-0 cursor-pointer"
                          />
                          {extraImg ? (
                            <img
                              src={extraImg}
                              alt={extra.name}
                              loading="lazy"
                              decoding="async"
                              className="w-8 h-8 rounded-lg object-cover bg-stone-50 shrink-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fa-solid fa-cheese"></i>
                            </span>
                          )}
                          <span className="font-bold text-stone-800 leading-tight line-clamp-2">
                            {extra.name}
                          </span>
                        </div>
                        <span className="text-orange-500 font-black shrink-0 text-xs">
                          +₺{formatShortPrice(extra.price)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* 3. KOMPAKT İÇECEK SEÇİMİ KARTI (AYRI SEKMESİNE GEÇİŞ BUTONU) */}
            {hasDrinkTab && (
              <div className="bg-white rounded-2xl border border-stone-200/80 p-3 sm:px-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/80 text-orange-500 flex items-center justify-center text-sm shrink-0">
                    <i className="fa-solid fa-glass-water"></i>
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold text-stone-900">
                        İçecek Tercihi
                      </span>
                      {isMenu && !isMenuDrinkRemoved && activeMenuDrinkLabel && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                          Menü: {activeMenuDrinkLabel}
                        </span>
                      )}
                      {totalSuggestedDrinkCount > 0 && (
                        <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-orange-500 text-white">
                          +{totalSuggestedDrinkCount} İçecek (+₺{formatShortPrice(suggestedDrinksCost)})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                      {selectedSuggestedDrinks.length > 0
                        ? selectedSuggestedDrinks
                            .map((e) => `${e.quantity}× ${e.product.name}`)
                            .join(', ')
                        : isMenu
                          ? 'Menü içeceğini değiştirmek veya yanına ek içecek almak için dokun'
                          : 'Siparişinin yanına soğuk içecek eklemek ister misin?'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('drinks')}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-white font-extrabold text-xs shadow-sm shadow-orange-500/20 transition-all cursor-pointer active:scale-[0.98]"
                >
                  <i className="fa-solid fa-glass-water text-[11px]"></i>
                  <span>
                    {totalSuggestedDrinkCount > 0 || isMenu ? 'İçeceğini Değiştir / Ekle' : 'İçeceğini Seç'}
                  </span>
                  <i className="fa-solid fa-arrow-right text-[11px]"></i>
                </button>
              </div>
            )}

            {/* 4. NOTUN VAR MI? */}
            <div className="bg-white rounded-2xl border border-stone-200/80 p-2.5 sm:px-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <label
                htmlFor="opt-note"
                className="text-xs sm:text-sm font-extrabold text-stone-900 mb-1 flex items-center gap-1.5"
              >
                <i className="fa-solid fa-pen text-orange-500 text-xs"></i>
                <span>Notun Var Mı?</span>
              </label>
              <input
                type="text"
                id="opt-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full bg-stone-100/80 focus:bg-white border border-stone-200/90 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-orange-400 font-medium text-stone-800 placeholder:text-stone-400 transition-colors"
                placeholder="Örn: Ekmek biraz fazla kızarsın..."
              />
            </div>
              </>
            ) : (
              /* AYRI SEKME: İÇECEĞİNİ SEÇ */
              <div className="space-y-2.5 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-stone-200/80 px-3 py-2 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                  <button
                    type="button"
                    onClick={() => setActiveTab('customize')}
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200/80 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                  >
                    <i className="fa-solid fa-arrow-left text-[11px]"></i>
                    <span>Özelleştirmeye Dön</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {totalSuggestedDrinkCount > 0 ? (
                      <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-orange-500 text-white shadow-2xs">
                        {totalSuggestedDrinkCount} İçecek Seçildi (+₺{formatShortPrice(suggestedDrinksCost)})
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-stone-500">
                        Birden fazla içecek seçebilirsiniz
                      </span>
                    )}
                  </div>
                </div>

                {/* Menüye Dahil İçecek Seçimi */}
                {isMenu && (
                  <div className="bg-white rounded-2xl border border-stone-200/80 p-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                        <i className="fa-solid fa-star text-amber-500 text-xs"></i>
                        <span>Menüye Dahil İçeceğin</span>
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/80">
                        1 Adet Seçiniz
                      </span>
                    </div>

                    {activeMenuDrinkItems.length <= 6 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {activeMenuDrinkItems.map((dr) => {
                          const isSelected = selectedDrink === dr.name;
                          const drPrice = Math.max(0, Number(dr.price) || 0);
                          const drImg = resolveMenuDrinkImage(dr.name, suggestedDrinks);
                          return (
                            <button
                              key={dr.id || dr.name}
                              type="button"
                              onClick={() => handleSelectMenuDrink(dr.name)}
                              className={`px-3 py-2 rounded-2xl border text-xs font-extrabold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-orange-500 border-orange-500 text-white shadow-md shadow-orange-500/25'
                                  : 'bg-white border-stone-200 text-stone-800 hover:border-orange-300'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {!isSelected && (
                                  <span className="w-4 h-4 rounded border-2 border-stone-300 shrink-0" />
                                )}
                                {drImg && (
                                  <img
                                    src={drImg}
                                    alt={dr.name}
                                    className="w-7 h-7 rounded-lg object-cover bg-white/95 shrink-0 shadow-2xs"
                                  />
                                )}
                                <span className="truncate text-xs sm:text-[13px]">{dr.name}</span>
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                                  isSelected
                                    ? 'bg-white/25 text-white border border-white/40'
                                    : drPrice > 0
                                    ? 'text-orange-500 font-black'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {drPrice > 0 ? `+₺${formatShortPrice(drPrice)}` : 'Dahil'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select
                        value={selectedDrink}
                        onChange={(e) => handleSelectMenuDrink(e.target.value)}
                        className="app-select w-full bg-white border border-stone-200 hover:border-orange-400 rounded-xl px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-orange-500 font-bold cursor-pointer transition-all"
                      >
                        {activeMenuDrinkItems.map((dr) => {
                          const drPrice = Math.max(0, Number(dr.price) || 0);
                          return (
                            <option key={dr.id || dr.name} value={dr.name}>
                              {drPrice > 0 ? `${dr.name} (+₺${formatShortPrice(drPrice)})` : `${dr.name} (Dahil)`}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}

                {/* Çoklu & Adetli Soğuk İçecek Seçenekleri */}
                {suggestedDrinks.length > 0 && (
                  <div className="bg-white rounded-2xl border border-stone-200/80 p-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-stone-900 flex items-center gap-1.5">
                        <i className="fa-solid fa-glass-water text-orange-500 text-xs"></i>
                        <span>{isMenu ? 'Ekstra Soğuk İçecekler' : 'Soğuk İçecekler'}</span>
                      </span>
                      <span className="text-[11px] font-medium text-stone-400">
                        {suggestedDrinks.length} seçenek
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {suggestedDrinks.map((drinkProd) => {
                        const count = Number(suggestedDrinkCounts[drinkProd.id]) || 0;
                        const isSelected = count > 0;
                        const unitPrice = Number(drinkProd.price || 0);

                        return (
                          <div
                            key={drinkProd.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (count === 0) handleAdjustSuggestedDrink(drinkProd.id, 1);
                            }}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && count === 0) {
                                e.preventDefault();
                                handleAdjustSuggestedDrink(drinkProd.id, 1);
                              }
                            }}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-2xl border text-left transition-all ${
                              isSelected
                                ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-orange-500 border-orange-500 text-white shadow-md shadow-orange-500/20'
                                : 'bg-white border-stone-200 hover:border-orange-300 cursor-pointer active:scale-[0.98]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {!isSelected && (
                                <span className="w-4 h-4 rounded border-2 border-stone-300 shrink-0" />
                              )}
                              <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/95 border border-stone-200/70 shrink-0">
                                <img
                                  src={drinkProd.image || '/images/hero_banner.jpg'}
                                  alt={drinkProd.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.src = '/images/hero_banner.jpg';
                                  }}
                                />
                              </div>
                              <div className="min-w-0">
                                <span
                                  className={`text-xs font-bold truncate block ${
                                    isSelected ? 'text-white' : 'text-stone-800'
                                  }`}
                                  title={drinkProd.name}
                                >
                                  {drinkProd.name}
                                </span>
                                {isSelected && (
                                  <span className="text-[10px] font-bold text-white/90 block leading-tight">
                                    ₺{formatShortPrice(unitPrice)} / adet
                                  </span>
                                )}
                              </div>
                            </div>

                            {isSelected ? (
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleAdjustSuggestedDrink(drinkProd.id, -1)}
                                  aria-label={`${drinkProd.name} azalt`}
                                  className="w-6 h-6 rounded-lg bg-white/25 hover:bg-white/35 text-white border border-white/40 flex items-center justify-center text-xs font-black cursor-pointer transition-colors"
                                >
                                  -
                                </button>
                                <span className="text-xs font-black text-white w-4 text-center">
                                  {count}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAdjustSuggestedDrink(drinkProd.id, 1)}
                                  aria-label={`${drinkProd.name} artır`}
                                  className="w-6 h-6 rounded-lg bg-white text-orange-600 hover:bg-orange-50 flex items-center justify-center text-xs font-black cursor-pointer transition-colors"
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-black text-orange-500 shrink-0">
                                +₺{formatShortPrice(unitPrice)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SABİT ALT BAR */}
          <div className="shrink-0 px-4 py-2 bg-white border-t border-stone-100 z-10 flex items-center justify-between gap-4">
            <div className="hidden sm:flex flex-col shrink-0">
              <span className="text-[11px] font-semibold text-stone-600">Toplam Tutar</span>
              <span className="text-xl font-black text-stone-950 leading-none tracking-tight">
                ₺{formatTrPrice(currentTotalPrice)}
              </span>
            </div>
            {selectedProductForOptions.isAvailable !== false ? (
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-white font-extrabold py-2.5 px-5 shadow-lg shadow-orange-500/30 text-sm sm:text-[15px] transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              >
                <i className="fa-solid fa-cart-shopping text-sm"></i>
                <span>Sepete Ekle &bull; ₺{formatTrPrice(currentTotalPrice)}</span>
                <i className="fa-solid fa-arrow-right text-sm"></i>
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 rounded-full bg-stone-300 text-stone-600 font-bold py-2.5 text-sm flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
              >
                <i className="fa-solid fa-ban text-rose-500"></i> Bu Ürün Tükendi
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
