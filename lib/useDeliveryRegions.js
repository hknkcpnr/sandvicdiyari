'use client';

import { useState, useEffect, useMemo } from 'react';
import { resolveActiveNeighborhoods } from '@/lib/openingHours';
import { DEFAULT_DELIVERY_SETTINGS, normalizeDeliverySettings } from '@/lib/deliveryPricing';
import {
  CACHE_TTL_MEDIUM,
  fetchWithBrowserCache,
  getBrowserCache,
  invalidateBrowserCache
} from '@/lib/browserDataCache';

const CACHE_KEY = 'public_delivery_settings';

/**
 * Yönetici panelindeki dinamik bölge listesini (eklenen/kaldırılan bölgeler + min sepet tutarları)
 * önbellekli ve anlık senkronize şekilde müşteri ekranlarına sağlar.
 */
export default function useDeliveryRegions({ enabled = true, includeFallback = true } = {}) {
  const [deliverySettings, setDeliverySettings] = useState(() => {
    const cached = getBrowserCache(CACHE_KEY);
    return cached?.data ? normalizeDeliverySettings(cached.data) : DEFAULT_DELIVERY_SETTINGS;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const load = async (force = false) => {
      try {
        const res = await fetchWithBrowserCache(CACHE_KEY, '/api/admin/settings', {
          force,
          maxAgeMs: CACHE_TTL_MEDIUM,
          persist: true,
          extract: (json) => (json?.success && json?.data ? json.data : null)
        });
        if (!cancelled && res?.ok && res.data) {
          setDeliverySettings(normalizeDeliverySettings(res.data));
        }
      } catch {
        // varsayılan bölgeler kullanılmaya devam eder
      }
    };

    load(false);

    const handleRefresh = (e) => {
      if (e && e.type === 'storage' && e.key && e.key !== 'sd_delivery_regions_updated') return;
      invalidateBrowserCache(CACHE_KEY);
      load(true);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('sd_delivery_regions_updated', handleRefresh);
      window.addEventListener('storage', handleRefresh);
    }

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('sd_delivery_regions_updated', handleRefresh);
        window.removeEventListener('storage', handleRefresh);
      }
    };
  }, [enabled]);

  const regions = useMemo(
    () => resolveActiveNeighborhoods(deliverySettings, { includeFallback }),
    [deliverySettings, includeFallback]
  );

  return { regions, deliverySettings };
}
