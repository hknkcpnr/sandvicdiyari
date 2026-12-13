'use client';

import { useState, useEffect } from 'react';
import { getRestaurantStatus } from '@/lib/openingHours';

/**
 * Restoran çalışma saatlerini (10:00 - 03:00 Europe/Istanbul) canlı takip eden hook.
 * Saat 03:00 - 10:00 arası otomatik olarak `isOpen: false` döner.
 */
export default function useRestaurantStatus() {
  const [status, setStatus] = useState(() => getRestaurantStatus());

  useEffect(() => {
    const sync = () => {
      setStatus(getRestaurantStatus());
    };

    const timer = setInterval(sync, 30000);
    const onVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        sync();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, []);

  return status;
}
