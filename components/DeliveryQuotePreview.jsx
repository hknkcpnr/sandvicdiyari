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

function RegionMismatchAlert({ regionCheck, onSelectDetectedRegion }) {
  if (
    !regionCheck ||
    (regionCheck.status !== 'mismatch_gps' && regionCheck.status !== 'mismatch_address') ||
    !regionCheck.warningMessage
  ) {
    return null;
  }

  return (
    <div className="w-full mt-1.5 rounded-lg bg-amber-50 border border-amber-300/90 px-2.5 py-1.5 text-[10.5px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
      <span className="flex items-start gap-1.5 font-semibold leading-snug">
        <i className="fa-solid fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0"></i>
        <span>{regionCheck.warningMessage}</span>
      </span>
      {typeof onSelectDetectedRegion === 'function' && regionCheck.detectedNeighborhood && (
        <button
          type="button"
          onClick={() => onSelectDetectedRegion(regionCheck.detectedNeighborhood)}
          className="shrink-0 px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-extrabold text-[10px] transition-colors cursor-pointer"
        >
          Bölgeyi Düzelt ({regionCheck.detectedNeighborhood.replace(/\(.*?\)/g, '').trim()})
        </button>
      )}
    </div>
  );
}

export function DeliveryQuoteBadge({
  state,
  className = '',
  compact = false,
  orderAmount = 0,
  hideDistance = false,
  onSelectDetectedRegion = null
}) {
  const { loading, quote, error } = state || {};

  if (loading) {
    return (
      <div className={`text-[11px] text-stone-500 flex items-center gap-1.5 ${className}`}>
        <i className="fa-solid fa-spinner animate-spin text-brand-500"></i>
        <span>
          {hideDistance
            ? 'Bölge ve teslimat bilgileri kontrol ediliyor...'
            : 'Dükkana olan araç yolu mesafesi hesaplanıyor...'}
        </span>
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

  const regionCheck = quote.regionCheck || null;
  const effectiveMinOrder = Math.max(
    Number(quote.regionMinOrder) || 0,
    Number(quote.minOrderAmount) || 0
  );

  if (!quote.enabled) {
    return (
      <div className={`space-y-1 ${className}`}>
        <div className="text-[11px] text-emerald-700 font-bold flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <i className="fa-solid fa-motorcycle"></i>
            <span>Paket servis ücretsiz</span>
          </span>
          {effectiveMinOrder > 0 && (
            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200/80">
              Min. Sipariş: ₺{effectiveMinOrder}
            </span>
          )}
        </div>
        <RegionMismatchAlert regionCheck={regionCheck} onSelectDetectedRegion={onSelectDetectedRegion} />
      </div>
    );
  }

  if (quote.outOfRange) {
    return (
      <div className={`space-y-1 ${className}`}>
        <div className="text-[11px] bg-rose-50 border border-rose-200 text-rose-700 font-semibold rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
          <i className="fa-solid fa-ban mt-0.5"></i>
          <span>
            {hideDistance ? (
              'Seçtiğiniz bölge veya adres şu an paket servis alanımız dışındadır.'
            ) : (
              <>
                Adresiniz yaklaşık <strong>{quote.distanceKm} km</strong> uzaklıkta. Paket servis yalnızca{' '}
                <strong>{quote.maxKm} km</strong>&apos;ye kadar yapılmaktadır.
              </>
            )}
          </span>
        </div>
        <RegionMismatchAlert regionCheck={regionCheck} onSelectDetectedRegion={onSelectDetectedRegion} />
      </div>
    );
  }

  const isFree = Number(quote.fee) === 0;
  const minOrderAmount = Math.max(0, Number(quote.minOrderAmount) || 0);
  const currentAmount = Number(orderAmount) || 0;
  const belowDistanceMin = effectiveMinOrder > 0 && currentAmount > 0 && currentAmount < effectiveMinOrder;
  const missingAmount = belowDistanceMin ? Math.max(0, effectiveMinOrder - currentAmount) : 0;

  if (hideDistance) {
    const hasExplicitMin = typeof quote.regionMinOrder === 'number' || effectiveMinOrder > 0;
    return (
      <div className={className}>
        <div
          className={`text-[11px] rounded-xl px-3 py-2 border flex flex-wrap items-center justify-between gap-x-2 gap-y-1 ${
            isFree ? 'bg-emerald-50/75 border-emerald-200/80 text-emerald-800' : 'bg-amber-50/75 border-amber-200/80 text-amber-900'
          }`}
        >
          <span className="font-bold flex items-center gap-1.5">
            <i className="fa-solid fa-motorcycle text-[11px]"></i>
            <span>
              {isFree ? 'Bölgeniz için Teslimat Ücretsiz' : `Teslimat Ücreti: +₺${Number(quote.fee).toFixed(0)}`}
            </span>
          </span>
          {hasExplicitMin && (
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${
                effectiveMinOrder === 0
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200/90'
                  : 'bg-indigo-100 text-indigo-800 border-indigo-200/80'
              }`}
            >
              {effectiveMinOrder === 0
                ? 'Alt Limit Yok (Ücretsiz)'
                : `Bölge Min. Sipariş: ₺${effectiveMinOrder.toLocaleString('tr-TR')}`}
            </span>
          )}
        </div>
        <RegionMismatchAlert regionCheck={regionCheck} onSelectDetectedRegion={onSelectDetectedRegion} />
      </div>
    );
  }

  if (compact) {
    return (
      <div className={className}>
        <div
          className={`text-[11px] rounded-xl px-3 py-1.5 border flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 ${
            isFree ? 'bg-emerald-50/75 border-emerald-200/80 text-emerald-800' : 'bg-amber-50/75 border-amber-200/80 text-amber-900'
          }`}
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
          <span className="font-black flex items-center gap-1.5">
            <span>{isFree ? 'Teslimat Ücretsiz' : `Teslimat: +₺${Number(quote.fee).toFixed(0)}`}</span>
            {effectiveMinOrder > 0 && (
              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200/80">
                Min ₺{effectiveMinOrder}
              </span>
            )}
          </span>
        </div>
        <RegionMismatchAlert regionCheck={regionCheck} onSelectDetectedRegion={onSelectDetectedRegion} />
      </div>
    );
  }

  return (
    <div className={className}>
      <div
        className={`text-[11px] rounded-lg px-2.5 py-1.5 border flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
          belowDistanceMin
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : isFree
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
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
        {(minOrderAmount > 0 || effectiveMinOrder > 0) && (
          <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200/80">
            Min. Sipariş: ₺{effectiveMinOrder}
          </span>
        )}
        {belowDistanceMin && (
          <span className="w-full text-[11px] font-bold text-rose-700 mt-0.5 flex items-center gap-1">
            <i className="fa-solid fa-triangle-exclamation text-[10px] shrink-0"></i>
            <span>
              Bu bölge/mesafe için minimum ₺{effectiveMinOrder.toFixed(0)} sipariş şartı var. Devam etmek için sepetinize{' '}
              <strong>₺{missingAmount.toFixed(2)}</strong> daha ekleyin.
            </span>
          </span>
        )}
        <span className="w-full text-[10px] opacity-75">
          {quote.matchedTier
            ? `${quote.matchedTier.minKm}–${quote.matchedTier.maxKm} km dilimi • `
            : ''}
          {SOURCE_LABELS[quote.source] || ''}
        </span>
      </div>
      <RegionMismatchAlert regionCheck={regionCheck} onSelectDetectedRegion={onSelectDetectedRegion} />
    </div>
  );
}

/**
 * Kayıt/profil formu vb. yerlerde adres girilirken anlık bölge/ücret önizlemesi.
 */
export default function DeliveryQuotePreview({
  address,
  neighborhood = '',
  orderAmount = 0,
  className = 'mt-1.5',
  compact = false,
  hideDistance = false,
  onSelectDetectedRegion = null,
  lat = null,
  lng = null
}) {
  const state = useDeliveryQuote(address, neighborhood, orderAmount, { lat, lng });
  return (
    <DeliveryQuoteBadge
      state={state}
      className={className}
      compact={compact}
      orderAmount={orderAmount}
      hideDistance={hideDistance}
      onSelectDetectedRegion={onSelectDetectedRegion}
    />
  );
}
