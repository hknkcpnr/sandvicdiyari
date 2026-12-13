export const DEFAULT_MENU_COLA_EXTRA_PRICE = 20;

export const DEFAULT_MENU_DRINK_GROUPS = {
  '1': [
    { id: 'm1-ayran', name: 'Ayran', price: 0, isAvailable: true },
    { id: 'm1-kutu-kola', name: 'Kutu Kola', price: DEFAULT_MENU_COLA_EXTRA_PRICE, isAvailable: true },
  ],
  '2': [
    { id: 'm2-ayran-2', name: '2 Ayran', price: 0, isAvailable: true },
    { id: 'm2-kola-1l', name: '1 Litre Kola', price: DEFAULT_MENU_COLA_EXTRA_PRICE, isAvailable: true },
  ],
  '3': [
    { id: 'm3-ayran-3', name: '3 Ayran', price: 0, isAvailable: true },
    { id: 'm3-kola-1l', name: '1 Litre Kola', price: DEFAULT_MENU_COLA_EXTRA_PRICE, isAvailable: true },
  ],
  '4': [
    { id: 'm4-ayran-4', name: '4 Ayran', price: 0, isAvailable: true },
    { id: 'm4-kola-25l', name: '2.5 Litre Kola', price: DEFAULT_MENU_COLA_EXTRA_PRICE, isAvailable: true },
  ],
};

export const MENU_DRINK_TIER_META = [
  { key: '1', label: '1 Kişilik Menüler', badge: 'Tek Kişilik' },
  { key: '2', label: '2 Kişilik Menüler', badge: '2 Kişilik' },
  { key: '3', label: '3 Kişilik Menüler', badge: '3 Kişilik' },
  { key: '4', label: '4 Kişilik Menüler', badge: '4 Kişilik / Aile' },
];

export function getMenuSizeTier(product) {
  const name = String(product?.name || '').toLocaleLowerCase('tr-TR');
  const endBound = '(?=$|[\\s.,;:!?)(\\-/])';
  if (new RegExp(`(^|[\\s(\\-/])(4\\s*(kişilik|kisilik|['’]?(?:lü|lu))|dörtlü|aile)${endBound}`, 'i').test(name)) return '4';
  if (new RegExp(`(^|[\\s(\\-/])(3\\s*(kişilik|kisilik|['’]?(?:lü|lu))|üçlü)${endBound}`, 'i').test(name)) return '3';
  if (new RegExp(`(^|[\\s(\\-/])(2\\s*(kişilik|kisilik|['’]?(?:li|lı))|ikili|kanka)${endBound}`, 'i').test(name)) return '2';
  if (!new RegExp(`(^|[\\s(\\-/])1\\s*(kişilik|kisilik|['’]?(?:li|lı))${endBound}`, 'i').test(name)) {
    const desc = String(product?.description || product?.desc || '').toLocaleLowerCase('tr-TR');
    const countMatch = desc.match(/(?:^|[\s(\-/])([234])\s*adet(?=$|[\s.,;:!?)(\-/])/i);
    if (countMatch) return countMatch[1];
  }
  return '1';
}

export function normalizeMenuDrinkGroups(raw) {
  const result = {};
  ['1', '2', '3', '4'].forEach((tier) => {
    const arr = raw && Array.isArray(raw[tier]) ? raw[tier] : DEFAULT_MENU_DRINK_GROUPS[tier];
    result[tier] = arr
      .map((d, idx) => ({
        id: d?.id ? String(d.id).trim().slice(0, 50) : `m${tier}-${Date.now()}-${idx}`,
        name: typeof d === 'string' ? d.trim() : String(d?.name || '').trim(),
        price: typeof d === 'object' ? Math.max(0, Math.min(500, Number(d?.price) || 0)) : 0,
        isAvailable: typeof d === 'object' && d?.isAvailable === false ? false : true,
      }))
      .filter((d) => d.name.length > 0);
  });
  return result;
}

export function isColaDrinkName(name) {
  return typeof name === 'string' && /kola|cola/i.test(name.trim());
}

export function normalizeMenuColaExtraPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return DEFAULT_MENU_COLA_EXTRA_PRICE;
  return Math.round(Math.min(500, num) * 100) / 100;
}

export function normalizeMenuDrinkList(list, prefix = 'md') {
  if (!Array.isArray(list)) return [];
  return list
    .map((d, idx) => {
      const rawPrice = typeof d === 'object' ? Number(d?.price) : 0;
      const cleanPrice = Number.isFinite(rawPrice)
        ? Math.round(Math.max(0, Math.min(500, rawPrice)) * 100) / 100
        : 0;
      return {
        id: d?.id ? String(d.id).trim().slice(0, 50) : `${prefix}-${idx + 1}`,
        name: typeof d === 'string' ? d.trim() : String(d?.name || '').trim(),
        price: cleanPrice,
        isAvailable: typeof d === 'object' && d?.isAvailable === false ? false : true,
      };
    })
    .filter((d) => d.name.length > 0);
}

export function normalizeProductMenuDrinks(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  Object.entries(raw).forEach(([key, val]) => {
    const cleanKey = String(key || '').trim();
    if (!cleanKey || !Array.isArray(val)) return;
    const normalized = normalizeMenuDrinkList(val, `pm-${cleanKey}`);
    if (normalized.length > 0) {
      result[cleanKey] = normalized;
    }
  });
  return result;
}

export function getEffectiveMenuDrinks(
  product,
  menuDrinkGroups,
  productMenuDrinks,
  { includeUnavailable = false } = {}
) {
  const productIdKey = product?.id != null ? String(product.id) : '';
  const customList =
    productIdKey &&
    productMenuDrinks &&
    typeof productMenuDrinks === 'object' &&
    Array.isArray(productMenuDrinks[productIdKey]) &&
    productMenuDrinks[productIdKey].length > 0
      ? productMenuDrinks[productIdKey]
      : null;
  const tier = getMenuSizeTier(product);
  const tierList =
    menuDrinkGroups &&
    typeof menuDrinkGroups === 'object' &&
    Array.isArray(menuDrinkGroups[tier]) &&
    menuDrinkGroups[tier].length > 0
      ? menuDrinkGroups[tier]
      : DEFAULT_MENU_DRINK_GROUPS[tier] || DEFAULT_MENU_DRINK_GROUPS['1'];
  const sourceList = customList || tierList;
  return includeUnavailable
    ? sourceList
    : sourceList.filter((d) => d && d.isAvailable !== false);
}

export function applyGlobalColaPriceToMenuGroups(groups, colaExtraPrice) {
  const safePrice = normalizeMenuColaExtraPrice(colaExtraPrice);
  const base = normalizeMenuDrinkGroups(groups);
  const result = {};
  Object.keys(DEFAULT_MENU_DRINK_GROUPS).forEach((tier) => {
    const list = Array.isArray(base[tier]) ? base[tier] : DEFAULT_MENU_DRINK_GROUPS[tier];
    result[tier] = list.map((item) =>
      isColaDrinkName(item?.name)
        ? { ...item, price: safePrice }
        : { ...item }
    );
  });
  return result;
}

export const SAUCE_IMAGE_PRESETS = [
  { id: 'ketcap', label: 'Ketçap', url: '/images/sauce_ketchup.jpg' },
  { id: 'mayonez', label: 'Mayonez', url: '/images/sauce_mayo.jpg' },
  { id: 'sarimsakli', label: 'Sarımsaklı', url: '/images/sauce_garlic_mayo.jpg' },
  { id: 'bbq', label: 'Barbekü', url: '/images/sauce_bbq.jpg' },
  { id: 'ranch', label: 'Ranch', url: '/images/sauce_ranch.jpg' },
  { id: 'aci', label: 'Acı Sos', url: '/images/sauce_hot.jpg' },
];

export function resolveSauceImage(sauce) {
  if (
    typeof sauce?.image === 'string' &&
    /^(\/(images|uploads)\/|https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(
      sauce.image.trim()
    )
  ) {
    return sauce.image.trim();
  }
  const key = `${String(sauce?.id || '')} ${String(sauce?.name || '')}`.toLocaleLowerCase('tr-TR');
  if (/sarımsak|sarimsak|garlic/.test(key)) return '/images/sauce_garlic_mayo.jpg';
  if (/ketçap|ketcap|ketchup/.test(key)) return '/images/sauce_ketchup.jpg';
  if (/mayonez|mayo/.test(key)) return '/images/sauce_mayo.jpg';
  if (/barbek|bbq/.test(key)) return '/images/sauce_bbq.jpg';
  if (/ranch/.test(key)) return '/images/sauce_ranch.jpg';
  if (/acı|aci|hot|chili|sriracha|jalapeno/.test(key)) return '/images/sauce_hot.jpg';
  return '';
}

export const EXTRA_IMAGE_PRESETS = [
  { id: 'kasar', label: 'Kaşar / Peynir', url: '/images/extra_kasar.jpg' },
  { id: 'sogan', label: 'Karamelize Soğan', url: '/images/extra_sogan.jpg' },
  { id: 'patates', label: 'Çıtır Patates', url: '/images/extra_patates.jpg' },
  { id: 'tursu', label: 'Kornişon Turşu', url: '/images/extra_tursu.jpg' },
  { id: 'jalapeno', label: 'Jalapeno', url: '/images/extra_jalapeno.jpg' },
];

export function resolveExtraImage(extra) {
  if (
    typeof extra?.image === 'string' &&
    /^(\/(images|uploads)\/|https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(
      extra.image.trim()
    )
  ) {
    return extra.image.trim();
  }
  const key = `${String(extra?.id || '')} ${String(extra?.name || '')}`.toLocaleLowerCase('tr-TR');
  if (/kaşar|kasar|cheddar|peynir|cheese/.test(key)) return '/images/extra_kasar.jpg';
  if (/soğan|sogan|onion/.test(key)) return '/images/extra_sogan.jpg';
  if (/patates|fries|çıtır|citir/.test(key)) return '/images/extra_patates.jpg';
  if (/turşu|tursu|kornişon|kornison|pickle/.test(key)) return '/images/extra_tursu.jpg';
  if (/jalapeno|jalapeño|biber/.test(key)) return '/images/extra_jalapeno.jpg';
  return '';
}

export const DEFAULT_PRODUCT_OPTIONS = {
  freeSauceLimit: 20,
  extraSaucePrice: 5,
  menuColaExtraPrice: DEFAULT_MENU_COLA_EXTRA_PRICE,
  sauces: [
    { id: 'ketcap', name: 'Ketçap', isAvailable: true, price: 0, image: '/images/sauce_ketchup.jpg' },
    { id: 'mayonez', name: 'Mayonez', isAvailable: true, price: 0, image: '/images/sauce_mayo.jpg' },
    { id: 'sarimsakli', name: 'Sarımsaklı Mayonez', isAvailable: true, price: 0, image: '/images/sauce_garlic_mayo.jpg' },
  ],
  extras: [
    { id: 'extra-kasar', name: 'Ekstra Kaşar Peyniri', price: 20, isAvailable: true, image: '/images/extra_kasar.jpg' },
    { id: 'extra-sogan', name: 'Karamelize Soğan', price: 15, isAvailable: true, image: '/images/extra_sogan.jpg' },
    { id: 'extra-patates', name: 'Ekstra Çıtır Patates', price: 50, isAvailable: true, image: '/images/extra_patates.jpg' },
  ],
  drinks: DEFAULT_MENU_DRINK_GROUPS['1'],
  menuDrinkGroups: DEFAULT_MENU_DRINK_GROUPS,
  productMenuDrinks: {},
};
