'use client';

import { useState, useEffect, useRef } from 'react';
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

function createEmptyMenuSlots(count) {
  return Array.from({ length: Math.max(1, count) }, () => ({
    removedIngredients: [],
    sauceCounts: {},
    extraKeys: [],
  }));
}

function hasConcreteFoodIngredients(list) {
  if (!Array.isArray(list) || list.length === 0) return false;
  return list.some((item) => {
    const lower = String(item || '').toLocaleLowerCase('tr-TR').trim();
    if (!lower) return false;
    // "2 Adet Maxi Karışık Sandviç" veya "Patates Kızartması + Ayran" gibi sadece paket özeti olanları ayırt et
    if (/(\d+\s*adet|sandviç|sandvic|içecek|icecek|patates)/i.test(lower)) {
      return false;
    }
    return /(sosis|sucuk|salam|kaşar|kasar|domates|turşu|tursu|ketçap|ketcap|mayonez|marul|soğan|sogan|köfte|kofte|tavuk|cheddar|peynir|patates|rus salatası|mantar|biber)/i.test(
      lower
    );
  });
}

function inferSandwichIngredientsForMenu(product, allProducts = []) {
  const nameLower = String(product?.name || '').toLocaleLowerCase('tr-TR');
  const rawDesc = String(product?.description || product?.desc || '').trim();
  const combined = `${nameLower} ${rawDesc.toLocaleLowerCase('tr-TR')}`;

  if (Array.isArray(allProducts) && allProducts.length > 0) {
    // Önce ürün başlığında adı geçen sandviçle eşleştir; yoksa tekli alternatif ("... veya ...") olmayan açıklamaya bak
    const matchedSandwich =
      allProducts.find((p) => {
        if (!p || p.category !== 'sandwich') return false;
        const sName = String(p.name || '').trim().toLocaleLowerCase('tr-TR');
        return sName.length >= 4 && nameLower.includes(sName);
      }) ||
      allProducts.find((p) => {
        if (!p || p.category !== 'sandwich') return false;
        const sName = String(p.name || '').trim().toLocaleLowerCase('tr-TR');
        return sName.length >= 4 && !combined.includes('veya') && combined.includes(sName);
      });
    if (matchedSandwich) {
      const explicitFromSandwich = Array.isArray(matchedSandwich.ingredients) && matchedSandwich.ingredients.length > 0
        ? matchedSandwich.ingredients.map((s) => String(s).trim()).filter(Boolean)
        : Array.isArray(matchedSandwich.options) &&
          matchedSandwich.options.length > 0 &&
          matchedSandwich.options.every((s) => typeof s === 'string')
        ? matchedSandwich.options.map((s) => String(s).trim()).filter(Boolean)
        : [];
      if (explicitFromSandwich.length > 0) return explicitFromSandwich;

      const sDesc = String(matchedSandwich.description || matchedSandwich.desc || '').trim();
      if (sDesc) {
        const parsed = sDesc
          .replace(/\.+$/, '')
          .replace(/^.*ekmeğinde\s+/i, '')
          .replace(/\s+ziyafeti$/i, '')
          .split(/(?:,|\+|•|;|\n|\s+ve\s+|\s+ile\s+)/i)
          .map((p) => p.trim())
          .filter((p) => p.length > 0 && p.length <= 80)
          .map((p) => p.charAt(0).toLocaleUpperCase('tr-TR') + p.slice(1));
        if (parsed.length > 0) return parsed;
      }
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
  if (combined.includes('tost') || combined.includes('kaşar') || combined.includes('kasar')) {
    return ['Kaşar Peyniri', 'Domates', 'Ketçap', 'Mayonez', 'Turşu'];
  }
  return ['Sosis', 'Salam', 'Sucuk', 'Kaşar', 'Domates', 'Ketçap', 'Mayonez', 'Kornişon Turşu'];
}

function extractProductIngredients(product, allProducts = []) {
  if (!product) return [];

  const optionStrings = Array.isArray(product.options)
    ? product.options
        .filter((s) => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const savedSandwichEntry = Array.isArray(product.options)
    ? product.options.find(
        (o) => o && typeof o === 'object' && o.type === 'sandwich_ingredients' && Array.isArray(o.items)
      )
    : null;

  const explicitSandwichIngredients =
    Array.isArray(product.sandwichIngredients) && product.sandwichIngredients.length > 0
      ? product.sandwichIngredients
          .filter((s) => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
      : savedSandwichEntry
        ? savedSandwichEntry.items
            .filter((s) => typeof s === 'string')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

  const explicitList =
    Array.isArray(product.ingredients) && product.ingredients.length > 0
      ? product.ingredients
          .filter((s) => typeof s === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
      : optionStrings;

  const rawDesc = String(product.description || product.desc || '').trim();

  if (product.category !== 'menu') {
    if (explicitList.length > 0) {
      return explicitList;
    }
    if (rawDesc) {
      const cleaned = rawDesc
        .replace(/\.+$/, '')
        .replace(/^.*ekmeğinde\s+/i, '')
        .replace(/\s+ziyafeti$/i, '');
      const parsed = cleaned
        .split(/(?:,|\+|•|;|\n|\s+ve\s+|\s+ile\s+)/i)
        .map((p) => p.trim())
        .filter((p) => p.length > 0 && p.length <= 80)
        .map((p) => p.charAt(0).toLocaleUpperCase('tr-TR') + p.slice(1));
      if (parsed.length > 0) return parsed;
    }
    if (product.category === 'sandwich') {
      return inferSandwichIngredientsForMenu(product, allProducts);
    }
    return [];
  }

  // Menü ürünlerinde: admin panelden tanımlanan özel Sandviç İçeriği varsa doğrudan onu kullan!
  if (explicitSandwichIngredients.length > 0) {
    const seenCustom = new Set();
    return explicitSandwichIngredients.filter((item) => {
      const key = item.toLocaleLowerCase('tr-TR');
      if (!key || seenCustom.has(key)) return false;
      seenCustom.add(key);
      return true;
    });
  }

  // Menü ürünlerinde: gerçek yemek malzemeleri varsa kullan; yalnızca paket özeti ("2 Adet Sandviç + Patates + İçecek")
  // varsa eşleşen sandviçten çıkarılabilir malzemeleri otomatik çöz ve patatesi ekle.
  if (explicitList.length > 0 && hasConcreteFoodIngredients(explicitList)) {
    return explicitList;
  }

  const inferred = [...inferSandwichIngredientsForMenu(product, allProducts)];
  const explicitJoined = explicitList.join(' ').toLocaleLowerCase('tr-TR');
  const descLower = rawDesc.toLocaleLowerCase('tr-TR');
  const mentionsFries = explicitJoined.includes('patates') || descLower.includes('patates');
  if (
    mentionsFries &&
    !inferred.some((item) => item.toLocaleLowerCase('tr-TR').includes('patates'))
  ) {
    inferred.push('Patates Kızartması');
  }

  const seen = new Set();
  return inferred.filter((item) => {
    const key = String(item || '').trim().toLocaleLowerCase('tr-TR');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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

/**
 * Menülerdeki ana paket bileşenlerini (Patates Kızartması, içecek, sandviç/ekmek adedi vb.)
 * kilitler; müşteri bunları hiçbir şekilde çıkaramaz.
 */
function isLockedMenuCoreItem(label) {
  const lower = String(label || '').toLocaleLowerCase('tr-TR').trim();
  if (!lower) return false;
  if (isMenuDrinkIngredientLabel(lower)) return true;
  return /(patates|fries|\d+\s*adet|sandviç|sandvic|ekmek|menü\b|menu\b|soğan halkası|sogan halkasi|nugget|çıtır tavuk|citir tavuk)/i.test(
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
  const [mobileStepIndex, setMobileStepIndex] = useState(0);
  const bodyScrollRef = useRef(null);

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
  const [activeMenuIndex, setActiveMenuIndex] = useState(0);
  const [menuSlots, setMenuSlots] = useState(() => createEmptyMenuSlots(1));
  const [copiedAllFeedback, setCopiedAllFeedback] = useState(false);

  useEffect(() => {
    if (isOptionsModalOpen) {
      const nextSlotCount =
        selectedProductForOptions?.category === 'menu'
          ? Math.max(1, Math.min(4, parseInt(getMenuSizeTier(selectedProductForOptions), 10) || 1))
          : 1;
      setProductQty(1);
      setActiveOverlay(null);
      setDrinkSearch('');
      setMobileStepIndex(0);
      setRemovedIngredients([]);
      setSuggestedDrinkCounts({});
      setNote('');
      setActiveMenuIndex(0);
      setMenuSlots(createEmptyMenuSlots(nextSlotCount));
      setCopiedAllFeedback(false);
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
  const menuSlotCount = isMenu ? Math.max(1, Math.min(4, parseInt(menuTier, 10) || 1)) : 1;
  const isMultiMenu = isMenu && menuSlotCount > 1;
  const safeMenuIndex = isMultiMenu
    ? Math.max(0, Math.min(activeMenuIndex, menuSlotCount - 1))
    : 0;
  const activeMenuLabel = `${safeMenuIndex + 1}. Ürün`;

  const normalizedMenuSlots = Array.from({ length: menuSlotCount }, (_, idx) => {
    const existing = menuSlots[idx];
    return existing
      ? {
          removedIngredients: Array.isArray(existing.removedIngredients)
            ? existing.removedIngredients
            : [],
          sauceCounts:
            existing.sauceCounts && typeof existing.sauceCounts === 'object'
              ? existing.sauceCounts
              : {},
          extraKeys: Array.isArray(existing.extraKeys) ? existing.extraKeys : [],
        }
      : { removedIngredients: [], sauceCounts: {}, extraKeys: [] };
  });
  const activeSlot = normalizedMenuSlots[safeMenuIndex];

  const updateActiveSlot = (updater) => {
    setMenuSlots((prev) => {
      const next = Array.from({ length: menuSlotCount }, (_, idx) => {
        const existing = prev[idx];
        return existing
          ? {
              removedIngredients: Array.isArray(existing.removedIngredients)
                ? existing.removedIngredients
                : [],
              sauceCounts:
                existing.sauceCounts && typeof existing.sauceCounts === 'object'
                  ? { ...existing.sauceCounts }
                  : {},
              extraKeys: Array.isArray(existing.extraKeys) ? [...existing.extraKeys] : [],
            }
          : { removedIngredients: [], sauceCounts: {}, extraKeys: [] };
      });
      next[safeMenuIndex] = updater(next[safeMenuIndex]);
      return next;
    });
  };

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
    isMenu && !isMultiMenu && activeMenuDrinkLabel && removedIngredients.includes(activeMenuDrinkLabel)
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

  const activeRemovedIngredients = isMultiMenu
    ? activeSlot.removedIngredients
    : removedIngredients;
  const activeSauceCounts = isMultiMenu ? activeSlot.sauceCounts : (sauceCounts || {});

  const isExtraSelectedForActive = (extra) => {
    const key = extra.id || extra.name;
    return isMultiMenu ? activeSlot.extraKeys.includes(key) : Boolean(extra.checked);
  };

  const menuSlotSummaries = isMultiMenu
    ? normalizedMenuSlots.map((slot, idx) => {
        const slotSauceCount = Object.values(slot.sauceCounts || {}).reduce(
          (sum, c) => sum + (Number(c) || 0),
          0
        );
        const slotPaidSauceCount = Math.max(0, slotSauceCount - freeSauceLimit);
        const slotExtraSauceCost = slotPaidSauceCount * extraSaucePrice;
        const slotExtrasList = availableExtras.filter((e) =>
          slot.extraKeys.includes(e.id || e.name)
        );
        const slotExtrasCost = slotExtrasList.reduce(
          (sum, e) => sum + (Number(e.price) || 0),
          0
        );
        const removedCount = slot.removedIngredients.length;
        const extrasCount = slotExtrasList.length;
        const addedPrice = slotExtrasCost + slotExtraSauceCost;
        return {
          index: idx,
          label: `${idx + 1}. Ürün`,
          removedCount,
          sauceCount: slotSauceCount,
          paidSauceCount: slotPaidSauceCount,
          extraSauceCost: slotExtraSauceCost,
          extrasList: slotExtrasList,
          extrasCount,
          extrasCost: slotExtrasCost,
          addedPrice,
          isCustomized: removedCount > 0 || slotSauceCount > 0 || extrasCount > 0,
        };
      })
    : [];

  const activeSlotSummary = isMultiMenu ? menuSlotSummaries[safeMenuIndex] : null;

  const totalSauceCount = isMultiMenu
    ? activeSlotSummary?.sauceCount || 0
    : Object.values(sauceCounts || {}).reduce((sum, c) => sum + (Number(c) || 0), 0);
  const paidSauceCount = Math.max(0, totalSauceCount - freeSauceLimit);
  const extraSauceCost = paidSauceCount * extraSaucePrice;

  const checkedExtrasList = isMultiMenu
    ? activeSlotSummary?.extrasList || []
    : availableExtras.filter((e) => e.checked);
  const selectedExtrasCount = checkedExtrasList.length;
  const extrasCost = checkedExtrasList.reduce((sum, e) => sum + (Number(e.price) || 0), 0);

  const allSlotsExtrasCost = isMultiMenu
    ? menuSlotSummaries.reduce((sum, st) => sum + st.extrasCost, 0)
    : extrasCost;
  const allSlotsExtraSauceCost = isMultiMenu
    ? menuSlotSummaries.reduce((sum, st) => sum + st.extraSauceCost, 0)
    : extraSauceCost;
  const allSlotsExtrasCount = isMultiMenu
    ? menuSlotSummaries.reduce((sum, st) => sum + st.extrasCount, 0)
    : selectedExtrasCount;

  const unitCustomizedPrice =
    Number(selectedProductForOptions.price || 0) +
    allSlotsExtrasCost +
    allSlotsExtraSauceCost +
    drinkExtraCost;

  const grandSelectionTotal = unitCustomizedPrice * productQty + suggestedDrinksCost;

  const handleToggleExtraByItem = (targetExtra) => {
    if (isMultiMenu) {
      const targetKey = targetExtra.id || targetExtra.name;
      updateActiveSlot((slot) => ({
        ...slot,
        extraKeys: slot.extraKeys.includes(targetKey)
          ? slot.extraKeys.filter((k) => k !== targetKey)
          : [...slot.extraKeys, targetKey],
      }));
      return;
    }
    setExtras((prev) =>
      prev.map((e) =>
        (e.id && e.id === targetExtra.id) || e.name === targetExtra.name
          ? { ...e, checked: !e.checked }
          : e
      )
    );
  };

  const handleAdjustSauce = (sauceKey, delta) => {
    if (isMultiMenu) {
      updateActiveSlot((slot) => {
        const current = Number(slot.sauceCounts?.[sauceKey]) || 0;
        const nextVal = Math.max(0, Math.min(20, current + delta));
        const nextCounts = { ...(slot.sauceCounts || {}) };
        if (nextVal <= 0) {
          delete nextCounts[sauceKey];
        } else {
          nextCounts[sauceKey] = nextVal;
        }
        return { ...slot, sauceCounts: nextCounts };
      });
      return;
    }
    dispatch(adjustSauceCount({ sauceKey, delta }));
  };

  const handleApplyActiveSlotToAll = () => {
    if (!isMultiMenu) return;
    const source = activeSlot;
    setMenuSlots(
      Array.from({ length: menuSlotCount }, () => ({
        removedIngredients: [...source.removedIngredients],
        sauceCounts: { ...source.sauceCounts },
        extraKeys: [...source.extraKeys],
      }))
    );
    setCopiedAllFeedback(true);
    setTimeout(() => setCopiedAllFeedback(false), 1800);
  };

  const handleResetActiveSlot = () => {
    if (!isMultiMenu) return;
    updateActiveSlot(() => ({
      removedIngredients: [],
      sauceCounts: {},
      extraKeys: [],
    }));
  };

  const rawProductIngredients = extractProductIngredients(selectedProductForOptions, allProducts);
  const productIngredients = (() => {
    if (!isMenu) return rawProductIngredients;
    if (isMultiMenu) {
      return rawProductIngredients.filter((item) => !isMenuDrinkIngredientLabel(item));
    }
    if (!activeMenuDrinkLabel) return rawProductIngredients;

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
    return next;
  })();

  const includedIngredientCount = Math.max(
    0,
    productIngredients.filter((ing) => !activeRemovedIngredients.includes(ing)).length
  );

  const inlineIngredients = productIngredients.slice(0, INLINE_INGREDIENT_LIMIT);
  const hiddenIngredientCount = Math.max(0, productIngredients.length - INLINE_INGREDIENT_LIMIT);

  const inlineSauces = availableSauces.slice(0, INLINE_SAUCE_LIMIT);
  const hiddenSauceCount = Math.max(0, availableSauces.length - INLINE_SAUCE_LIMIT);
  const hiddenSelectedSauceCount = availableSauces
    .slice(INLINE_SAUCE_LIMIT)
    .reduce((sum, s) => sum + (Number(activeSauceCounts[s.id || s.key || s.name]) || 0), 0);

  const inlineExtras = availableExtras.slice(0, INLINE_EXTRA_LIMIT);
  const hiddenExtraCount = Math.max(0, availableExtras.length - INLINE_EXTRA_LIMIT);
  const hiddenCheckedExtraCount = availableExtras
    .slice(INLINE_EXTRA_LIMIT)
    .filter((e) => isExtraSelectedForActive(e)).length;

  const handleToggleIngredient = (ingredient) => {
    if (isMenu && isLockedMenuCoreItem(ingredient)) return;
    if (isMultiMenu) {
      updateActiveSlot((slot) => ({
        ...slot,
        removedIngredients: slot.removedIngredients.includes(ingredient)
          ? slot.removedIngredients.filter((item) => item !== ingredient)
          : [...slot.removedIngredients, ingredient],
      }));
      return;
    }
    setRemovedIngredients((prev) =>
      prev.includes(ingredient)
        ? prev.filter((item) => item !== ingredient)
        : [...prev, ingredient]
    );
  };

  const handleConfirm = () => {
    const sauceLabels = {};
    const sauceImages = {};
    (saucesList || []).forEach((s) => {
      const key = s.id || s.key || s.name;
      sauceLabels[key] = s.name || s.label;
      const img = resolveSauceImage(s);
      if (img) sauceImages[key] = img;
    });

    if (isMultiMenu) {
      const menuCustomizations = normalizedMenuSlots.map((slot, idx) => {
        const slotExtras = availableExtras
          .filter((e) => slot.extraKeys.includes(e.id || e.name))
          .map((e) => ({
            id: e.id || e.name,
            name: e.name,
            price: Number(e.price) || 0,
            image: resolveExtraImage(e) || '',
          }));
        return {
          menuIndex: idx + 1,
          label: `${idx + 1}. Ürün`,
          removedIngredients: slot.removedIngredients,
          sauces: slot.sauceCounts,
          extras: slotExtras,
        };
      });

      dispatch(
        addToCart({
          product: selectedProductForOptions,
          quantity: productQty,
          menuCustomizations,
          sauces: {},
          sauceLabels,
          sauceImages,
          freeSauceLimit,
          extraSaucePrice,
          extras: [],
          drink: activeMenuDrinkLabel || null,
          drinkPrice: drinkExtraCost,
          note,
          removedIngredients: [],
        })
      );
    } else {
      const selectedExtras = extras
        .filter((e) => e.checked && e.isAvailable !== false)
        .map((e) => ({
          id: e.id || e.name,
          name: e.name,
          price: Number(e.price) || 0,
          image: resolveExtraImage(e) || '',
        }));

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
    }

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
    setActiveMenuIndex(0);
    setMenuSlots(createEmptyMenuSlots(1));
    setCopiedAllFeedback(false);
    setSuggestedDrinkCounts({});
    if (drinkOptions.length > 0) {
      setSelectedDrink(drinkOptions[0]);
    }
    setExtras((prev) => prev.map((e) => ({ ...e, checked: false })));
  };

  const hasDrinkSection = isMenu || (!isDrink && suggestedDrinks.length > 0);

  // Mobil adım adım (wizard) akışı: İçerik → Soslar → İçecek → Ekstralar
  const mobileSteps = [];
  if (productIngredients.length > 0) {
    mobileSteps.push({ id: 'ingredients', label: 'İçerik', icon: 'fa-solid fa-sliders' });
  }
  if (!isDrink) {
    mobileSteps.push({ id: 'sauces', label: 'Soslar', icon: 'fa-solid fa-bottle-droplet' });
  }
  if (hasDrinkSection) {
    mobileSteps.push({ id: 'drinks', label: 'İçecek', icon: 'fa-solid fa-glass-water' });
  }
  if (!isDrink) {
    mobileSteps.push({ id: 'extras', label: 'Ekstralar', icon: 'fa-solid fa-cheese' });
  }
  if (mobileSteps.length === 0) {
    mobileSteps.push({ id: 'note', label: 'Sipariş', icon: 'fa-solid fa-bag-shopping' });
  }

  const safeMobileStepIndex = Math.min(mobileStepIndex, mobileSteps.length - 1);
  const activeMobileStepId = mobileSteps[safeMobileStepIndex]?.id || mobileSteps[0].id;
  const isFirstMobileStep = safeMobileStepIndex <= 0;
  const isLastMobileStep = safeMobileStepIndex >= mobileSteps.length - 1;
  const nextMobileStep = !isLastMobileStep ? mobileSteps[safeMobileStepIndex + 1] : null;

  const goToMobileStep = (idx) => {
    const clamped = Math.max(0, Math.min(mobileSteps.length - 1, idx));
    setMobileStepIndex(clamped);
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const prepBadgeText = (() => {
    const raw = String(selectedProductForOptions.prepTime || '15 dk').trim();
    return /^tahmini/i.test(raw) ? raw : `Tahmini ${raw}`;
  })();

  const renderExtraCard = (extra) => {
    const extraKey = extra.id || extra.name;
    const extraImg = resolveExtraImage(extra);
    const isChecked = isExtraSelectedForActive(extra);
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
    const count = Number(activeSauceCounts[sKey]) || 0;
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
            onClick={() => handleAdjustSauce(sKey, -1)}
            className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-xs font-bold text-stone-600 transition-colors cursor-pointer"
          >
            -
          </button>
          <span className="text-xs font-black text-stone-900 w-5 text-center">
            {count}
          </span>
          <button
            type="button"
            onClick={() => handleAdjustSauce(sKey, 1)}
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
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center p-0 sm:p-3 lg:p-4 bg-stone-950/70 backdrop-blur-xs overflow-hidden animate-in fade-in duration-200"
    >
      <div className="bg-[#FAF9F7] rounded-t-[28px] sm:rounded-[28px] max-w-[720px] lg:max-w-[1060px] xl:max-w-[1140px] w-full shadow-2xl flex flex-col lg:flex-row h-[90dvh] sm:h-auto max-h-[94dvh] lg:max-h-[92dvh] overflow-hidden border-t sm:border border-stone-200/80 relative">
        {/* ================================================================= */}
        {/* SOL VİTRİN PANELİ (Mobilde Kompakt Banner, Masaüstünde Tam Vitrin) */}
        {/* ================================================================= */}
        <div className="shrink-0 lg:w-[330px] xl:w-[360px] bg-stone-950 relative overflow-hidden flex flex-col justify-between text-left h-[155px] sm:h-[180px] lg:h-auto lg:min-h-0">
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

          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/95 via-stone-950/45 to-black/30 pointer-events-none" />

          {/* Mobil Tutamaç Çizgisi */}
          <div className="lg:hidden absolute top-2 left-1/2 -translate-x-1/2 z-20 w-10 h-1 rounded-full bg-white/45 pointer-events-none" />

          {/* Üst Rozetler */}
          <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-4 pb-2 lg:p-5">
            <span className="inline-flex items-center gap-1.5 bg-stone-950/65 backdrop-blur-md text-white text-[11px] font-bold px-2.5 py-1 lg:px-3 lg:py-1.5 rounded-full border border-white/15 shadow-sm">
              <i className="fa-regular fa-clock text-amber-400 text-[10px] lg:text-[11px]"></i>
              <span>{prepBadgeText}</span>
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => dispatch(closeOptionsModal())}
                className="lg:hidden w-8 h-8 rounded-full bg-black/55 backdrop-blur-md hover:bg-black/75 text-white border border-white/20 flex items-center justify-center shadow-md cursor-pointer transition-colors"
                title="Kapat"
                aria-label="Kapat"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>
          </div>

          {/* MOBİL KOMPAKT ALT ÖZET (Tek satırda ürün + fiyat, ferah boşluk) */}
          <div className="lg:hidden relative z-10 px-4 pb-3.5 mt-auto flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <h4 className="font-black text-lg text-white leading-tight tracking-tight drop-shadow-sm truncate">
                {selectedProductForOptions.name}
              </h4>
              {(selectedProductForOptions.description || selectedProductForOptions.desc) && (
                <p className="text-stone-200/85 text-[11.5px] leading-snug line-clamp-1">
                  {selectedProductForOptions.description || selectedProductForOptions.desc}
                </p>
              )}
            </div>

            <div className="shrink-0 text-right bg-black/45 backdrop-blur-md border border-white/15 rounded-2xl px-3 py-1.5">
              <span className="block text-[9.5px] font-bold text-stone-300 leading-none">
                {portionBadgeLabel}
              </span>
              <span className="block text-base font-black text-[#FBBF24] leading-tight tracking-tight mt-0.5">
                ₺{formatTrPrice(selectedProductForOptions.price)}
              </span>
            </div>
          </div>

          {/* MASAÜSTÜ ALT ÜRÜN ÖZETİ VE BAŞLANGIÇ FİYATI KARTI (AYNEN KORUNDU) */}
          <div className="hidden lg:block relative z-10 p-5 pt-6 space-y-3 mt-auto">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white bg-emerald-600/85 backdrop-blur-md px-3 py-1 rounded-full shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-200"></span>
                <span>Taze &amp; Sıcak Servis</span>
              </span>

              <h4
                id="opt-modal-title"
                className="font-black text-[26px] text-white leading-tight tracking-tight drop-shadow-sm"
              >
                {selectedProductForOptions.name}
              </h4>

              {(selectedProductForOptions.description || selectedProductForOptions.desc) && (
                <p className="text-stone-200/90 text-xs leading-relaxed line-clamp-3">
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
          {/* Üst Başlık (Masaüstünde görünür; mobilde gereksiz yer kaplamaz) */}
          <div className="hidden lg:flex items-center justify-between px-6 py-3.5 border-b border-stone-200/70 bg-white shrink-0 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-sm shadow-sm shadow-amber-500/25 shrink-0">
                <i className="fa-solid fa-utensils"></i>
              </span>
              <div className="min-w-0">
                <h5 className="text-[17px] font-black text-stone-900 leading-tight truncate">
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
              className="flex w-9 h-9 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200/80 text-stone-500 hover:text-stone-900 items-center justify-center shrink-0 cursor-pointer transition-colors"
              title="Kapat"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>

          {/* MOBİL ADIM ÇUBUĞU (FERAH, İLERLEME ÇİZGİLİ PROFESYONEL SEKMELER) */}
          {mobileSteps.length > 1 && (
            <div className="lg:hidden shrink-0 bg-white border-b border-stone-200/80 px-4 pt-3 pb-2.5 space-y-2.5">
              {/* Üst Adım Bilgisi + İlerleme Barı */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center text-[10px]">
                    <i className={mobileSteps[safeMobileStepIndex]?.icon || 'fa-solid fa-utensils'}></i>
                  </span>
                  <span>{mobileSteps[safeMobileStepIndex]?.label}</span>
                </span>
                <span className="text-[11px] font-bold text-stone-400">
                  Adım {safeMobileStepIndex + 1} / {mobileSteps.length}
                </span>
              </div>

              <div className="w-full h-1 bg-stone-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-300"
                  style={{
                    width: `${((safeMobileStepIndex + 1) / mobileSteps.length) * 100}%`,
                  }}
                />
              </div>

              {/* Tıklanabilir Temiz Sekme Çubuğu */}
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${mobileSteps.length}, minmax(0, 1fr))` }}>
                {mobileSteps.map((step, idx) => {
                  const isCurrent = idx === safeMobileStepIndex;
                  const isCompleted = idx < safeMobileStepIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => goToMobileStep(idx)}
                      className={`py-2 px-1.5 rounded-xl text-[11px] font-extrabold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                        isCurrent
                          ? 'bg-stone-900 text-white shadow-sm'
                          : isCompleted
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                          : 'bg-stone-100/80 text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {isCompleted && (
                        <i className="fa-solid fa-check text-[9px] text-emerald-600 shrink-0" />
                      )}
                      <span className="truncate">{step.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Orta Sadeleştirilmiş İçerik */}
          <div
            ref={bodyScrollRef}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar p-4 sm:p-5 text-left touch-pan-y space-y-4"
          >
            {/* ÇOKLU MENÜ SEÇİCİ (2, 3, 4 KİŞİLİK MENÜLERDE HER ÜRÜNÜ AYRI DÜZENLEME) */}
            {isMultiMenu && (
              <div
                className={`${
                  activeMobileStepId === 'drinks' ? 'hidden lg:block' : 'block'
                } bg-white rounded-2xl border border-amber-200/90 p-3 sm:p-3.5 shadow-[0_1px_4px_rgba(245,158,11,0.08)] space-y-2.5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center text-[11px] shrink-0 shadow-xs">
                      <i className="fa-solid fa-layer-group"></i>
                    </span>
                    <div className="min-w-0">
                      <span className="block text-xs font-black text-stone-900 leading-tight">
                        Her Ürünü Ayrı Düzenle
                      </span>
                      <span className="block text-[10px] font-medium text-stone-500 leading-tight">
                        Aşağıdan ürün seçerek içerik, sos ve ekstraları tek tek belirle
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeSlotSummary?.isCustomized && (
                      <button
                        type="button"
                        onClick={handleResetActiveSlot}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[10px] font-extrabold transition-colors cursor-pointer inline-flex items-center gap-1"
                        title={`${activeMenuLabel} seçimlerini sıfırla`}
                      >
                        <i className="fa-solid fa-rotate-left text-[9px]"></i>
                        <span>Sıfırla</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleApplyActiveSlotToAll}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold transition-all cursor-pointer inline-flex items-center gap-1 ${
                        copiedAllFeedback
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                      }`}
                      title={`${activeMenuLabel} tercihlerini tüm ürünlere kopyala`}
                    >
                      <i
                        className={`fa-solid ${
                          copiedAllFeedback ? 'fa-check' : 'fa-copy'
                        } text-[9px]`}
                      ></i>
                      <span>{copiedAllFeedback ? 'Tümüne Uygulandı' : 'Tümüne Uygula'}</span>
                    </button>
                  </div>
                </div>

                <div
                  className={`grid gap-2 ${
                    menuSlotCount === 2
                      ? 'grid-cols-2'
                      : menuSlotCount === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {menuSlotSummaries.map((st) => {
                    const isActive = st.index === safeMenuIndex;
                    const compactParts = [];
                    if (st.removedCount > 0) compactParts.push(`${st.removedCount} çıkar`);
                    if (st.sauceCount > 0) compactParts.push(`${st.sauceCount} sos`);
                    if (st.extrasCount > 0) compactParts.push(`${st.extrasCount} ekstra`);
                    const statusSummary =
                      compactParts.length > 0 ? compactParts.join(' • ') : 'Standart';

                    return (
                      <button
                        key={st.label}
                        type="button"
                        onClick={() => setActiveMenuIndex(st.index)}
                        className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 min-w-0 ${
                          isActive
                            ? 'bg-amber-500 border-amber-500 text-white shadow-sm ring-2 ring-amber-400/35'
                            : st.isCustomized
                            ? 'bg-amber-50/70 border-amber-300/90 text-stone-900 hover:border-amber-400'
                            : 'bg-stone-50/80 border-stone-200/90 text-stone-800 hover:border-amber-300 hover:bg-white'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : st.isCustomized
                              ? 'bg-amber-500 text-white'
                              : 'bg-white border border-stone-200 text-stone-700'
                          }`}
                        >
                          {st.index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black truncate leading-tight">
                              {st.label}
                            </span>
                            {st.addedPrice > 0 && (
                              <span
                                className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 leading-none ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                +₺{formatShortPrice(st.addedPrice)}
                              </span>
                            )}
                          </div>
                          <span
                            className={`block text-[10px] font-semibold truncate mt-0.5 leading-tight ${
                              isActive
                                ? 'text-amber-50'
                                : st.isCustomized
                                ? 'text-amber-800'
                                : 'text-stone-400'
                            }`}
                          >
                            {statusSummary}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1. SATIR: ÜRÜN/MENÜ İÇERİĞİ + SOS TERCİHİ */}
            <div
              className={`${
                activeMobileStepId === 'ingredients' || activeMobileStepId === 'sauces'
                  ? 'grid'
                  : 'hidden lg:grid'
              } grid-cols-1 lg:grid-cols-2 gap-3 items-stretch`}
            >
              {productIngredients.length > 0 && (
                <div
                  className={`${
                    activeMobileStepId === 'ingredients' ? 'flex' : 'hidden lg:flex'
                  } bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex-col justify-between gap-2.5`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 truncate">
                        {isMultiMenu
                          ? `${activeMenuLabel} İçeriği`
                          : isMenu
                          ? 'Menü İçeriği'
                          : 'Ürün İçeriği'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-medium shrink-0">
                        • {includedIngredientCount} malzeme dahil
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {activeRemovedIngredients.length > 0 && (
                        <span className="text-[10px] font-bold bg-rose-50 text-rose-600 border border-rose-200 px-2 py-0.5 rounded-full">
                          {activeRemovedIngredients.length} çıkarıldı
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
                      const isLocked = isMenu && isLockedMenuCoreItem(ing);
                      const isRemoved = !isLocked && activeRemovedIngredients.includes(ing);
                      if (isLocked) {
                        return (
                          <span
                            key={ing}
                            title="Menünün ana içeriğidir, çıkarılamaz"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border bg-amber-50/70 border-amber-200/80 text-stone-700 cursor-default select-none"
                          >
                            <i className="fa-solid fa-lock text-[9px] text-amber-600" />
                            <span>{ing}</span>
                          </span>
                        );
                      }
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
                  activeMobileStepId === 'sauces' ? 'flex' : 'hidden lg:flex'
                } ${
                  productIngredients.length > 0 ? '' : 'lg:col-span-2'
                } bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex-col justify-between gap-2.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 truncate">
                      {isMultiMenu ? `${activeMenuLabel} Sosu` : 'Sos Tercihi'}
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
            <div
              className={`${
                activeMobileStepId === 'extras' ? 'block' : 'hidden lg:block'
              } bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-3`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <span className="text-xs sm:text-[13px] font-extrabold text-stone-900">
                    {isMultiMenu ? `${activeMenuLabel} Ekstra Lezzetleri` : 'Ekstra Lezzetler'}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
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

                  {isMultiMenu && allSlotsExtrasCount > selectedExtrasCount && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                      Tüm Ürünler: +₺{formatShortPrice(allSlotsExtrasCost)}
                    </span>
                  )}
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
            <div
              className={`${
                activeMobileStepId === 'drinks' ||
                activeMobileStepId === 'extras' ||
                activeMobileStepId === 'note'
                  ? 'grid'
                  : 'hidden lg:grid'
              } grid-cols-1 lg:grid-cols-12 gap-3 items-stretch`}
            >
              {hasDrinkSection && (
                <div
                  className={`${
                    activeMobileStepId === 'drinks' ? 'flex' : 'hidden lg:flex'
                  } lg:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 text-amber-500 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                        <path d="M6 8h12l-1.4 11.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8L6 8Z" />
                        <path d="M5 8h14" />
                        <path d="m12 8 1.5-5H17" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                        {isMenu ? 'Seçili İçecek' : 'Ekstra İçecek'}
                      </span>
                      <span className="block text-xs sm:text-[13px] font-black text-stone-900 truncate">
                        {isMenu
                          ? isMenuDrinkRemoved
                            ? 'İçecek Çıkarıldı'
                            : activeMenuDrinkLabel
                          : totalSuggestedDrinkCount > 0
                          ? `${totalSuggestedDrinkCount} İçecek (+₺${formatShortPrice(
                              suggestedDrinksCost
                            )})`
                          : 'İçecek Seçilmedi'}
                      </span>
                      {selectedSuggestedDrinks.length > 0 && (
                        <span className="block text-[11px] font-semibold text-amber-700 truncate mt-0.5">
                          {selectedSuggestedDrinks
                            .map((e) => `${e.quantity}× ${e.product.name}`)
                            .join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:ml-auto">
                    {isMenu && (
                      <button
                        type="button"
                        onClick={() => setActiveOverlay('menuDrink')}
                        className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 text-xs font-extrabold text-stone-800 whitespace-nowrap transition-colors cursor-pointer"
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
                        className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-amber-100/85 hover:bg-amber-200/85 text-amber-900 border border-amber-200/90 text-xs font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>+ Ekstra İçecek</span>
                        {totalSuggestedDrinkCount > 0 && (
                          <span className="bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none">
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
                  activeMobileStepId === 'extras' || activeMobileStepId === 'note'
                    ? 'flex'
                    : 'hidden lg:flex'
                } ${
                  hasDrinkSection ? 'lg:col-span-5' : 'lg:col-span-12'
                } bg-white rounded-2xl border border-stone-200/80 p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex-col justify-center gap-1.5`}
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
          {/* SABİT ALT BAR: MOBİL ADIM GEÇİŞİ / MASAÜSTÜ SEPETE EKLE        */}
          {/* =============================================================== */}
          {/* MOBİL ALT BAR (ARA ADIMLARDA GERİ + DEVAM ET; SON ADIMDA SEPETE EKLE) */}
          <div className="flex lg:hidden shrink-0 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-white border-t border-stone-200/80 shadow-[0_-6px_24px_rgba(15,23,42,0.06)] z-10 items-center justify-between gap-2.5">
            {!isFirstMobileStep && (
              <button
                type="button"
                onClick={() => goToMobileStep(safeMobileStepIndex - 1)}
                className="h-12 px-3.5 rounded-2xl bg-stone-100 hover:bg-stone-200 border border-stone-200/90 text-stone-700 font-extrabold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
              >
                <i className="fa-solid fa-arrow-left text-[11px]"></i>
                <span>Geri</span>
              </button>
            )}

            {!isLastMobileStep ? (
              <button
                type="button"
                onClick={() => goToMobileStep(safeMobileStepIndex + 1)}
                className="flex-1 h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black px-4 shadow-md shadow-amber-500/25 text-sm transition-all flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99]"
              >
                <span className="truncate">
                  Devam Et{nextMobileStep ? `: ${nextMobileStep.label}` : ''}
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0 bg-white/20 px-2.5 py-1 rounded-xl text-xs font-black">
                  <span>₺{formatTrPrice(grandSelectionTotal)}</span>
                  <i className="fa-solid fa-arrow-right text-[11px]"></i>
                </span>
              </button>
            ) : (
              <>
                <div className="h-12 px-1 rounded-2xl bg-stone-50 border border-stone-200/90 flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setProductQty((q) => Math.max(1, q - 1))}
                    className="w-8 h-9 rounded-xl hover:bg-stone-200/70 text-stone-600 font-bold text-sm flex items-center justify-center cursor-pointer"
                    aria-label="Adet azalt"
                  >
                    -
                  </button>
                  <span className="w-6 text-center text-sm font-black text-stone-900">
                    {productQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProductQty((q) => Math.min(50, q + 1))}
                    className="w-8 h-9 rounded-xl hover:bg-amber-100 text-amber-600 font-black text-sm flex items-center justify-center cursor-pointer"
                    aria-label="Adet artır"
                  >
                    +
                  </button>
                </div>

                {selectedProductForOptions.isAvailable !== false ? (
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="flex-1 h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black px-4 shadow-md shadow-amber-500/25 text-sm transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                  >
                    <i className="fa-solid fa-bag-shopping text-xs"></i>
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
              </>
            )}
          </div>

          {/* MASAÜSTÜ ALT BAR (AYNEN KORUNDU) */}
          <div className="hidden lg:flex shrink-0 px-4 sm:px-6 py-3 bg-white border-t border-stone-200/80 z-10 items-center justify-between gap-3 sm:gap-5">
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
            <div
              className={`bg-white rounded-3xl border border-stone-200 shadow-2xl w-full ${
                activeOverlay === 'extraDrinks' || activeOverlay === 'menuDrink'
                  ? 'max-w-3xl'
                  : 'max-w-2xl'
              } max-h-[88dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150`}
            >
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
                        ? isMultiMenu
                          ? `${activeMenuLabel} — Tüm Sos Tercihleri`
                          : 'Tüm Sos Tercihleri'
                        : activeOverlay === 'extras'
                        ? isMultiMenu
                          ? `${activeMenuLabel} — Tüm Ekstra Lezzetler`
                          : 'Tüm Ekstra Lezzetler'
                        : isMultiMenu
                        ? `${activeMenuLabel} İçeriğini Düzenle`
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
                          ? `${isMultiMenu ? 'Her ürün için ilk' : 'İlk'} ${freeSauceLimit} adet sos ücretsiz, sonrası +₺${formatShortPrice(extraSaucePrice)}`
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

              {/* Üst Pencere İçi Hızlı Menü Sekmeleri (1. Menü / 2. Menü / 3. Menü / 4. Menü) */}
              {isMultiMenu &&
                (activeOverlay === 'ingredients' ||
                  activeOverlay === 'sauces' ||
                  activeOverlay === 'extras') && (
                  <div className="px-4 sm:px-5 py-2.5 bg-stone-50/90 border-b border-stone-100 shrink-0 flex flex-wrap items-center gap-1.5">
                    {menuSlotSummaries.map((st) => {
                      const isActive = st.index === safeMenuIndex;
                      const badgeCount =
                        activeOverlay === 'ingredients'
                          ? st.removedCount
                          : activeOverlay === 'sauces'
                          ? st.sauceCount
                          : st.extrasCount;
                      return (
                        <button
                          key={st.label}
                          type="button"
                          onClick={() => setActiveMenuIndex(st.index)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                            isActive
                              ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                              : 'bg-white text-stone-700 border-stone-200 hover:border-amber-300'
                          }`}
                        >
                          <span>{st.label}</span>
                          {badgeCount > 0 && (
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none ${
                                isActive
                                  ? 'bg-white/25 text-white'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* Ekstra İçecek Arama Çubuğu & Seçili Özet */}
              {activeOverlay === 'extraDrinks' && (
                <div className="px-4 sm:px-5 py-3 bg-stone-50/90 border-b border-stone-100 shrink-0 space-y-2.5">
                  {suggestedDrinks.length > 6 && (
                    <div className="relative">
                      <i className="fa-solid fa-magnifying-glass text-stone-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={drinkSearch}
                        onChange={(e) => setDrinkSearch(e.target.value)}
                        placeholder="İçecek ara (Örn: Ayran, Pepsi, Soda, Şalgam)..."
                        className="w-full bg-white border border-stone-200 focus:border-amber-400 rounded-xl pl-9 pr-3.5 py-2 text-xs font-medium text-stone-800 focus:outline-none shadow-2xs"
                      />
                    </div>
                  )}

                  {selectedSuggestedDrinks.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedSuggestedDrinks.map(({ product: d, quantity }) => (
                        <span
                          key={d.id}
                          className="inline-flex items-center gap-1.5 bg-amber-100/90 text-amber-950 border border-amber-300/80 text-[11px] font-extrabold pl-2.5 pr-1.5 py-1 rounded-full"
                        >
                          <span>{quantity}× {d.name}</span>
                          <button
                            type="button"
                            onClick={() => handleAdjustSuggestedDrink(d.id, -quantity)}
                            className="w-4 h-4 rounded-full bg-amber-500/20 hover:bg-amber-500 hover:text-white text-amber-900 flex items-center justify-center text-[9px] cursor-pointer transition-colors"
                            title="Kaldır"
                          >
                            <i className="fa-solid fa-xmark" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Üst Pencere Gövdesi */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 bg-[#FAF9F7]">
                {/* 1) EKSTRA İÇECEKLER — FERAH KUTU KUTU KARTLAR */}
                {activeOverlay === 'extraDrinks' && (
                  filteredSuggestedDrinks.length === 0 ? (
                    <div className="text-center py-10 text-xs text-stone-400 font-medium">
                      Aramanızla eşleşen içecek bulunamadı.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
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
                            className={`group rounded-2xl border-2 overflow-hidden flex flex-col justify-between bg-white transition-all select-none ${
                              isSelected
                                ? 'border-amber-500 ring-2 ring-amber-400/25 shadow-md'
                                : 'border-stone-200/90 hover:border-amber-300 hover:shadow-md cursor-pointer active:scale-[0.99]'
                            }`}
                          >
                            {/* Üst İçecek Görsel Alanı (Kırpılmadan Tam Net Gösterim) */}
                            <div
                              className={`relative h-28 sm:h-32 w-full p-3 flex items-center justify-center border-b transition-colors ${
                                isSelected
                                  ? 'bg-gradient-to-b from-amber-50/70 to-white border-amber-100'
                                  : 'bg-gradient-to-b from-white to-stone-50/90 border-stone-100'
                              }`}
                            >
                              <span className="absolute top-2.5 left-2.5 bg-stone-900/90 text-white text-[11px] font-black px-2 py-0.5 rounded-lg shadow-xs">
                                ₺{formatShortPrice(unitPrice)}
                              </span>

                              {isSelected && (
                                <span className="absolute top-2.5 right-2.5 bg-amber-500 text-white text-[11px] font-black px-2 py-0.5 rounded-full shadow-sm">
                                  {count}×
                                </span>
                              )}

                              <img
                                src={drinkProd.image || '/images/hero_banner.jpg'}
                                alt={drinkProd.name}
                                loading="lazy"
                                className="max-h-full max-w-full object-contain drop-shadow-xs group-hover:scale-105 transition-transform duration-300"
                                onError={(e) => {
                                  e.currentTarget.src = '/images/hero_banner.jpg';
                                }}
                              />
                            </div>

                            {/* Alt İsim + Ekle/Adet Alanı */}
                            <div className="p-3 sm:p-3.5 flex flex-col justify-between gap-2.5 flex-1 bg-white">
                              <span
                                className="text-xs sm:text-[13px] font-extrabold text-stone-900 leading-snug line-clamp-2 text-center min-h-[2.25rem] flex items-center justify-center"
                                title={drinkProd.name}
                              >
                                {drinkProd.name}
                              </span>

                              {isSelected ? (
                                <div
                                  className="w-full h-9 flex items-center justify-between bg-amber-50 border border-amber-300 rounded-xl px-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustSuggestedDrink(drinkProd.id, -1)}
                                    className="w-7 h-7 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-200/80 text-xs font-black flex items-center justify-center cursor-pointer transition-colors"
                                    aria-label={`${drinkProd.name} azalt`}
                                  >
                                    -
                                  </button>
                                  <span className="text-xs font-black text-amber-900">
                                    {count} adet
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustSuggestedDrink(drinkProd.id, 1)}
                                    className="w-7 h-7 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center justify-center cursor-pointer transition-colors"
                                    aria-label={`${drinkProd.name} artır`}
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <span className="w-full h-9 rounded-xl bg-amber-50 group-hover:bg-amber-500 text-amber-800 group-hover:text-white border border-amber-200/80 group-hover:border-amber-500 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all">
                                  <i className="fa-solid fa-plus text-[10px]" />
                                  <span>Ekle</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* 2) MENÜYE DAHİL İÇECEK — FERAH KUTU KARTLAR */}
                {activeOverlay === 'menuDrink' && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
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
                          className={`group rounded-2xl border-2 overflow-hidden flex flex-col justify-between bg-white text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'border-amber-500 ring-2 ring-amber-400/25 shadow-md'
                              : 'border-stone-200/90 hover:border-amber-300 hover:shadow-md'
                          }`}
                        >
                          <div
                            className={`relative h-28 sm:h-32 w-full p-3 flex items-center justify-center border-b ${
                              isSelected
                                ? 'bg-gradient-to-b from-amber-50/70 to-white border-amber-100'
                                : 'bg-gradient-to-b from-white to-stone-50/90 border-stone-100'
                            }`}
                          >
                            {isSelected && (
                              <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-amber-500 text-white text-[11px] flex items-center justify-center shadow-sm">
                                <i className="fa-solid fa-check" />
                              </span>
                            )}

                            {drImg && (
                              <img
                                src={drImg}
                                alt={dr.name}
                                className="max-h-full max-w-full object-contain drop-shadow-xs group-hover:scale-105 transition-transform duration-300"
                              />
                            )}
                          </div>

                          <div className="p-3 sm:p-3.5 flex flex-col justify-between gap-2.5 flex-1 w-full bg-white">
                            <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 leading-snug line-clamp-2 min-h-[2.25rem] flex items-center justify-center">
                              {dr.name}
                            </span>

                            <span
                              className={`w-full h-9 rounded-xl text-xs font-black flex items-center justify-center ${
                                isSelected
                                  ? 'bg-amber-500 text-white'
                                  : drPrice > 0
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              }`}
                            >
                              {drPrice > 0 ? `+₺${formatShortPrice(drPrice)}` : 'Menüye Dahil'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 3) TÜM ÜRÜN / MENÜ İÇERİĞİ */}
                {activeOverlay === 'ingredients' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {productIngredients.map((ing) => {
                      const isLocked = isMenu && isLockedMenuCoreItem(ing);
                      const isRemoved = !isLocked && activeRemovedIngredients.includes(ing);
                      if (isLocked) {
                        return (
                          <div
                            key={ing}
                            title="Menünün ana içeriğidir, çıkarılamaz"
                            className="flex items-center justify-between px-3.5 py-3 rounded-2xl border bg-amber-50/60 border-amber-200/80 text-stone-800 cursor-default select-none"
                          >
                            <span className="text-xs font-extrabold inline-flex items-center gap-2">
                              <i className="fa-solid fa-lock text-[10px] text-amber-600" />
                              <span>{ing}</span>
                            </span>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100/90 text-amber-800">
                              Sabit • Dahil
                            </span>
                          </div>
                        );
                      }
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
                      ? `${isMultiMenu ? `${activeMenuLabel}: ` : ''}${totalSauceCount} adet sos seçildi${extraSauceCost > 0 ? ` (+₺${formatShortPrice(extraSauceCost)})` : ' (Ücretsiz)'}`
                      : `${isMultiMenu ? `${activeMenuLabel}: ` : ''}Sos seçilmedi`
                  )}
                  {activeOverlay === 'extras' && (
                    selectedExtrasCount > 0
                      ? `${isMultiMenu ? `${activeMenuLabel}: ` : ''}${selectedExtrasCount} ekstra seçildi (+₺${formatShortPrice(extrasCost)})`
                      : `${isMultiMenu ? `${activeMenuLabel}: ` : ''}Ekstra seçilmedi`
                  )}
                  {activeOverlay === 'ingredients' && (
                    activeRemovedIngredients.length > 0
                      ? `${isMultiMenu ? `${activeMenuLabel}: ` : ''}${activeRemovedIngredients.length} malzeme çıkarıldı`
                      : `${isMultiMenu ? `${activeMenuLabel}: ` : ''}Tüm malzemeler dahil`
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
