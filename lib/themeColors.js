export const PANEL_THEMES = [
  {
    id: 'amber',
    name: 'Kehribar & Sandviç',
    desc: 'Orijinal Sıcak Kehribar',
    colorHex: '#d97706',
    previewBg: 'bg-amber-500',
    activeClass: 'from-amber-500 to-amber-600',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    ringClass: 'ring-amber-500',
    brandVars: {
      50: '255 251 235',
      100: '254 243 199',
      200: '253 230 138',
      300: '252 211 77',
      400: '251 191 36',
      500: '245 158 11',
      600: '217 119 6',
      700: '180 83 9',
      800: '146 64 14',
      900: '120 53 15',
    },
  },
  {
    id: 'emerald',
    name: 'Zümrüt Yeşili',
    desc: 'Taze & Doğal Lezzet',
    colorHex: '#059669',
    previewBg: 'bg-emerald-600',
    activeClass: 'from-emerald-500 to-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    ringClass: 'ring-emerald-500',
    brandVars: {
      50: '236 253 245',
      100: '209 250 229',
      200: '167 243 208',
      300: '110 231 183',
      400: '52 211 153',
      500: '16 185 129',
      600: '5 150 105',
      700: '4 120 87',
      800: '6 95 70',
      900: '6 78 59',
    },
  },
  {
    id: 'indigo',
    name: 'Derin İndigo',
    desc: 'Modern & Şık Görünüm',
    colorHex: '#4f46e5',
    previewBg: 'bg-indigo-600',
    activeClass: 'from-indigo-500 to-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    ringClass: 'ring-indigo-500',
    brandVars: {
      50: '238 242 255',
      100: '224 231 255',
      200: '199 210 254',
      300: '165 180 252',
      400: '129 140 248',
      500: '99 102 241',
      600: '79 70 229',
      700: '67 56 202',
      800: '55 48 163',
      900: '49 46 129',
    },
  },
  {
    id: 'rose',
    name: 'Asil Yakut',
    desc: 'Dinamik & Sıcak Kırmızı',
    colorHex: '#e11d48',
    previewBg: 'bg-rose-600',
    activeClass: 'from-rose-500 to-rose-600',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    ringClass: 'ring-rose-500',
    brandVars: {
      50: '255 241 242',
      100: '255 228 230',
      200: '254 205 211',
      300: '253 164 175',
      400: '251 113 133',
      500: '244 63 94',
      600: '225 29 72',
      700: '190 18 60',
      800: '159 18 57',
      900: '136 19 55',
    },
  },
  {
    id: 'sky',
    name: 'Okyanus Mavisi',
    desc: 'Ferah & Berrak Gökyüzü',
    colorHex: '#0284c7',
    previewBg: 'bg-sky-600',
    activeClass: 'from-sky-500 to-sky-600',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    ringClass: 'ring-sky-500',
    brandVars: {
      50: '240 249 255',
      100: '224 242 254',
      200: '186 230 253',
      300: '125 211 252',
      400: '56 189 248',
      500: '14 165 233',
      600: '2 132 199',
      700: '3 105 161',
      800: '7 89 133',
      900: '12 74 110',
    },
  },
  {
    id: 'purple',
    name: 'Lüks Ametist',
    desc: 'Zarif & Özel Mor',
    colorHex: '#7c3aed',
    previewBg: 'bg-purple-600',
    activeClass: 'from-purple-500 to-purple-600',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    ringClass: 'ring-purple-500',
    brandVars: {
      50: '250 245 255',
      100: '243 232 255',
      200: '233 213 255',
      300: '216 180 254',
      400: '192 132 252',
      500: '168 85 247',
      600: '147 51 234',
      700: '126 34 206',
      800: '107 33 168',
      900: '88 28 135',
    },
  },
  {
    id: 'dark',
    name: 'Karbon Titanyum',
    desc: 'Karanlık & Minimalist',
    colorHex: '#181c23',
    accentHex: '#f59e0b',
    previewBg: 'bg-stone-900',
    activeClass: 'from-stone-800 to-stone-900',
    badgeClass: 'bg-stone-100 text-stone-900 border-stone-300',
    ringClass: 'ring-amber-500',
    brandVars: {
      50: '24 31 46',
      100: '34 43 62',
      200: '52 65 92',
      300: '148 163 184',
      400: '251 191 36',
      500: '245 158 11',
      600: '217 119 6',
      700: '251 191 36',
      800: '253 230 138',
      900: '254 243 199',
    },
  },
];

const BRAND_KEYS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];

export function getSavedTheme() {
  if (typeof window === 'undefined') return 'amber';
  try {
    return localStorage.getItem('sandwich_panel_theme') || 'amber';
  } catch {
    return 'amber';
  }
}

export function applyPanelTheme(themeId) {
  if (typeof window === 'undefined') return;
  const targetTheme = PANEL_THEMES.find((t) => t.id === themeId) || PANEL_THEMES[0];
  try {
    localStorage.setItem('sandwich_panel_theme', targetTheme.id);
    const root = document.documentElement;
    root.setAttribute('data-panel-theme', targetTheme.id);
    root.style.setProperty('--panel-accent-color', targetTheme.accentHex || targetTheme.colorHex);

    if (targetTheme.brandVars) {
      BRAND_KEYS.forEach((k) => {
        if (targetTheme.brandVars[k]) {
          root.style.setProperty(`--brand-${k}`, targetTheme.brandVars[k]);
        }
      });
    }

    // Tüm açık bileşenleri bilgilendir
    window.dispatchEvent(
      new CustomEvent('sandwich_panel_theme_changed', { detail: targetTheme })
    );
  } catch (e) {}
}

export function clearPanelTheme() {
  if (typeof window === 'undefined') return;
  try {
    const root = document.documentElement;
    root.removeAttribute('data-panel-theme');
    root.style.removeProperty('--panel-accent-color');
    BRAND_KEYS.forEach((k) => root.style.removeProperty(`--brand-${k}`));
  } catch (e) {}
}
