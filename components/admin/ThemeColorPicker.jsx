'use client';

import { useState, useEffect, useRef } from 'react';
import { PANEL_THEMES, getSavedTheme, applyPanelTheme } from '@/lib/themeColors';

/**
 * Panel Renk Teması Seçici Bileşeni
 * @param {Object} props
 * @param {'dropdown' | 'grid'} [props.variant='grid'] - 'dropdown' (header için) veya 'grid' (ayarlar sayfası için)
 * @param {Function} [props.onThemeChanged]
 */
export default function ThemeColorPicker({ variant = 'grid', onThemeChanged }) {
  const [currentThemeId, setCurrentThemeId] = useState('amber');
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const saved = getSavedTheme();
    setCurrentThemeId(saved);

    const handleThemeChange = (e) => {
      if (e.detail?.id) {
        setCurrentThemeId(e.detail.id);
      }
    };
    window.addEventListener('sandwich_panel_theme_changed', handleThemeChange);
    return () => window.removeEventListener('sandwich_panel_theme_changed', handleThemeChange);
  }, []);

  // Dropdown dışına tıklandığında kapat
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleSelectTheme = (themeId) => {
    setCurrentThemeId(themeId);
    applyPanelTheme(themeId);
    if (onThemeChanged) onThemeChanged(themeId);
    if (variant === 'dropdown') setIsOpen(false);
  };

  const activeThemeObj = PANEL_THEMES.find((t) => t.id === currentThemeId) || PANEL_THEMES[0];

  // KOMPAKT RENK SEÇİCİ (INLINE POPOVER İÇİ)
  if (variant === 'inline') {
    return (
      <div className="space-y-1.5 font-poppins">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-stone-700 flex items-center gap-1.5">
            <i className="fa-solid fa-palette text-brand-600 text-xs"></i>
            <span>Tema Rengi</span>
          </span>
          <span className="text-[10px] font-medium text-stone-400">{activeThemeObj.name}</span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          {PANEL_THEMES.map((theme) => {
            const isSelected = theme.id === currentThemeId;
            const isDarkItem = theme.id === 'dark';
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleSelectTheme(theme.id)}
                title={theme.name}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${isSelected
                    ? 'ring-2 ring-offset-2 ring-amber-500 scale-105'
                    : 'opacity-85 hover:opacity-100 hover:scale-110'
                  } ${isDarkItem ? 'border border-amber-400/75' : ''}`}
                style={{ backgroundColor: theme.colorHex }}
              >
                {isSelected ? (
                  <i className={`fa-solid fa-check text-[9px] drop-shadow ${isDarkItem ? 'text-amber-400' : 'text-white'}`}></i>
                ) : isDarkItem ? (
                  <i className="fa-solid fa-moon text-[9px] text-amber-400"></i>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // HEADER İÇİN KOMPAKT AÇILIR MENÜ (DROPDOWN)
  if (variant === 'dropdown') {
    return (
      <div className="relative font-poppins" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          title={`Arayüz Renk Teması: ${activeThemeObj.name}`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100/90 hover:bg-stone-200/90 border border-stone-200/90 transition-all cursor-pointer text-xs font-bold text-stone-700 shadow-2xs active:scale-95"
        >
          <span
            className={`w-3.5 h-3.5 rounded-full shrink-0 shadow-xs flex items-center justify-center ${
              activeThemeObj.id === 'dark' ? 'border border-amber-400' : 'border border-white'
            }`}
            style={{ backgroundColor: activeThemeObj.colorHex }}
          >
            {activeThemeObj.id === 'dark' && (
              <i className="fa-solid fa-moon text-[7px] text-amber-400"></i>
            )}
          </span>
          <span className="hidden sm:inline text-[11px] font-extrabold">{activeThemeObj.name}</span>
          <i className="fa-solid fa-palette text-[11px] text-stone-400"></i>
        </button>

        {isOpen && (
          <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl p-2.5 border border-stone-200 shadow-xl z-50 animate-in fade-in duration-150 space-y-1.5">
            <div className="px-2 py-1 border-b border-stone-100 flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-stone-900 flex items-center gap-1.5">
                <i className="fa-solid fa-palette text-amber-500"></i> Arayüz Renk Paleti
              </span>
              <span className="text-[10px] text-stone-400 font-medium">Anında Değişir</span>
            </div>

            <div className="space-y-1">
              {PANEL_THEMES.map((theme) => {
                const isSelected = theme.id === currentThemeId;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => handleSelectTheme(theme.id)}
                    className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition-all cursor-pointer ${isSelected
                        ? 'bg-stone-900 text-white shadow-2xs'
                        : 'hover:bg-stone-100 text-stone-700'
                      }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-full shrink-0 shadow-xs flex items-center justify-center ${
                          theme.id === 'dark' ? 'border border-amber-400' : 'border-2 border-white'
                        }`}
                        style={{ backgroundColor: theme.colorHex }}
                      >
                        {theme.id === 'dark' && (
                          <i className="fa-solid fa-moon text-[8px] text-amber-400"></i>
                        )}
                      </span>
                      <div className="min-w-0">
                        <span className="text-xs font-bold block truncate leading-tight">
                          {theme.name}
                        </span>
                        <span className={`text-[10px] block truncate leading-tight ${isSelected ? 'text-stone-300' : 'text-stone-400'}`}>
                          {theme.desc}
                        </span>
                      </div>
                    </div>
                    {isSelected && (
                      <i className="fa-solid fa-check text-xs text-amber-400 mr-1"></i>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // AYARLAR SAYFASI İÇİN GÖRSEL MİNİ-ÖNİZLEMELİ RENK TEMA KARTLARI (GRID)
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
      {PANEL_THEMES.map((theme) => {
        const isSelected = theme.id === currentThemeId;
        const isDarkTheme = theme.id === 'dark';
        const tintRgb = theme.brandVars?.[50] || '250 250 249';
        const softRgb = theme.brandVars?.[100] || '245 245 244';
        const primaryHex = theme.colorHex;

        return (
          <button
            key={theme.id}
            type="button"
            title={`${theme.name} — ${theme.desc}`}
            onClick={() => handleSelectTheme(theme.id)}
            className={`group relative rounded-2xl border overflow-hidden transition-all duration-150 cursor-pointer flex flex-col text-left active:scale-[0.98] ${
              isSelected
                ? 'border-brand-600 ring-2 ring-brand-500/25 shadow-md bg-white'
                : 'border-stone-200/90 hover:border-brand-300 bg-white hover:shadow-xs'
            }`}
          >
            {/* Mini Arayüz Önizleme Şeridi */}
            <div
              className="h-14 w-full p-2 flex flex-col justify-between relative border-b border-black/5"
              style={{
                backgroundColor: isDarkTheme ? '#0f1116' : `rgb(${tintRgb})`
              }}
            >
              {/* Üst mini header çubuğu */}
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shadow-2xs ${
                      isDarkTheme ? 'border border-amber-400/80' : ''
                    }`}
                    style={{ backgroundColor: isDarkTheme ? '#f59e0b' : primaryHex }}
                  ></span>
                  <span
                    className="h-1.5 w-8 rounded-full"
                    style={{
                      backgroundColor: isDarkTheme ? '#334155' : `rgb(${softRgb})`
                    }}
                  ></span>
                </div>
                {isSelected ? (
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] shadow-xs"
                    style={{ backgroundColor: isDarkTheme ? '#d97706' : primaryHex }}
                  >
                    <i className="fa-solid fa-check"></i>
                  </span>
                ) : isDarkTheme ? (
                  <span className="text-[9px] text-amber-400">
                    <i className="fa-solid fa-moon"></i>
                  </span>
                ) : null}
              </div>

              {/* Alt mini kart / buton önizlemesi */}
              <div className="flex items-end gap-1.5">
                <span
                  className="h-4 flex-1 rounded-md border"
                  style={{
                    backgroundColor: isDarkTheme ? '#181c23' : '#ffffff',
                    borderColor: isDarkTheme ? '#2b313d' : 'rgba(0,0,0,0.06)'
                  }}
                ></span>
                <span
                  className="h-4 w-7 rounded-md shrink-0 shadow-2xs"
                  style={{ backgroundColor: isDarkTheme ? '#d97706' : primaryHex }}
                ></span>
              </div>
            </div>

            {/* Tema Adı & Kısa Açıklama */}
            <div className="p-2.5 space-y-0.5 flex-1 flex flex-col justify-between">
              <span className="text-[11px] font-extrabold text-stone-900 leading-snug block">
                {theme.name}
              </span>
              <span className="text-[9.5px] font-medium text-stone-400 leading-tight block">
                {theme.desc}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
