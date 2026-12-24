'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';

const COOKIE_CONSENT_KEY = 'sd_cookie_consent';

export default function CookieConsentBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  const isInternalPortal =
    typeof pathname === 'string' &&
    (pathname.startsWith('/panel') ||
      pathname.startsWith('/yonetici') ||
      pathname.startsWith('/kurye'));

  useEffect(() => {
    if (isInternalPortal || typeof window === 'undefined') {
      setVisible(false);
      return;
    }
    try {
      const saved = window.localStorage.getItem(COOKIE_CONSENT_KEY);
      if (!saved) {
        const timer = setTimeout(() => setVisible(true), 1200);
        return () => clearTimeout(timer);
      }
    } catch {}
    return undefined;
  }, [isInternalPortal]);

  if (!visible || isInternalPortal) return null;

  const handleChoice = (choice) => {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
    } catch {}
    if (choice === 'essential' && typeof window !== 'undefined' && typeof window.fbq === 'function') {
      try {
        window.fbq('consent', 'revoke');
      } catch {}
    } else if (choice === 'all' && typeof window !== 'undefined' && typeof window.fbq === 'function') {
      try {
        window.fbq('consent', 'grant');
      } catch {}
    }
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Çerez Bilgilendirmesi"
      className="fixed bottom-3 left-3 right-3 sm:right-auto sm:max-w-md z-40 bg-stone-900/95 backdrop-blur-md text-stone-100 border border-stone-700/80 rounded-2xl p-3.5 sm:p-4 shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-300"
    >
      <div className="flex items-start gap-2.5">
        <span className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 text-sm">
          <i className="fa-solid fa-cookie-bite"></i>
        </span>
        <div className="space-y-2.5 min-w-0 flex-1">
          <p className="text-[11.5px] leading-relaxed text-stone-200">
            Sipariş deneyiminizi iyileştirmek ve reklam performansını ölçmek (Meta Pixel) için çerezler kullanıyoruz. Detaylar için{' '}
            <a
              href="/kvkk#gizlilik"
              className="text-amber-400 hover:text-amber-300 font-bold underline underline-offset-2"
            >
              Çerez Politikamızı
            </a>{' '}
            inceleyebilirsiniz.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleChoice('all')}
              className="flex-1 bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs py-2 px-3 rounded-xl transition-colors cursor-pointer"
            >
              Kabul Et
            </button>
            <button
              type="button"
              onClick={() => handleChoice('essential')}
              className="flex-1 bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 font-bold text-xs py-2 px-3 rounded-xl transition-colors cursor-pointer"
            >
              Sadece Zorunlu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
