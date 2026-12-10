'use client';

import useDeliveryQuote from '@/lib/useDeliveryQuote';

const SOURCE_LABELS = {
  'gps-google': 'GPS konumunuzdan araç yolu (Google Haritalar)',
  'gps-osrm': 'GPS konumunuzdan araç yolu (harita rotası)',
  'gps-straight': 'GPS konumunuzdan yaklaşık araç yolu',
  'region-route': 'Seçilen bölge araç yolu mesafesi',
  'region-coords': 'Seçilen bölge koordinat mesafesi',
  google: 'Araç yolu (Google Haritalar)',
  osrm: 'Araç yolu (harita rotası)',
  'straight-line': 'Yaklaşık araç yolu',
  neighborhood: 'Mahalleye göre yaklaşık',
  default: 'Adres haritada bulunamadı, tahmini'
};

export function DeliveryQuoteBadge({ state, className = '', compact = false }) {
  const { loading, quote, error } = state || {};

  if (loading) {
    return (
      <div className={`text-[11px] text-stone-500 flex items-center gap-1.5 ${className}`}>
        <i className="fa-solid fa-spinner animate-spin text-brand-500"></i>
        <span>Dükkana olan araç yolu mesafesi hesaplanıyor...</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className={`text-[11px] text-rose-600 flex items-center gap-1.5 ${className}`}>
        <i className="fa-solid fa-circle-exclamation"></i>
        <span>{error}</span>
      </div>
    );
  }
  if (!quote) return null;
  if (!quote.enabled) {
    return (
      <div className={`text-[11px] text-emerald-700 font-bold flex items-center gap-1.5 ${className}`}>
        <i className="fa-solid fa-motorcycle"></i>
        <span>Paket servis ücretsiz</span>
      </div>
    );
  }
  if (quote.outOfRange) {
    return (
      <div className={`text-[11px] bg-rose-50 border border-rose-200 text-rose-700 font-semibold rounded-lg px-2.5 py-1.5 flex items-start gap-1.5 ${className}`}>
        <i className="fa-solid fa-ban mt-0.5"></i>
        <span>
          Adresiniz yaklaşık <strong>{quote.distanceKm} km</strong> uzaklıkta. Paket servis yalnızca{' '}
          <strong>{quote.maxKm} km</strong>&apos;ye kadar yapılmaktadır.
        </span>
      </div>
    );
  }

  const isFree = Number(quote.fee) === 0;
  if (compact) {
    return (
      <div
        className={`text-[11px] rounded-xl px-3 py-1.5 border flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 ${
          isFree ? 'bg-emerald-50/75 border-emerald-200/80 text-emerald-800' : 'bg-amber-50/75 border-amber-200/80 text-amber-900'
        } ${className}`}
        title={quote.tariff || ''}
      >
        <span className="font-bold flex items-center gap-1.5">
          <i className="fa-solid fa-route text-[10px]"></i>
          <span>
            {quote.approximate ? '~' : ''}
            {quote.distanceKm} km
            {quote.durationMin ? ` • ~${quote.durationMin} dk` : ''}
          </span>
          {quote.matchedTier && (
            <span className="text-[10px] opacity-75 font-semibold">
              ({quote.matchedTier.minKm}–{quote.matchedTier.maxKm} km)
            </span>
          )}
        </span>
        <span className="font-black">
          {isFree ? 'Teslimat Ücretsiz' : `Teslimat: +₺${Number(quote.fee).toFixed(0)}`}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`text-[11px] rounded-lg px-2.5 py-1.5 border flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
        isFree ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-900'
      } ${className}`}
      title={quote.tariff || ''}
    >
      <span className="font-bold flex items-center gap-1">
        <i className="fa-solid fa-route"></i>
        {quote.approximate ? '~' : ''}
        {quote.distanceKm} km
        {quote.durationMin ? <span className="font-medium opacity-80">• ~{quote.durationMin} dk sürüş</span> : null}
      </span>
      <span className="font-black">
        {isFree
          ? quote.freeReason === 'amount'
            ? 'Teslimat Ücretsiz (sepet tutarı)'
            : 'Teslimat Ücretsiz'
          : `Teslimat Ücreti: +₺${Number(quote.fee).toFixed(2)}`}
      </span>
      <span className="w-full text-[10px] opacity-75">
        {quote.matchedTier
          ? `${quote.matchedTier.minKm}–${quote.matchedTier.maxKm} km dilimi • `
          : ''}
        {SOURCE_LABELS[quote.source] || ''}
      </span>
    </div>
  );
}

/**
 * Kayıt formu vb. yerlerde adres girilirken anlık mesafe/ücret önizlemesi.
 */
export default function DeliveryQuotePreview({
  address,
  neighborhood = '',
  orderAmount = 0,
  className = 'mt-1.5',
  compact = false,
  lat = null,
  lng = null
}) {
  const state = useDeliveryQuote(address, neighborhood, orderAmount, { lat, lng });
  return <DeliveryQuoteBadge state={state} className={className} compact={compact} />;
}
