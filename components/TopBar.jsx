'use client';

import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { openTrackOrderModal } from '@/store/slices/uiSlice';
import useRestaurantStatus from '@/lib/useRestaurantStatus';
import {
  getBrowserCache,
  isBrowserCacheStale,
  fetchWithBrowserCache,
  CACHE_TTL_LONG
} from '@/lib/browserDataCache';

export default function TopBar({ previewContact = null } = {}) {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth || {});
  const isPreview = Boolean(previewContact);
  const status = useRestaurantStatus();
  const [contact, setContact] = useState({
    phone1: '0552 104 55 35',
    phone2: '0232 856 81 21',
    visible: true,
  });

  const loadContact = (force = false) => {
    const cached = getBrowserCache('site_content_contactBar');
    if (!force && cached?.data) {
      setContact(cached.data);
      if (!isBrowserCacheStale('site_content_contactBar', CACHE_TTL_LONG)) return;
    }

    fetchWithBrowserCache('site_content_contactBar', '/api/site-content?section=contactBar', {
      force: force === true,
      maxAgeMs: CACHE_TTL_LONG,
      persist: true,
      extract: (res) => res.data?.contactBar
    })
      .then((res) => {
        if (res.ok && res.data) {
          setContact(res.data);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (isPreview) return;
    loadContact(false);
    const handleStorage = (e) => {
      if (e.key === 'sandwich_site_content_updated') loadContact(true);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isPreview]);

  const effectiveContact = previewContact || contact;
  if (!isPreview && effectiveContact.visible === false) return null;

  return (
    <div className={`${isPreview ? 'block' : 'hidden md:block'} bg-stone-900 text-stone-300 text-xs py-2 px-4 border-b border-stone-800`}>
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-1.5">
        <div className="flex items-center gap-3.5 flex-wrap justify-center sm:justify-start">
          {/* Live Open / Closed Badge */}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
              status.isOpen
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${status.isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`}></span>
            <span>{status.isOpen ? 'Siparişe Açık (25-35 dk)' : 'Şu an Kapalı (10:00 Açılış)'}</span>
          </span>

          {effectiveContact.phone2 && (
            <>
              <span className="text-stone-700 hidden sm:inline">&bull;</span>
              {status.isOpen ? (
                <a
                  href={`tel:${effectiveContact.phone2.replace(/\s+/g, '')}`}
                  onClick={(e) => {
                    if (isPreview) e.preventDefault();
                  }}
                  className="hover:text-white transition-colors flex items-center gap-1.5"
                  title="Sabit Hat"
                >
                  <i className="fa-solid fa-phone text-brand-500"></i>
                  <span>{effectiveContact.phone2}</span>
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  className="text-stone-500 flex items-center gap-1.5 cursor-not-allowed opacity-55 select-none pointer-events-none"
                  title="Restoranımız saat 03:00 - 10:00 arası kapalıdır"
                >
                  <i className="fa-solid fa-phone-slash text-stone-600"></i>
                  <span className="line-through">{effectiveContact.phone2}</span>
                  <span className="text-[10px] text-stone-500">(Kapalı)</span>
                </span>
              )}
            </>
          )}

          {effectiveContact.phone1 && (
            <>
              <span className="text-stone-700 hidden sm:inline">&bull;</span>
              {status.isOpen ? (
                <a
                  href={`tel:${effectiveContact.phone1.replace(/\s+/g, '')}`}
                  onClick={(e) => {
                    if (isPreview) e.preventDefault();
                  }}
                  className="hover:text-white transition-colors flex items-center gap-1.5"
                  title="Alo Paket Cep"
                >
                  <i className="fa-solid fa-mobile-screen text-brand-500"></i>
                  <span className="font-semibold text-white">{effectiveContact.phone1}</span>
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  className="text-stone-500 flex items-center gap-1.5 cursor-not-allowed opacity-55 select-none pointer-events-none"
                  title="Restoranımız saat 03:00 - 10:00 arası kapalıdır"
                >
                  <i className="fa-solid fa-phone-slash text-stone-600"></i>
                  <span className="font-semibold text-stone-500 line-through">{effectiveContact.phone1}</span>
                  <span className="text-[10px] text-stone-500">(Kapalı)</span>
                </span>
              )}
            </>
          )}

          <span className="text-stone-700 hidden sm:inline">&bull;</span>
          {status.isOpen ? (
            <a
              href={`https://wa.me/90${(effectiveContact.phone1 || '05521045535').replace(/[^0-9]/g, '').replace(/^0/, '')}?text=Merhaba,%20Sandviç%20Diyarı'ndan%20sipariş%20vermek%20istiyorum`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (isPreview) e.preventDefault();
              }}
              className="text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1.5 font-semibold"
              title="WhatsApp Sipariş Hattı"
            >
              <i className="fa-brands fa-whatsapp text-sm"></i>
              <span>WhatsApp Sipariş</span>
            </a>
          ) : (
            <span
              aria-disabled="true"
              className="text-stone-500 flex items-center gap-1.5 cursor-not-allowed opacity-55 select-none pointer-events-none"
              title="Saat 03:00 - 10:00 arasında WhatsApp sipariş hattı kapalıdır"
            >
              <i className="fa-brands fa-whatsapp text-sm text-stone-600"></i>
              <span>WhatsApp (03:00 - 10:00 Kapalı)</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {(isPreview || !currentUser) && (
            <button
              type="button"
              onClick={() => {
                if (!isPreview) dispatch(openTrackOrderModal());
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 hover:text-amber-200 text-[11px] font-bold transition-all cursor-pointer"
              title="Sipariş No ve Telefonunuzla Siparişinizi Takip Edin"
            >
              <i className="fa-solid fa-location-crosshairs text-[10px]"></i>
              <span>Sipariş Takibi</span>
            </button>
          )}
          <span className="text-brand-400 font-semibold flex items-center gap-1.5">
            <i className="fa-solid fa-motorcycle text-brand-500"></i>
            <span>{effectiveContact.workingHours || "Torbalı / İzmir • Gece 03:00'e Kadar Paket Servis!"}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
