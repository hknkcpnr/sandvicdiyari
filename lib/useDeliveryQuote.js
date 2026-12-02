'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Adres değiştikçe (debounce ile) /api/delivery/quote üzerinden
 * araç yolu mesafesi ve teslimat ücretini getirir.
 */
export default function useDeliveryQuote(address, neighborhood = '', orderAmount = 0, { enabled = true, delayMs = 700 } = {}) {
  const [state, setState] = useState({ loading: false, quote: null, error: '' });
  const reqIdRef = useRef(0);

  const cleanAddress = String(address || '').trim();
  const streetPart = cleanAddress.replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  const roundedAmount = Math.round(Number(orderAmount) || 0);

  useEffect(() => {
    if (!enabled || streetPart.length < 5) {
      setState({ loading: false, quote: null, error: '' });
      return undefined;
    }

    const reqId = ++reqIdRef.current;
    setState((prev) => ({ ...prev, loading: true, error: '' }));

    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/delivery/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: cleanAddress, neighborhood, orderAmount: roundedAmount })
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
    }, delayMs);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanAddress, neighborhood, roundedAmount, enabled]);

  return state;
}
