'use client';

import { useState, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  closeOptionsModal,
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

const INLINE_INGREDIENT_LIMIT = 4;
const INLINE_SAUCE_LIMIT = 2;
const INLINE_EXTRA_LIMIT = 6;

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
  const allProducts = useSelector((state) => state.product.items);

  const [productQty, setProductQty] = useState(1);
  const [selectedDrink, setSelectedDrink] = useState('Ayran');
  const [suggestedDrinkCounts, setSuggestedDrinkCounts] = useState({});
  // activeOverlay: null | 'ingredients' | 'sauces' | 'extras' | 'menuDrink' | 'extraDrinks'
  const [activeOverlay, setActiveOverlay] = useState(null);
  const [drinkSearch, setDrinkSearch] = useState('');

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
      setProductQty(1);
      setActiveOverlay(null);
      setDrinkSearch('');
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

  // ESC tuşu ile önce üst pencereyi, yoksa ana modalı kapat
  useEffect(() => {
    if (!isOptionsModalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeOverlay) {
          e.stopPropagation();
          setActiveOverlay(null);
        } else {
          dispatch(closeOptionsModal());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOptionsModalOpen, activeOverlay, dispatch]);

  // Dinamik opsiyonları yükle (tarayıcı önbellekli)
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

  // Menü boyutu değiştiğinde uygun ilk içeceği otomatik seç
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
  const portionBadgeLabel = isMenu
    ? `${menuTier} Kişilik`
    : selectedProductForOptions.category === 'sandwich'
    ? 'Sandviç'
    : selectedProductForOptions.category === 'snack'
    ? 'Atıştırmalık'
    : 'Tekli Ürün';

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

  // İçecek harici ürünlerde yanına soğuk içecek eklenebilir
  const suggestedDrinks = !isDrink
    ? (allProducts || []).filter((p) => p.category === 'drink' && p.isAvailable !== false)
    : [];

  const filteredSuggestedDrinks = drinkSearch.trim()
    ? suggestedDrinks.filter((d) =>
        String(d.name || '')
          .toLocaleLowerCase('tr-TR')
          .includes(drinkSearch.trim().toLocaleLowerCase('tr-TR'))
      )
    : suggestedDrinks;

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

  const availableSauces = (saucesList || []).filter((s) => s.isAvailable !== false);
  const availableExtras = (extras || []).filter((e) => e.isAvailable !== false);

  const totalSauceCount = Object.values(sauceCounts || {}).reduce(
    (sum, c) => sum + (Number(c) || 0),
    0
  );
  const paidSauceCount = Math.max(0, totalSauceCount - freeSauceLimit);
  const extraSauceCost = paidSauceCount * extraSaucePrice;

  const checkedExtrasList = availableExtras.filter((e) => e.checked);
  const selectedExtrasCount = checkedExtrasList.length;
  const extrasCost = checkedExtrasList.reduce((sum, e) => sum + (Number(e.price) || 0), 0);

  const unitCustomizedPrice =
    Number(selectedProductForOptions.price || 0) +
    extrasCost +
    extraSauceCost +
    drinkExtraCost;

  const grandSelectionTotal = unitCustomizedPrice * productQty + suggestedDrinksCost;

  const handleToggleExtraByItem = (targetExtra) => {
    setExtras((prev) =>
      prev.map((e) =>
        (e.id && e.id === targetExtra.id) || e.name === targetExtra.name
          ? { ...e, checked: !e.checked }
          : e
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

  const includedIngredientCount = Math.max(
    0,
    productIngredients.filter((ing) => !removedIngredients.includes(ing)).length
  );

  const inlineIngredients = productIngredients.slice(0, INLINE_INGREDIENT_LIMIT);
  const hiddenIngredientCount = Math.max(0, productIngredients.length - INLINE_INGREDIENT_LIMIT);

  const inlineSauces = availableSauces.slice(0, INLINE_SAUCE_LIMIT);
  const hiddenSauceCount = Math.max(0, availableSauces.length - INLINE_SAUCE_LIMIT);
  const hiddenSelectedSauceCount = availableSauces
    .slice(INLINE_SAUCE_LIMIT)
    .reduce((sum, s) => sum + (Number(sauceCounts[s.id || s.key || s.name]) || 0), 0);

  const inlineExtras = availableExtras.slice(0, INLINE_EXTRA_LIMIT);
  const hiddenExtraCount = Math.max(0, availableExtras.length - INLINE_EXTRA_LIMIT);
  const hiddenCheckedExtraCount = availableExtras
    .slice(INLINE_EXTRA_LIMIT)
    .filter((e) => e.checked).length;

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
        quantity: productQty,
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
            ? `${productQty > 1 ? `${productQty}× ` : ''}${selectedProductForOptions.name} ve ${totalSuggestedDrinkCount} adet içecek sepetinize eklendi!`
            : `${productQty > 1 ? `${productQty}× ` : ''}${selectedProductForOptions.name} sepetinize eklendi!`,
        type: 'success',
      })
    );

    setProductQty(1);
    setActiveOverlay(null);
    setDrinkSearch('');
    setNote('');
    setRemovedIngredients([]);
    setSuggestedDrinkCounts({});
    if (drinkOptions.length > 0) {
      setSelectedDrink(drinkOptions[0]);
    }
    setExtras((prev) => prev.map((e) => ({ ...e, checked: false })));
  };

  const hasDrinkSection = isMenu || (!isDrink && suggestedDrinks.length > 0);

  const prepBadgeText = (() => {
    const raw = String(selectedProductForOptions.prepTime || '15 dk').trim();
    return /^tahmini/i.test(raw) ? raw : `Tahmini ${raw}`;
  })();

  const renderExtraCard = (extra) => {
    const extraKey = extra.id || extra.name;
    const extraImg = resolveExtraImage(extra);
    const isChecked = Boolean(extra.checked);
    return (
      <button
        key={extraKey}
        type="button"
        onClick={() => handleToggleExtraByItem(extra)}
        className={`flex items-center justify-between px-3 py-2.5 rounded-2xl border text-left transition-all cursor-pointer gap-2.5 ${
          isChecked
            ? 'border-amber-500 bg-amber-50/60 ring-1 ring-amber-400/40 shadow-xs'
            : 'border-stone-200/90 bg-white hover:border-amber-300 hover:bg-stone-50/50'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {extraImg ? (
            <img
              src={extraImg}
              alt={extra.name}
              loading="lazy"
              decoding="async"
              className="w-8 h-8 rounded-xl object-cover bg-stone-50 border border-stone-100 shrink-0"
            />
          ) : (
            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-xs shrink-0">
              <i className="fa-solid fa-cheese"></i>
            </span>
          )}
          <div className="min-w-0">
            <span className="block text-xs font-extrabold text-stone-900 truncate">
              {extra.name}
            </span>
            <span className="block text-xs font-black text-amber-500 leading-tight mt-0.5">
              +₺{formatShortPrice(extra.price)}
            </span>
          </div>
        </div>

        <span
          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
            isChecked
              ? 'bg-amber-500 border-amber-500 text-white'
              : 'bg-white border-stone-300 text-transparent'
          }`}
        >
          <i className="fa-solid fa-check text-[10px]"></i>
        </span>
      </button>
    );
  };

  const renderSauceRow = (s, boxed = false) => {
    const sKey = s.id || s.key || s.name;
    const label = s.name || s.label;
    const count = Number(sauceCounts[sKey]) || 0;
    const sauceImg = resolveSauceImage(s);
    return (
      <div
        key={sKey}
        className={`flex items-center justify-between gap-2 ${
          boxed
            ? `p-2.5 rounded-2xl border transition-colors ${
                count > 0
                  ? 'border-amber-400 bg-amber-50/50'
                  : 'border-stone-200/90 bg-white hover:border-stone-300'
              }`
            : 'py-1'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {sauceImg ? (
            <img
              src={sauceImg}
              alt={label}
              loading="lazy"
              decoding="async"
              className="w-7 h-7 rounded-full object-cover border border-stone-200/80 bg-stone-50 shrink-0"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-rose-50 border border-rose-200/70 text-rose-500 flex items-center justify-center text-xs shrink-0">
              <i className="fa-solid fa-bottle-droplet"></i>
            </span>
          )}
          <span className="text-xs font-bold text-stone-800 truncate" title={label}>
            {label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => dispatch(adjustSauceCount({ sauceKey: sKey, delta: -1 }))}
            className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-xs font-bold text-stone-600 transition-colors cursor-pointer"
          >
            -
          </button>
          <span className="text-xs font-black text-stone-900 w-5 text-center">
            {count}
          </span>
          <button
            type="button"
            onClick={() => dispatch(adjustSauceCount({ sauceKey: sKey, delta: 1 }))}
            className="w-6 h-6 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-600 hover:text-white border border-amber-200/80 flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
          >
            +
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      id="options-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) dispatch(closeOptionsModal());
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 lg:p-4 bg-stone-950/70 backdrop-blur-xs overflow-hidden animate-in fade-in duration-200"
    >
      <div className="bg-[#FAF9F7] rounded-3xl sm:rounded-[28px] max-w-[720px] lg:max-w-[1060px] xl:max-w-[1140px] w-full shadow-2xl flex flex-col lg:flex-row max-h-[96dvh] lg:max-h-[92dvh] overflow-hidden border border-stone-200/80 relative">
        {/* ================================================================= */}
        {/* SOL VİTRİN PANELİ                                                 */}
        {/* ================================================================= */}
        <div className="shrink-0 lg:w-[330px] xl:w-[360px] bg-stone-950 relative overflow-hidden flex flex-col justify-between text-left min-h-[165px] sm:min-h-[195px] lg:min-h-0">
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

          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-black/25 pointer-events-none" />

          {/* Üst Rozetler */}
          <div className="relative z-10 flex items-center justify-between gap-2 p-4 sm:p-5">
            <span className="inline-flex items-center gap-1.5 bg-stone-900/75 backdrop-blur-md text-white text-[11px] font-bold px-3 py-1.5 rounded-full border border-white/15 shadow-sm">
              <i className="fa-regular fa-clock text-amber-400 text-[11px]"></i>
              <span>{prepBadgeText}</span>
            </span>

            <div className="flex items-center gap-2">
              {selectedProductForOptions.badge && (
                <span className="inline-flex items-center gap-1.5 bg-amber-500 text-stone-950 text-[11px] font-extrabold px-3 py-1.5 rounded-full shadow-md">
                  <i className="fa-solid fa-fire text-stone-950 text-[10px]"></i>
                  <span>{selectedProductForOptions.badge}</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => dispatch(closeOptionsModal())}
                className="lg:hidden w-8 h-8 rounded-xl bg-black/55 backdrop-blur-md hover:bg-black/75 text-white border border-white/20 flex items-center justify-center shadow-md cursor-pointer transition-colors"
                title="Kapat"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>
          </div>

          {/* Alt Ürün Özeti ve Başlangıç Fiyatı Kartı */}
          <div className="relative z-10 p-4 sm:p-5 pt-6 space-y-3 mt-auto">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white bg-emerald-600/85 backdrop-blur-md px-3 py-1 rounded-full shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-200"></span>
                <span>Taze &amp; Sıcak Servis</span>
              </span>

              <h4
                id="opt-modal-title"
                className="font-black text-xl sm:text-2xl lg:text-[26px] text-white leading-tight tracking-tight drop-shadow-sm"
              >
                {selectedProductForOptions.name}
              </h4>

              {(selectedProductForOptions.description || selectedProductForOptions.desc) && (
                <p className="text-stone-200/90 text-xs leading-relaxed line-clamp-2 lg:line-clamp-3">
                  {selectedProductForOptions.description || selectedProductForOptions.desc}
                </p>
              )}
            </div>

            <div className="bg-white/12 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-300">
                  Başlangıç Fiyatı
                </span>
                <span
                  id="opt-modal-price"
                  className="text-2xl font-black text-[#FBBF24] leading-tight tracking-tight"
                >
                  ₺{formatTrPrice(selectedProductForOptions.price)}
                </span>
              </div>

              <span className="bg-white/15 border border-white/15 text-white text-[11px] font-bold px-3 py-1 rounded-full shrink-0">
                {portionBadgeLabel}
              </span>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* SAĞ SİPARİŞ DÜZENLEME PANELİ                                      */}
        {/* ================================================================= */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#FAF9F7]">
          {/* Üst Başlık */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-stone-200/70 bg-white shrink-0 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-sm shadow-sm shadow-amber-500/25 shrink-0">
                <i className="fa-solid fa-utensils"></i>
              </span>
              <div className="min-w-0">
                <h5 className="text-base sm:text-[17px] font-black text-stone-900 leading-tight truncate">
                  Siparişi Düzenle
                </h5>
                <p className="text-xs text-stone-500 font-medium truncate">
                  İçerik, sos, ekstra lezzet ve içecek tercihlerini belirle
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dispatch(closeOptionsModal())}
              className="hidden lg:flex w-9 h-9 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200/80 text-stone-500 hover:text-stone-900 items-center justify-center shrink-0 cursor-pointer transition-colors"
              title="Kapat"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>

          {/* Orta Sadeleştirilmiş İçerik */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-3.5 sm:p-5 text-left touch-pan-y space-y-3.5">
            {/* 1. SATIR: ÜRÜN/MENÜ İÇERİĞİ + SOS TERCİHİ */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {productIngredients.length > 0 && (
                <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 truncate">
                        {isMenu ? 'Menü İçeriği' : 'Ürün İçeriği'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-medium shrink-0">
                        • {includedIngredientCount} malzeme dahil
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {removedIngredients.length > 0 && (
                        <span className="text-[10px] font-bold bg-rose-50 text-rose-600 border border-rose-200 px-2 py-0.5 rounded-full">
                          {removedIngredients.length} çıkarıldı
                        </span>
                      )}
                      {hiddenIngredientCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveOverlay('ingredients')}
                          className="text-[11px] font-extrabold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-2.5 py-0.5 rounded-lg transition-colors cursor-pointer"
                        >
                          +{hiddenIngredientCount} Daha Fazla
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {inlineIngredients.map((ing) => {
                      const isRemoved = removedIngredients.includes(ing);
                      return (
                        <button
                          key={ing}
                          type="button"
                          onClick={() => handleToggleIngredient(ing)}
                          title={isRemoved ? 'Tekrar eklemek için dokunun' : 'Çıkarmak için dokunun'}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            isRemoved
                              ? 'bg-rose-50 border-rose-200 text-rose-600 line-through opacity-85'
                              : 'bg-stone-50/80 border-stone-200/90 text-stone-800 hover:border-rose-300 hover:bg-rose-50/40'
                          }`}
                        >
                          <i
                            className={`fa-solid ${
                              isRemoved
                                ? 'fa-rotate-left text-[10px] text-rose-500'
                                : 'fa-check text-[10px] text-emerald-600'
                            }`}
                          />
                          <span>{ing}</span>
                        </button>
                      );
                    })}

                    {hiddenIngredientCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveOverlay('ingredients')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-extrabold bg-stone-100 hover:bg-stone-200/80 text-stone-700 cursor-pointer transition-colors"
                      >
                        <span>Tümü ({productIngredients.length})</span>
                        <i className="fa-solid fa-chevron-right text-[9px]" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* SOS TERCİHİ */}
              <div
                className={`${
                  productIngredients.length > 0 ? '' : 'md:col-span-2'
                } bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between gap-2.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 truncate">
                      Sos Tercihi
                    </span>
                    <span className="text-[11px] text-stone-400 font-medium truncate">
                      •{' '}
                      {totalSauceCount > 0
                        ? `${totalSauceCount} adet${
                            extraSauceCost > 0 ? ` (+₺${formatShortPrice(extraSauceCost)})` : ''
                          }`
                        : 'Seçilmedi'}
                    </span>
                  </div>

                  {hiddenSauceCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setActiveOverlay('sauces')}
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        hiddenSelectedSauceCount > 0
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200/80'
                      }`}
                    >
                      +{hiddenSauceCount} Daha Fazla
                      {hiddenSelectedSauceCount > 0 ? ` (${hiddenSelectedSauceCount})` : ''}
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full shrink-0">
                      {freeSauceLimit > 0 ? `İlk ${freeSauceLimit} Ücretsiz` : 'Ücretli'}
                    </span>
                  )}
                </div>

                {!optionsLoaded ? (
                  <div className="text-xs text-stone-400 py-1">Soslar yükleniyor...</div>
                ) : availableSauces.length === 0 ? (
                  <div className="text-xs text-stone-400 py-1">Seçilebilir sos bulunmuyor.</div>
                ) : (
                  <div
                    className={`grid ${
                      productIngredients.length > 0 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                    } gap-1`}
                  >
                    {inlineSauces.map((s) => renderSauceRow(s, false))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. SATIR: EKSTRA LEZZETLER (MAKS 6 ADET + DAHA FAZLA ÜST PENCERE) */}
            <div className="bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <span className="text-xs sm:text-[13px] font-extrabold text-stone-900">
                    Ekstra Lezzetler
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {hiddenExtraCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveOverlay('extras')}
                      className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        hiddenCheckedExtraCount > 0
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/80'
                      }`}
                    >
                      +{hiddenExtraCount} Daha Fazla
                      {hiddenCheckedExtraCount > 0 ? ` (${hiddenCheckedExtraCount})` : ''}
                    </button>
                  )}

                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      selectedExtrasCount > 0
                        ? 'bg-amber-500 text-white font-extrabold'
                        : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                    }`}
                  >
                    {selectedExtrasCount > 0
                      ? `${selectedExtrasCount} seçildi • +₺${formatShortPrice(extrasCost)}`
                      : 'Seçim yok'}
                  </span>
                </div>
              </div>

              {!optionsLoaded ? (
                <div className="text-center py-3 text-xs text-stone-400">
                  Ekstralar yükleniyor...
                </div>
              ) : availableExtras.length === 0 ? (
                <div className="text-center py-3 text-xs text-stone-400">
                  Seçilebilir ekstra lezzet bulunmuyor.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {inlineExtras.map((extra) => renderExtraCard(extra))}
                </div>
              )}
            </div>

            {/* 3. SATIR: SEÇİLİ İÇECEK / EKSTRA İÇECEK + SİPARİŞ NOTU */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
              {hasDrinkSection && (
                <div className="md:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 text-amber-500 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                        <path d="M17 8h1a4 4 0 0 1 0 8h-1" opacity="0" />
                        <path d="M6 8h12l-1.4 11.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8L6 8Z" />
                        <path d="M5 8h14" />
                        <path d="m12 8 1.5-5H17" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                        {isMenu ? 'Seçili İçecek' : 'İçecek Tercihi'}
                      </span>
                      <span className="block text-xs sm:text-[13px] font-black text-stone-900 truncate">
                        {isMenu
                          ? isMenuDrinkRemoved
                            ? 'İçecek Çıkarıldı'
                            : activeMenuDrinkLabel
                          : totalSuggestedDrinkCount > 0
                          ? `${totalSuggestedDrinkCount} Adet İçecek (+₺${formatShortPrice(
                              suggestedDrinksCost
                            )})`
                          : 'Ekstra İçecek Seçilmedi'}
                      </span>
                      {isMenu && totalSuggestedDrinkCount > 0 && (
                        <span className="block text-[11px] font-bold text-amber-600 truncate">
                          +{totalSuggestedDrinkCount} ekstra içecek (+₺
                          {formatShortPrice(suggestedDrinksCost)})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {isMenu && (
                      <button
                        type="button"
                        onClick={() => setActiveOverlay('menuDrink')}
                        className="px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 text-xs font-extrabold text-stone-800 transition-colors cursor-pointer"
                      >
                        Değiştir
                      </button>
                    )}

                    {!isDrink && suggestedDrinks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrinkSearch('');
                          setActiveOverlay('extraDrinks');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-amber-100/80 hover:bg-amber-200/80 text-amber-800 border border-amber-200/80 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>+ Ekstra İçecek</span>
                        {totalSuggestedDrinkCount > 0 && (
                          <span className="bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full">
                            {totalSuggestedDrinkCount}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* SİPARİŞ NOTU */}
              <div
                className={`${
                  hasDrinkSection ? 'md:col-span-5' : 'md:col-span-12'
                } bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-center gap-1.5`}
              >
                <label
                  htmlFor="opt-note"
                  className="text-xs font-extrabold text-stone-900 flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-pen text-amber-500 text-[11px]"></i>
                  <span>Sipariş Notu</span>
                </label>
                <input
                  type="text"
                  id="opt-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full bg-stone-50 focus:bg-white border border-stone-200/90 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-400 font-medium text-stone-800 placeholder:text-stone-400 transition-colors"
                  placeholder="Örn: Ekmek biraz fazla kızarsın."
                />
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* SABİT ALT BAR: ADET + TOPLAM TUTAR + SEPETE EKLE                */}
          {/* =============================================================== */}
          <div className="shrink-0 px-4 sm:px-6 py-3 bg-white border-t border-stone-200/80 z-10 flex items-center justify-between gap-3 sm:gap-5">
            {/* Ürün Adet Seçici */}
            <div className="h-11 px-1.5 rounded-2xl bg-stone-50 border border-stone-200/90 flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setProductQty((q) => Math.max(1, q - 1))}
                className="w-8 h-8 rounded-xl hover:bg-stone-200/70 text-stone-500 hover:text-stone-900 font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Adet azalt"
              >
                -
              </button>
              <span className="w-7 text-center text-sm font-black text-stone-900">
                {productQty}
              </span>
              <button
                type="button"
                onClick={() => setProductQty((q) => Math.min(50, q + 1))}
                className="w-8 h-8 rounded-xl hover:bg-amber-100 text-amber-600 font-black text-sm flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Adet artır"
              >
                +
              </button>
            </div>

            {/* Toplam Tutar */}
            <div className="hidden sm:flex flex-col shrink-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                Toplam Tutar
              </span>
              <span className="text-xl sm:text-2xl font-black text-stone-950 leading-tight tracking-tight">
                ₺{formatTrPrice(grandSelectionTotal)}
              </span>
            </div>

            {/* Sepete Ekle */}
            {selectedProductForOptions.isAvailable !== false ? (
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 sm:flex-initial sm:min-w-[270px] ml-auto h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black px-5 sm:px-7 shadow-md shadow-amber-500/25 text-sm sm:text-[15px] transition-all flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.99]"
              >
                <i className="fa-solid fa-bag-shopping text-sm"></i>
                <span>Sepete Ekle</span>
                <span className="text-white/70">&bull;</span>
                <span>₺{formatTrPrice(grandSelectionTotal)}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 h-12 rounded-2xl bg-stone-300 text-stone-600 font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
              >
                <i className="fa-solid fa-ban text-rose-500"></i>
                <span>Bu Ürün Tükendi</span>
              </button>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* ÜST PENCERE (SUB-MODAL): KARE İÇECEKLER & DAHA FAZLA SEÇENEKLER   */}
        {/* ================================================================= */}
        {activeOverlay && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveOverlay(null);
            }}
            className="absolute inset-0 z-30 bg-stone-950/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          >
            <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl w-full max-w-2xl max-h-[86dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              {/* Üst Pencere Başlık */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center text-sm shrink-0">
                    <i
                      className={`fa-solid ${
                        activeOverlay === 'extraDrinks' || activeOverlay === 'menuDrink'
                          ? 'fa-glass-water'
                          : activeOverlay === 'sauces'
                          ? 'fa-bottle-droplet'
                          : activeOverlay === 'extras'
                          ? 'fa-cheese'
                          : 'fa-utensils'
                      }`}
                    />
                  </span>
                  <div className="min-w-0">
                    <h6 className="text-sm sm:text-base font-black text-stone-900 truncate">
                      {activeOverlay === 'extraDrinks'
                        ? 'Ekstra Soğuk İçecek Seç'
                        : activeOverlay === 'menuDrink'
                        ? 'Menü İçeceğini Değiştir'
                        : activeOverlay === 'sauces'
                        ? 'Tüm Sos Tercihleri'
                        : activeOverlay === 'extras'
                        ? 'Tüm Ekstra Lezzetler'
                        : isMenu
                        ? 'Menü İçeriğini Düzenle'
                        : 'Ürün İçeriğini Düzenle'}
                    </h6>
                    <p className="text-[11px] text-stone-500 truncate">
                      {activeOverlay === 'extraDrinks'
                        ? 'Kare kutulara dokunarak siparişinin yanına dilediğin kadar içecek ekle'
                        : activeOverlay === 'menuDrink'
                        ? 'Menüne dahil içeceği aşağıdan seçebilirsin'
                        : activeOverlay === 'sauces'
                        ? freeSauceLimit > 0
                          ? `İlk ${freeSauceLimit} adet sos ücretsiz, sonrası +₺${formatShortPrice(extraSaucePrice)}`
                          : 'Dilediğin sosları adetli olarak ekleyebilirsin'
                        : activeOverlay === 'extras'
                        ? 'Siparişine lezzet katacak ekstra malzemeleri seç'
                        : 'Çıkarmak istediğin malzemelerin üzerine dokun'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveOverlay(null)}
                  className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 hover:text-stone-900 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  aria-label="Üst pencereyi kapat"
                >
                  <i className="fa-solid fa-xmark text-sm"></i>
                </button>
              </div>

              {/* Ekstra İçecek Arama Çubuğu (Çok seçenek varsa anında bulmak için) */}
              {activeOverlay === 'extraDrinks' && suggestedDrinks.length > 6 && (
                <div className="px-4 sm:px-5 py-2.5 bg-stone-50/80 border-b border-stone-100 shrink-0">
                  <div className="relative">
                    <i className="fa-solid fa-magnifying-glass text-stone-400 text-xs absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={drinkSearch}
                      onChange={(e) => setDrinkSearch(e.target.value)}
                      placeholder="İçecek ara (Örn: Ayran, Pepsi, Soda, Şalgam)..."
                      className="w-full bg-white border border-stone-200 focus:border-amber-400 rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium text-stone-800 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Üst Pencere Gövdesi */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 bg-[#FAF9F7]">
                {/* 1) EKSTRA İÇECEKLER — KUTU KUTU KARE KARE GÖRÜNÜM */}
                {activeOverlay === 'extraDrinks' && (
                  filteredSuggestedDrinks.length === 0 ? (
                    <div className="text-center py-8 text-xs text-stone-400 font-medium">
                      Aramanızla eşleşen içecek bulunamadı.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {filteredSuggestedDrinks.map((drinkProd) => {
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
                            className={`aspect-square rounded-2xl border-2 p-2.5 flex flex-col items-center justify-between text-center relative transition-all select-none ${
                              isSelected
                                ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-400/25 shadow-sm'
                                : 'bg-white border-stone-200/90 hover:border-amber-300 hover:shadow-xs cursor-pointer active:scale-[0.98]'
                            }`}
                          >
                            {isSelected && (
                              <span className="absolute top-2 right-2 bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full shadow-2xs">
                                {count}×
                              </span>
                            )}

                            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-stone-50 border border-stone-100 shrink-0 mt-0.5 flex items-center justify-center">
                              <img
                                src={drinkProd.image || '/images/hero_banner.jpg'}
                                alt={drinkProd.name}
                                loading="lazy"
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.src = '/images/hero_banner.jpg';
                                }}
                              />
                            </div>

                            <span
                              className="text-[11.5px] font-extrabold text-stone-800 leading-tight line-clamp-2 px-0.5"
                              title={drinkProd.name}
                            >
                              {drinkProd.name}
                            </span>

                            {isSelected ? (
                              <div
                                className="w-full flex items-center justify-between bg-white border border-amber-300 rounded-xl p-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleAdjustSuggestedDrink(drinkProd.id, -1)}
                                  className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-black flex items-center justify-center cursor-pointer"
                                  aria-label={`${drinkProd.name} azalt`}
                                >
                                  -
                                </button>
                                <span className="text-xs font-black text-amber-700">
                                  {count}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAdjustSuggestedDrink(drinkProd.id, 1)}
                                  className="w-6 h-6 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center justify-center cursor-pointer"
                                  aria-label={`${drinkProd.name} artır`}
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <span className="w-full py-1 rounded-xl bg-amber-50 text-amber-700 text-xs font-black">
                                +₺{formatShortPrice(unitPrice)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* 2) MENÜYE DAHİL İÇECEK — KARE KUTULAR */}
                {activeOverlay === 'menuDrink' && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {activeMenuDrinkItems.map((dr) => {
                      const isSelected = !isMenuDrinkRemoved && selectedDrink === dr.name;
                      const drPrice = Math.max(0, Number(dr.price) || 0);
                      const drImg = resolveMenuDrinkImage(dr.name, suggestedDrinks);
                      return (
                        <button
                          key={dr.id || dr.name}
                          type="button"
                          onClick={() => {
                            handleSelectMenuDrink(dr.name);
                            setActiveOverlay(null);
                          }}
                          className={`aspect-square rounded-2xl border-2 p-3 flex flex-col items-center justify-between text-center relative transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-400/25 shadow-sm'
                              : 'bg-white border-stone-200/90 hover:border-amber-300'
                          }`}
                        >
                          {isSelected && (
                            <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] flex items-center justify-center">
                              <i className="fa-solid fa-check" />
                            </span>
                          )}

                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-stone-50 border border-stone-100 shrink-0 mt-0.5">
                            {drImg && (
                              <img
                                src={drImg}
                                alt={dr.name}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>

                          <span className="text-xs font-extrabold text-stone-800 leading-tight line-clamp-2">
                            {dr.name}
                          </span>

                          <span
                            className={`w-full py-1 rounded-xl text-[11px] font-black ${
                              isSelected
                                ? 'bg-amber-500 text-white'
                                : drPrice > 0
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {drPrice > 0 ? `+₺${formatShortPrice(drPrice)}` : 'Menüye Dahil'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 3) TÜM ÜRÜN / MENÜ İÇERİĞİ */}
                {activeOverlay === 'ingredients' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {productIngredients.map((ing) => {
                      const isRemoved = removedIngredients.includes(ing);
                      return (
                        <button
                          key={ing}
                          type="button"
                          onClick={() => handleToggleIngredient(ing)}
                          className={`flex items-center justify-between px-3.5 py-3 rounded-2xl border text-left transition-all cursor-pointer ${
                            isRemoved
                              ? 'bg-rose-50/80 border-rose-200 text-rose-700'
                              : 'bg-white border-stone-200/90 text-stone-900 hover:border-emerald-300'
                          }`}
                        >
                          <span className={`text-xs font-extrabold ${isRemoved ? 'line-through' : ''}`}>
                            {ing}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                              isRemoved
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isRemoved ? 'Çıkarıldı' : 'Dahil'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 4) TÜM SOS TERCİHLERİ */}
                {activeOverlay === 'sauces' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {availableSauces.map((s) => renderSauceRow(s, true))}
                  </div>
                )}

                {/* 5) TÜM EKSTRA LEZZETLER */}
                {activeOverlay === 'extras' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {availableExtras.map((extra) => renderExtraCard(extra))}
                  </div>
                )}
              </div>

              {/* Üst Pencere Alt Onay Çubuğu */}
              <div className="px-4 sm:px-5 py-3 bg-white border-t border-stone-100 flex items-center justify-between gap-3 shrink-0">
                <div className="text-xs font-bold text-stone-600 truncate">
                  {activeOverlay === 'extraDrinks' && (
                    totalSuggestedDrinkCount > 0
                      ? `${totalSuggestedDrinkCount} adet ekstra içecek (+₺${formatShortPrice(suggestedDrinksCost)})`
                      : 'Henüz ekstra içecek seçilmedi'
                  )}
                  {activeOverlay === 'menuDrink' && `Seçili: ${activeMenuDrinkLabel}`}
                  {activeOverlay === 'sauces' && (
                    totalSauceCount > 0
                      ? `${totalSauceCount} adet sos seçildi${extraSauceCost > 0 ? ` (+₺${formatShortPrice(extraSauceCost)})` : ' (Ücretsiz)'}`
                      : 'Sos seçilmedi'
                  )}
                  {activeOverlay === 'extras' && (
                    selectedExtrasCount > 0
                      ? `${selectedExtrasCount} ekstra seçildi (+₺${formatShortPrice(extrasCost)})`
                      : 'Ekstra seçilmedi'
                  )}
                  {activeOverlay === 'ingredients' && (
                    removedIngredients.length > 0
                      ? `${removedIngredients.length} malzeme çıkarıldı`
                      : 'Tüm malzemeler dahil'
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveOverlay(null)}
                  className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-black text-white text-xs font-extrabold cursor-pointer transition-colors shrink-0"
                >
                  Tamam • Uygula
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
