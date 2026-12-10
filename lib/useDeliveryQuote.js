'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Adres değiştikçe (debounce ile) /api/delivery/quote üzerinden
 * araç yolu mesafesi ve teslimat ücretini getirir.
 */
export default function useDeliveryQuote(
  address,
  neighborhood = '',
  orderAmount = 0,
  { enabled = true, delayMs = 700, lat = null, lng = null } = {}
) {
  const [state, setState] = useState({ loading: false, quote: null, error: '' });
  const reqIdRef = useRef(0);

  const cleanAddress = String(address || '').trim();
  const streetPart = cleanAddress.replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  const cleanRegion = String(neighborhood || '').trim();
  const hasRegion = Boolean(cleanRegion && cleanRegion !== 'Diğer / Açık Adres');
  const roundedAmount = Math.round(Number(orderAmount) || 0);
  const hasGps = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat !== null && lng !== null;

  useEffect(() => {
    if (!enabled || (!hasGps && !hasRegion && streetPart.length < 5)) {
      setState({ loading: false, quote: null, error: '' });
      return undefined;
    }

    const reqId = ++reqIdRef.current;
    setState((prev) => ({ ...prev, loading: true, error: '' }));

    const effectiveDelay = hasGps || (hasRegion && streetPart.length < 5) ? 200 : delayMs;

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/delivery/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: cleanAddress,
            neighborhood: cleanRegion,
            orderAmount: roundedAmount,
            ...(hasGps ? { lat: Number(lat), lng: Number(lng) } : {})
          })
        });
        const json = await res.json();
        if (reqId !== reqIdRef.current) return;
        if (!json?.success) {
          setState({ loading: false, quote: null, error: json?.error || 'Teslimat ücreti hesaplanamadı.' });
          return;
        }
        setState({ loading: false, quote: json.data, error: '' });
      } catch {
        if (reqId !== reqIdRef.current) return;
        setState({ loading: false, quote: null, error: 'Teslimat ücreti hesaplanamadı.' });
      }
    }, effectiveDelay);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanAddress, cleanRegion, roundedAmount, enabled, lat, lng]);

  return state;
}
