'use client';

import { useState, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { openTrackOrderModal } from '@/store/slices/uiSlice';

export default function FloatingTrackOrderButton() {
  const dispatch = useDispatch();
  const { isCartOpen, isTrackOrderModalOpen } = useSelector((state) => state.ui || {});
  const [expanded, setExpanded] = useState(false);
  const containerRef = useRef(null);
  const lastPointerTypeRef = useRef('mouse');

  // Açıkken dışarıya tıklanır/dokunulursa tekrar yalnızca ikon durumuna küçült
  useEffect(() => {
    if (!expanded) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setExpanded(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [expanded]);

  if (isCartOpen || isTrackOrderModalOpen) return null;

  const handleClick = () => {
    if (lastPointerTypeRef.current !== 'mouse' && !expanded) {
      setExpanded(true);
      return;
    }
    setExpanded(false);
    dispatch(openTrackOrderModal());
  };

  return (
    <div ref={containerRef} className="hidden md:block absolute right-0 top-1/2 -translate-y-1/2 z-20">
      <button
        type="button"
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setExpanded(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setExpanded(false);
        }}
        onPointerDown={(e) => {
          lastPointerTypeRef.current = e.pointerType || 'mouse';
        }}
        onClick={handleClick}
        className="group flex items-center rounded-l-2xl bg-white/95 hover:bg-amber-50/95 border border-r-0 border-amber-300/90 shadow-[0_8px_28px_rgba(15,23,42,0.16)] backdrop-blur-md transition-all duration-300 cursor-pointer active:scale-95"
        title="Sipariş Takibi"
        aria-label="Sipariş Takibi"
        aria-expanded={expanded}
      >
        <span className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center shrink-0">
          <span className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm flex items-center justify-center">
            <i className="fa-solid fa-location-dot text-sm sm:text-base"></i>
          </span>
        </span>

        <span
          className={`overflow-hidden flex items-center transition-all duration-300 ease-out ${
            expanded ? 'max-w-[165px] opacity-100 pr-3.5' : 'max-w-0 opacity-0 pr-0'
          }`}
        >
          <span className="text-xs sm:text-[13px] font-extrabold text-stone-900 whitespace-nowrap tracking-tight">
            Sipariş Takibi
          </span>
          <i className="fa-solid fa-chevron-right text-[10px] text-amber-600 ml-1.5 shrink-0"></i>
        </span>
      </button>
    </div>
  );
}
