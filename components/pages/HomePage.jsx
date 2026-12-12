'use client';

import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  setActivePage,
  openAuthModal,
  openOptionsModal,
  setReviews
} from '@/store/slices/uiSlice';
import ProductCard from '@/components/ProductCard';
import { DEFAULT_SITE_CONTENT } from '@/lib/siteContentDefaults';
import { getRestaurantStatus, CLOSED_MESSAGE } from '@/lib/openingHours';
import {
  getBrowserCache,
  isBrowserCacheStale,
  fetchWithBrowserCache,
  CACHE_TTL_LONG,
  CACHE_TTL_MEDIUM
} from '@/lib/browserDataCache';

export default function HomePage({
  previewContent = null,
  previewSection = null,
  previewProducts = null,
  previewReviews = null
} = {}) {
  const dispatch = useDispatch();
  const isPreview = Boolean(previewContent);
  const { items: products } = useSelector((state) => state.product);
  const { reviews } = useSelector((state) => state.ui);
  const { currentUser } = useSelector((state) => state.auth);

  const [siteContent, setSiteContent] = useState(DEFAULT_SITE_CONTENT);
  const [activeReviewIndex, setActiveReviewIndex] = useState(0);
  const [isReviewHovered, setIsReviewHovered] = useState(false);

  const sourceReviews = Array.isArray(previewReviews) ? previewReviews : reviews;
  const approvedReviews = (sourceReviews || []).filter((r) => r.isApproved === true);

  useEffect(() => {
    if (approvedReviews.length <= 1 || isReviewHovered) return;
    const timer = setInterval(() => {
      setActiveReviewIndex((prev) => (prev + 1) % approvedReviews.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [approvedReviews.length, isReviewHovered]);

  useEffect(() => {
    if (activeReviewIndex >= approvedReviews.length && approvedReviews.length > 0) {
      setActiveReviewIndex(0);
    }
  }, [activeReviewIndex, approvedReviews.length]);

  // Müşteri sayfası vitrin ve içerik ayarlarını getir (önbellek tazeyse anında tarayıcıdan sunar)
  const loadSiteContent = (force = false) => {
    const cached = getBrowserCache('site_content_home');
    if (!force && cached?.data) {
      setSiteContent(cached.data);
      if (!isBrowserCacheStale('site_content_home', CACHE_TTL_LONG)) return;
    }

    fetchWithBrowserCache('site_content_home', '/api/site-content?scope=home', {
      force: force === true,
      maxAgeMs: CACHE_TTL_LONG,
      persist: true,
      extract: (res) => res.data
    })
      .then((res) => {
        if (res.ok && res.data) {
          setSiteContent(res.data);
        }
      })
      .catch((err) => console.error('Site içerik yükleme hatası:', err));
  };

  // Sadece yönetici tarafından ONAYLANMIŞ müşteri değerlendirmelerini getir
  const loadApprovedReviews = (force = false) => {
    const cached = getBrowserCache('reviews_approved');
    if (!force && cached?.data && Array.isArray(cached.data)) {
      dispatch(setReviews(cached.data));
      if (!isBrowserCacheStale('reviews_approved', CACHE_TTL_LONG)) return;
    }

    fetchWithBrowserCache('reviews_approved', '/api/reviews', {
      force: force === true,
      maxAgeMs: CACHE_TTL_LONG,
      persist: true,
      extract: (res) => res.data
    })
      .then((res) => {
        if (res.ok && Array.isArray(res.data)) {
          dispatch(setReviews(res.data));
        }
      })
      .catch((err) => console.error('Onaylı yorumlar yüklenemedi:', err));
  };

  useEffect(() => {
    if (isPreview) return;
    loadSiteContent(false);
    loadApprovedReviews(false);

    const handleFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (isBrowserCacheStale('site_content_home', CACHE_TTL_MEDIUM)) {
        loadSiteContent(true);
      }
      if (isBrowserCacheStale('reviews_approved', CACHE_TTL_MEDIUM)) {
        loadApprovedReviews(true);
      }
    };

    // Admin panelinden içerik kaydedildiğinde anında canlı güncelleme
    const handleStorageChange = (e) => {
      if (e.key === 'sandwich_site_content_updated') {
        loadSiteContent(true);
      }
      if (e.key === 'sandwich_reviews_updated') {
        loadApprovedReviews(true);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isPreview]);

  const handleCampaignOrderClick = (menu) => {
    if (isPreview) return;
    dispatch(openOptionsModal(menu));
  };

  const activeSiteContent = previewContent || siteContent;
  const effectiveProducts =
    Array.isArray(previewProducts) && previewProducts.length > 0 ? previewProducts : products;

  const hero = activeSiteContent?.hero || DEFAULT_SITE_CONTENT.hero;
  const campaignsSection = activeSiteContent?.campaignsSection || DEFAULT_SITE_CONTENT.campaignsSection;
  const newMenusSection = activeSiteContent?.newMenusSection || DEFAULT_SITE_CONTENT.newMenusSection;
  const featuresSection = activeSiteContent?.featuresSection || DEFAULT_SITE_CONTENT.featuresSection;
  const reviewsSection = activeSiteContent?.reviewsSection || DEFAULT_SITE_CONTENT.reviewsSection;

  const showSection = (sec) => !previewSection || previewSection === sec;

  // En iyi avantajlı menüler (öncelikli olarak category: 'menu' olanlar)
  const menuCategoryProducts = (effectiveProducts || []).filter((p) => p.category === 'menu');
  const bestMenus = (menuCategoryProducts.length > 0 ? menuCategoryProducts : effectiveProducts || []).slice(
    0,
    newMenusSection.itemCount || 3
  );
  const campaignDisplayProducts =
    menuCategoryProducts.length > 0
      ? menuCategoryProducts
      : isPreview
      ? (effectiveProducts || [])
      : [];

  return (
    <div id={isPreview ? undefined : 'page-home'} className="page-content animate-in fade-in duration-300 bg-stone-50">
      {/* 1. Hero Bölümü (Admin panelden gizlenebilir veya düzenlenebilir) */}
      {showSection('hero') && (isPreview || hero.visible !== false) && (
        <header className="relative bg-[#181619] text-white overflow-hidden min-h-[560px] lg:min-h-[640px] flex items-center py-16 sm:py-24">
          {/* Banner görseli */}
          <div className="absolute inset-0 z-0">
            <img
              src={hero.image || '/images/hero_sandwich_banner.jpg'}
              alt="Sandviç Diyarı Manşet"
              className="w-full h-full object-cover object-[30%_center] lg:absolute lg:top-0 lg:-left-24 xl:left-0 lg:w-auto lg:max-w-none"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/images/hero_sandwich_banner.jpg';
              }}
            />
            {/* Mobilde okunabilirlik için alttan, masaüstünde sağdan karartma */}
            <div className="absolute inset-0 bg-gradient-to-t from-[#181619] via-[#181619]/70 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#181619]/80"></div>
          </div>

          {/* Google Puan Kartı */}
          {hero.googleRatingVisible !== false && (
            <a
              id={isPreview ? undefined : 'hero-google-rating'}
              href={hero.googleRatingUrl || 'https://www.google.com/search?q=Sandvi%C3%A7+Diyar%C4%B1+Torbal%C4%B1'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (isPreview) e.preventDefault();
              }}
              className="absolute top-5 left-4 sm:top-8 sm:left-8 z-30 flex items-center gap-3 bg-white/95 backdrop-blur-md text-stone-900 pl-3 pr-4 py-3 rounded-2xl shadow-2xl shadow-black/40 border border-white/60 hover:-translate-y-0.5 hover:shadow-brand-500/20"
            >
              <div className="w-10 h-10 bg-brand-500 text-white rounded-xl flex items-center justify-center text-lg shadow-md shadow-brand-500/30 shrink-0">
                <i className="fa-solid fa-star"></i>
              </div>
              <div className="leading-tight">
                <span className="text-xs text-stone-500 flex items-center gap-1.5 font-medium">
                  <i className="fa-brands fa-google text-[11px]"></i> Google Müşteri Puanı
                </span>
                <span className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                  {hero.googleRatingScore || '4.9 / 5.0'}
                  <span className="text-brand-500 text-[10px] tracking-tight">
                    <i className="fa-solid fa-star"></i>
                    <i className="fa-solid fa-star"></i>
                    <i className="fa-solid fa-star"></i>
                    <i className="fa-solid fa-star"></i>
                    <i className="fa-solid fa-star"></i>
                  </span>
                  <span className="text-stone-500 font-medium text-xs">
                    {hero.googleRatingCount || '(2,400+ Yorum)'}
                  </span>
                </span>
              </div>
            </a>
          )}

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-20 w-full">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-start-8 lg:col-span-5 space-y-6 text-left pt-48 sm:pt-64 lg:pt-0">
                {/* Üst Rozet */}
                {hero.badgeVisible !== false && (
                  <div className="inline-flex items-center gap-2 bg-brand-500/10 border border-brand-500/30 text-brand-400 px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide uppercase">
                    <i className="fa-solid fa-fire text-brand-500 animate-pulse"></i>
                    <span>{hero.badgeText || "Torbalı / İzmir • Gece 03:00'e Kadar Paket Servis!"}</span>
                  </div>
                )}

                {/* Başlıklar */}
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-tight text-left">
                    {hero.titlePrimary || 'Acıktın mı?'}
                  </h1>
                  <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-brand-500/20 border border-brand-500/40 flex items-center justify-center text-brand-400 text-3xl shadow-lg shadow-brand-500/10 shrink-0">
                    <i className="fa-solid fa-burger animate-icon-burger"></i>
                  </div>
                </div>

                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-transparent bg-clip-text bg-gradient-to-r from-brand-400 to-amber-200 text-left">
                  {hero.titleSecondary || "Sandviç Diyarı Torbalı'da!"}
                </h2>

                <p className="text-stone-300 text-base sm:text-lg max-w-xl text-left font-light leading-relaxed">
                  {hero.description ||
                    'Özel ekmeklerle hazırlanan Maxi Karışık, Çeşme Kumru, Kasap Köfte ve avantajlı menülerle ev ve işyerlerine sıcak paket servis.'}
                </p>

                {/* Eylem Butonları */}
                <div className="flex flex-wrap justify-start gap-4 pt-2">
                  {hero.btnMenuVisible !== false && (
                    <button
                      onClick={() => {
                        if (!isPreview) dispatch(setActivePage('menu'));
                      }}
                      className="bg-brand-500 hover:bg-brand-600 text-white font-bold px-8 py-4 rounded-2xl shadow-lg shadow-brand-500/30 transition-all flex items-center gap-3 cursor-pointer"
                    >
                      <span>{hero.btnMenuText || 'Menüyü Keşfet'}</span>
                      <i className="fa-solid fa-arrow-right"></i>
                    </button>
                  )}

                  {hero.btnPhoneVisible !== false && (
                    getRestaurantStatus().isOpen ? (
                      <a
                        href={`tel:${hero.btnPhoneTel || '05521045535'}`}
                        onClick={(e) => {
                          if (isPreview) e.preventDefault();
                        }}
                        className="bg-amber-500 hover:bg-amber-400 text-stone-950 font-black px-6 py-4 rounded-2xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2.5 cursor-pointer"
                      >
                        <i className="fa-solid fa-phone-volume text-lg animate-icon-phone"></i>
                        <span>{hero.btnPhoneText || '0552 104 55 35'}</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!isPreview) alert(CLOSED_MESSAGE);
                        }}
                        className="bg-stone-800 text-stone-400 font-bold px-6 py-4 rounded-2xl border border-stone-700 transition-all flex items-center gap-2.5 cursor-pointer opacity-70"
                        title="Saat 03:00 - 10:00 arası telefon siparişi kapalıdır"
                      >
                        <i className="fa-solid fa-phone-slash text-lg text-stone-500"></i>
                        <span>{hero.btnPhoneText || '0552 104 55 35'} (Kapalı)</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* 2. Ana Sayfa Vitrini (Banner Altında: İlk Olarak En İyi Menülerimiz) */}
      {(!previewSection || previewSection !== 'hero') && (
      <section className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${previewSection ? 'py-8 space-y-8' : 'py-12 sm:py-16 space-y-16'}`}>
        {/* En İyi Menüler Alanı (Doğrudan Banner Altında) */}
        {showSection('newMenus') && (isPreview || newMenusSection.visible !== false) && (
          <div>
            <div className="flex items-end justify-between mb-4 sm:mb-6">
              <div>
                <span className="text-[11px] font-bold text-brand-600 uppercase tracking-wider block mb-0.5">
                  {newMenusSection.badgeText || 'Avantajlı Paketler'}
                </span>
                <h3 className="text-xl sm:text-2xl font-extrabold text-stone-900 tracking-tight">
                  {newMenusSection.title || 'En İyi Menülerimiz'}
                </h3>
              </div>
              {newMenusSection.btnAllVisible !== false && (
                <button
                  onClick={() => {
                    if (!isPreview) dispatch(setActivePage('menu'));
                  }}
                  className="text-xs sm:text-sm font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1 cursor-pointer transition-colors active:scale-95"
                >
                  <span>{newMenusSection.btnAllText || 'Tümünü Gör'}</span>
                  <i className="fa-solid fa-chevron-right text-[10px]"></i>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5 lg:gap-6">
              {bestMenus.map((product) => (
                <ProductCard key={product.id} product={product} previewMode={isPreview} />
              ))}
            </div>
          </div>
        )}

        {/* Kampanya Ürünleri Alanı (Canlı Veritabanı Menüleri) */}
        {showSection('campaigns') && (isPreview || campaignsSection.visible !== false) && campaignDisplayProducts.length > 0 && (
          <div>
            <div className="flex justify-between items-end mb-8">
              <div>
                <span className="text-xs font-bold text-brand-600 uppercase tracking-widest">
                  {campaignsSection.badgeText || 'Özel Fırsat Kataloğu'}
                </span>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                  {campaignsSection.title || 'Günün Kampanyalı Ürünleri'}
                </h3>
              </div>
              {campaignsSection.btnAllVisible !== false && (
                <button
                  onClick={() => {
                    if (!isPreview) dispatch(setActivePage('kampanyalar'));
                  }}
                  className="text-brand-600 hover:text-brand-700 font-bold text-sm flex items-center gap-2 cursor-pointer"
                >
                  <span>{campaignsSection.btnAllText || 'Tümünü Gör'}</span>{' '}
                  <i className="fa-solid fa-arrow-right"></i>
                </button>
              )}
            </div>

            <div className="flex flex-nowrap overflow-x-auto snap-x snap-mandatory gap-4 pb-2 no-scrollbar lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible lg:pb-0">
              {campaignDisplayProducts.slice(0, 4).map((menu) => {
                const isSoldOut = menu.isAvailable === false;
                const priceVal = Number(menu.price || 0);
                const savings = menu.oldPrice ? Math.round(Number(menu.oldPrice) - priceVal) : 0;
                return (
                  <div
                    key={menu.id}
                    className={`min-w-[260px] w-[78vw] sm:w-[44vw] md:w-[31vw] lg:w-auto lg:min-w-0 shrink-0 snap-start bg-white rounded-3xl p-4 border border-stone-200/80 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group ${
                      isSoldOut ? 'opacity-70' : ''
                    }`}
                  >
                    <div>
                      <div className="relative w-full h-44 rounded-2xl overflow-hidden mb-4 bg-stone-100">
                        <img
                          src={menu.image || '/images/hero_banner.jpg'}
                          alt={menu.name}
                          loading="lazy"
                          decoding="async"
                          className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                            isSoldOut ? 'grayscale' : ''
                          }`}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src =
                              'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=500';
                          }}
                        />
                        {menu.badge && (
                          <span className="absolute top-2.5 left-2.5 bg-white/95 backdrop-blur-md text-stone-900 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm">
                            {menu.badge}
                          </span>
                        )}
                        {savings > 0 && (
                          <span className="absolute top-2.5 right-2.5 bg-rose-600 text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-md">
                            -₺{savings} İndirim
                          </span>
                        )}
                      </div>

                      <h4 className="font-extrabold text-base text-stone-900 group-hover:text-brand-600 transition-colors leading-snug">
                        {menu.name}
                      </h4>
                      <p className="text-stone-500 text-xs mt-1.5 leading-relaxed line-clamp-2">
                        {menu.description || menu.desc}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-stone-100 flex items-center justify-between gap-2">
                      <div>
                        {menu.oldPrice && (
                          <span className="text-[11px] text-stone-400 line-through block font-medium">
                            ₺{Number(menu.oldPrice).toFixed(2)}
                          </span>
                        )}
                        <span className="text-lg font-extrabold text-brand-600">
                          ₺{priceVal.toFixed(2)}
                        </span>
                      </div>
                      {isSoldOut ? (
                        <button
                          type="button"
                          disabled
                          className="bg-stone-200 text-stone-500 px-4 py-2.5 rounded-xl text-xs font-bold cursor-not-allowed flex items-center gap-1.5"
                        >
                          <i className="fa-solid fa-ban"></i> Tükendi
                        </button>
                      ) : (
                        <button
                          onClick={() => handleCampaignOrderClick(menu)}
                          className="bg-brand-500 hover:bg-brand-600 text-white px-4 py-2.5 rounded-xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer active:scale-95"
                        >
                          <i className="fa-solid fa-plus"></i> Sepete Ekle
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. Neden Sandviç Diyarı? (Editoryal Beyaz/Krem Tasarım + Sessiz Video + Yapboz Kutuları + CTA) */}
        {showSection('features') && (isPreview || featuresSection.visible !== false) && (() => {
          const rawSectionTitle = (featuresSection.title || 'Neden Sandviç Diyarı?').replace(/sandwich/gi, 'Sandviç').trim();
          const hasNedenPrefix = /^neden\s+/i.test(rawSectionTitle);
          const titlePrefix = hasNedenPrefix ? rawSectionTitle.slice(0, rawSectionTitle.indexOf(' ') + 1) : '';
          const titleAccent = hasNedenPrefix ? rawSectionTitle.slice(rawSectionTitle.indexOf(' ') + 1) : rawSectionTitle;

          const handleGoToMenu = () => {
            dispatch(setActivePage('menu'));
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          };

          return (
          <div className="bg-[#FDFBF7] border border-stone-200/85 rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              {/* Sol: Çift Çerçeveli Temiz & Sessiz 9:16 Dikey Video (Rozetsiz) */}
              <div className="lg:col-span-4 flex justify-center">
                <div className="w-full max-w-[300px] lg:max-w-none p-1.5 bg-white rounded-[26px] border-2 border-amber-200/80 shadow-xl shadow-stone-900/10 flex">
                  <div className="w-full aspect-[9/16] lg:aspect-auto lg:h-full lg:min-h-[500px] rounded-[20px] overflow-hidden bg-white">
                    <video
                      src="/videos/intro.mp4?v=2"
                      poster="/videos/intro-poster.jpg?v=2"
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover block"
                    />
                  </div>
                </div>
              </div>

              {/* Sağ: Başlık + Yapboz (Bento) Kutuları + Sipariş Aksiyonları */}
              <div className="lg:col-span-8 flex flex-col justify-between gap-5">
                {/* Başlık & Açıklama (Rozetsiz, Turuncu Fırça Alt Çizgili) */}
                <div className="space-y-2.5 text-center lg:text-left">
                  <h3 className="text-3xl sm:text-4xl lg:text-[40px] font-black text-stone-900 tracking-tight leading-[1.12]">
                    {titlePrefix}
                    <span className="relative inline-block">
                      <span className="relative z-10">{titleAccent}</span>
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 260 16"
                        fill="none"
                        preserveAspectRatio="none"
                        className="absolute -bottom-1.5 left-0 w-full h-3 sm:h-3.5 text-orange-500/90 pointer-events-none"
                      >
                        <path
                          d="M3 11.5C62 4.5 178 2.5 257 9.5"
                          stroke="currentColor"
                          strokeWidth="5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                  </h3>
                  <p className="text-stone-600 text-xs sm:text-sm max-w-xl mx-auto lg:mx-0 leading-relaxed pt-1">
                    Taptaze günlük ekmekler, ızgarada cızırdayan köfteler ve kapına kadar sıcak ulaşan Torbalı lezzeti.
                  </p>
                </div>

                {/* Özellik Yapboz Kutuları */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-4">
                  {(featuresSection.items || []).map((feat, idx, arr) => {
                    let displayTitle = feat.title;
                    let displayDesc = feat.desc;

                    if (idx === 0) {
                      if (!displayTitle) {
                        displayTitle = 'Tazelik & Doğallık';
                      }
                      if (!displayDesc) {
                        displayDesc =
                          'Çıtır ekmeklerimiz ve yeşilliklerimiz her sabah yerel taze üreticilerden günlük gelir; tazeliği ilk lokmada hissedersiniz.';
                      }
                    } else if (idx === 1) {
                      if (!displayTitle) {
                        displayTitle = 'Ürünün Hazırlanışı & Lezzeti';
                      }
                      if (!displayDesc) {
                        displayDesc =
                          'Siparişiniz anında usta ellerde, tavada ve ızgarada cızırdayarak sıcacık pişirilir.';
                      }
                    } else if (idx === 2) {
                      if (!displayTitle) {
                        displayTitle = 'Hızlı & Sıcak Kurye';
                      }
                      if (!displayDesc) {
                        displayDesc =
                          'Özel ısı yalıtımlı çantalarımız ve seri kuryelerimizle siparişiniz hiç soğumadan en kısa sürede kapınıza teslim edilir.';
                      }
                    }

                    const isBread = idx === 0 || feat.icon?.includes('bread') || feat.icon?.includes('seedling');
                    const isPan = !isBread && (idx === 1 || feat.icon?.includes('pan') || feat.icon?.includes('fire'));
                    const isCourier = !isBread && !isPan && (idx === 2 || feat.icon?.includes('motorcycle'));
                    const isOrder = !isBread && !isPan && !isCourier && (feat.icon?.includes('bell') || feat.title?.toLowerCase().includes('sipariş'));

                    const isWideBottomTile = arr.length === 3 && idx === 2;
                    const tileSpanClass = isWideBottomTile ? 'sm:col-span-12' : 'sm:col-span-6';
                    const tileSurfaceClass =
                      idx === 0
                        ? 'bg-[#FFF9F0] border-amber-200/85 hover:border-amber-300'
                        : idx === 1
                          ? 'bg-white border-orange-200/85 hover:border-orange-300'
                          : 'bg-white border-stone-200/90 hover:border-stone-300';
                    const numberColorClass =
                      idx === 0
                        ? 'text-amber-600/80'
                        : idx === 1
                          ? 'text-orange-600/80'
                          : 'text-stone-400';
                    const badgeNum = String(idx + 1).padStart(2, '0');

                    return (
                      <div
                        key={feat.id || idx}
                        className={`group relative ${tileSpanClass} ${tileSurfaceClass} border rounded-2xl p-5 transition-all duration-200 hover:shadow-sm ${
                          isWideBottomTile
                            ? 'flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4'
                            : 'flex flex-col justify-between gap-3.5'
                        }`}
                      >
                        {!isWideBottomTile && (
                          <span
                            className={`absolute top-4 right-5 text-2xl sm:text-[28px] font-black leading-none tracking-tight ${numberColorClass} select-none`}
                          >
                            {badgeNum}
                          </span>
                        )}

                        <div className={isWideBottomTile ? 'flex items-center gap-4 min-w-0 flex-1' : 'space-y-3'}>
                          <div className="w-[62px] h-[62px] flex items-center justify-center shrink-0">
                            {isBread ? (
                              /* 1. SARI DİLİMLENEN EKMEK İKONU (GÜNLÜK MALZEME) */
                              <div className="sliced-bread-badge w-full h-full">
                        <svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                          <defs>
                            {/* Görselindeki Sıcak Altın/Sarı Tonlar */}
                            <linearGradient id={`crustGold-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FEF08A" />
                              <stop offset="35%" stopColor="#FBBF24" />
                              <stop offset="75%" stopColor="#F59E0B" />
                              <stop offset="100%" stopColor="#B45309" />
                            </linearGradient>
                            <linearGradient id={`crumbWhite-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FFFFFF" />
                              <stop offset="50%" stopColor="#FEF9C3" />
                              <stop offset="100%" stopColor="#FDE68A" />
                            </linearGradient>
                            <linearGradient id={`knifeSteel-${idx}`} x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#FFFFFF" />
                              <stop offset="60%" stopColor="#E2E8F0" />
                              <stop offset="100%" stopColor="#94A3B8" />
                            </linearGradient>
                          </defs>

                          {/* Buhar */}
                          <circle className="bread-steam steam-1" cx="44" cy="24" r="3.5" fill="#F59E0B" />
                          <circle className="bread-steam steam-2" cx="58" cy="20" r="3" fill="#D97706" />

                          {/* Kesme Tahtası */}
                          <rect x="8" y="75" width="84" height="6" rx="3" fill="#78350F" stroke="#B45309" strokeWidth="1.2" />

                          {/* Kırıntılar */}
                          <circle className="bread-crumb crumb-1" cx="58" cy="66" r="2" fill="#FBBF24" />
                          <circle className="bread-crumb crumb-2" cx="64" cy="70" r="1.6" fill="#FEF08A" />

                          {/* Ana Ekmek Somunu */}
                          <g>
                            <path d="M 18 75 C 15 54 24 38 42 38 C 52 38 58 46 60 75 Z" fill={`url(#crustGold-${idx})`} stroke="#78350F" strokeWidth="2" />
                            <path d="M 27 46 Q 34 52 36 68" stroke="#78350F" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.8" />
                            <path d="M 37 42 Q 44 48 47 66" stroke="#78350F" strokeWidth="2" strokeLinecap="round" fill="none" opacity="0.8" />
                          </g>

                          {/* Dilimlenen ve Yana Yatan Ekmek Dilimi */}
                          <g className="bread-slice">
                            <path d="M 60 75 C 60 48 54 38 68 38 C 81 38 83 54 80 75 Z" fill={`url(#crustGold-${idx})`} stroke="#78350F" strokeWidth="2" />
                            <path d="M 62 73 C 62 50 57 42 68 42 C 77 42 79 55 77 73 Z" fill={`url(#crumbWhite-${idx})`} />
                            <circle cx="68" cy="52" r="1.8" fill="#F59E0B" opacity="0.55" />
                            <circle cx="72" cy="60" r="2.2" fill="#F59E0B" opacity="0.55" />
                          </g>

                          {/* Dilimleyen Bıçak */}
                          <g className="bread-knife">
                            <path d="M 36 46 L 76 33 L 78 40 L 38 53 Z" fill={`url(#knifeSteel-${idx})`} stroke="#64748B" strokeWidth="1.2" />
                            <line x1="36" y1="46" x2="76" y2="33" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
                            <path d="M 76 33 L 94 27 C 96 26 98 28 97 30 L 95 36 C 94 38 92 39 90 40 L 78 40 Z" fill={`url(#crustGold-${idx})`} stroke="#78350F" strokeWidth="1.2" />
                            <circle cx="84" cy="33" r="1.2" fill="#18181B" />
                          </g>
                        </svg>
                      </div>
                    ) : isOrder ? (
                      /* 1. SARI SİPARİŞ İKONU */
                      <div className="order-badge-icon w-full h-full">
                        <svg viewBox="0 0 120 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                          <defs>
                            <linearGradient id={`orderGold-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FEF08A" />
                              <stop offset="35%" stopColor="#FBBF24" />
                              <stop offset="75%" stopColor="#F59E0B" />
                              <stop offset="100%" stopColor="#B45309" />
                            </linearGradient>
                          </defs>

                          {/* Sipariş Işıltıları & Ses Dalgaları */}
                          <path className="order-wave wave-1" d="M 32 32 C 30 24 35 16 44 12" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
                          <path className="order-wave wave-2" d="M 88 32 C 90 24 85 16 76 12" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
                          <circle className="order-sparkle spark-1" cx="24" cy="24" r="2.5" fill="#ffffff" />
                          <circle className="order-sparkle spark-2" cx="96" cy="22" r="3" fill="#FEF08A" />

                          {/* Zil Çanı ve Buton (Sallanan Gövde) */}
                          <g className="order-bell-ring">
                            <rect x="57" y="24" width="6" height="8" rx="2" fill="#78350F" />
                            <ellipse cx="60" cy="24" rx="5" ry="3" fill={`url(#orderGold-${idx})`} />
                            <path d="M 28 62 C 28 38 42 30 60 30 C 78 30 92 38 92 62 Z" fill={`url(#orderGold-${idx})`} stroke="#B45309" strokeWidth="1.2" />
                            <path d="M 36 58 C 36 42 46 36 60 36" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity="0.6" fill="none" />
                            <ellipse cx="60" cy="62" rx="34" ry="7" fill={`url(#orderGold-${idx})`} />
                            <ellipse cx="60" cy="63" rx="30" ry="5" fill="#78350F" />
                            <circle cx="60" cy="63" r="3.5" fill="#FEF08A" />
                          </g>

                          {/* Taban Standı */}
                          <g className="order-bell-base">
                            <ellipse cx="60" cy="74" rx="42" ry="9" fill="#18181B" stroke="#27272A" strokeWidth="2" />
                            <ellipse cx="60" cy="72" rx="38" ry="7" fill="#27272A" />
                            <ellipse cx="60" cy="70" rx="24" ry="4" fill={`url(#orderGold-${idx})`} opacity="0.9" />
                          </g>

                          {/* Sipariş Onay Rozeti (Zıplayan) */}
                          <g className="order-badge-pop">
                            <circle cx="86" cy="38" r="11" fill="#10B981" stroke="#ffffff" strokeWidth="2" />
                            <path d="M 81 38 L 84 41 L 91 34" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                          </g>
                        </svg>
                      </div>
                    ) : isPan ? (
                      /* 2. SARI PİŞİRME TAVASI İKONU */
                      <div className="pan-badge-icon w-full h-full">
                        <svg viewBox="0 0 120 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                          <defs>
                            <linearGradient id={`panGoldGrad-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FEF08A" />
                              <stop offset="35%" stopColor="#FBBF24" />
                              <stop offset="75%" stopColor="#F59E0B" />
                              <stop offset="100%" stopColor="#B45309" />
                            </linearGradient>
                          </defs>

                          {/* Buharlar */}
                          <circle className="steam-dot steam-1" cx="68" cy="34" r="3" fill="#F59E0B" />
                          <circle className="steam-dot steam-2" cx="84" cy="30" r="2.5" fill="#EA580C" />

                          {/* Havaya Zıplayan Lezzet */}
                          <g className="pan-food-flip">
                            <ellipse cx="77" cy="50" rx="14" ry="7.5" fill="#18181B" />
                            <ellipse cx="77" cy="50" rx="11" ry="5.5" fill="#F59E0B" />
                            <circle cx="77" cy="49" r="3.2" fill="#FEF08A" />
                          </g>

                          {/* Sote Yapan Tava */}
                          <g className="pan-cook-shake">
                            <path d="M 43 56 C 40 54 36 55 35 57 C 36 61 40 63 43 62 Z" fill="#78350F" />
                            <path d="M 37 57 C 26 59 16 63 8 66 C 4 67.5 3 71.5 6 73.5 C 8.5 75 13 74 17 72 C 26 68 34 65 41 63 Z" fill={`url(#panGoldGrad-${idx})`} />
                            <ellipse cx="9" cy="70" rx="2.5" ry="1.8" fill="#0b0d11" />

                            <path d="M 44 54 C 44 69 59 81 77 81 C 95 81 110 69 110 54 L 110 60 C 110 75 95 87 77 87 C 59 87 44 75 44 60 Z" fill="#92400E" />

                            <ellipse cx="77" cy="54" rx="33" ry="15" fill={`url(#panGoldGrad-${idx})`} />
                            <ellipse cx="77" cy="53" rx="28" ry="11.5" fill="#18181B" />
                            <ellipse cx="77" cy="54" rx="23" ry="8" fill="#27272A" />
                          </g>
                        </svg>
                      </div>
                    ) : isCourier ? (
                      /* 3. SARI KURYE TESLİMAT İKONU */
                      <div className="courier-badge-icon w-full h-full">
                        <svg viewBox="0 0 120 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                          <defs>
                            <linearGradient id={`courierGold-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#FEF08A" />
                              <stop offset="35%" stopColor="#FBBF24" />
                              <stop offset="75%" stopColor="#F59E0B" />
                              <stop offset="100%" stopColor="#B45309" />
                            </linearGradient>
                          </defs>

                          {/* Hız Çizgileri & Egzoz Dumanı */}
                          <circle className="exhaust-puff puff-1" cx="19" cy="70" r="3.2" fill="#FEF08A" />
                          <path className="speed-line speed-1" d="M 6 38 L 22 38" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" />
                          <path className="speed-line speed-2" d="M 2 50 L 16 50" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" />

                          {/* Arka Tekerlek */}
                          <g className="wheel-spin wheel-back">
                            <circle cx="34" cy="72" r="12" fill="#18181B" stroke="#27272A" strokeWidth="2" />
                            <circle cx="34" cy="72" r="5" fill={`url(#courierGold-${idx})`} />
                            <line x1="34" y1="62" x2="34" y2="82" stroke="#0b0d11" strokeWidth="1.3" />
                            <line x1="24" y1="72" x2="44" y2="72" stroke="#0b0d11" strokeWidth="1.3" />
                          </g>

                          {/* Ön Tekerlek */}
                          <g className="wheel-spin wheel-front">
                            <circle cx="86" cy="72" r="12" fill="#18181B" stroke="#27272A" strokeWidth="2" />
                            <circle cx="86" cy="72" r="5" fill={`url(#courierGold-${idx})`} />
                            <line x1="86" y1="62" x2="86" y2="82" stroke="#0b0d11" strokeWidth="1.3" />
                            <line x1="76" y1="72" x2="96" y2="72" stroke="#0b0d11" strokeWidth="1.3" />
                          </g>

                          {/* Yaylanan Kurye Gövdesi */}
                          <g className="scooter-ride">
                            {/* Şasi & Kaporta */}
                            <path d="M 34 68 L 52 68 L 65 58 L 78 58 L 86 38 L 80 38 L 72 54 L 56 56 L 46 64 Z" fill={`url(#courierGold-${idx})`} />
                            <path d="M 76 54 L 88 38 L 82 30 L 74 30 L 72 42 Z" fill={`url(#courierGold-${idx})`} />
                            <ellipse cx="88" cy="36" rx="3.5" ry="4.5" fill="#ffffff" />

                            {/* Gidon & Koltuk */}
                            <path d="M 75 30 L 68 24" stroke="#18181B" strokeWidth="3" strokeLinecap="round" />
                            <circle cx="67" cy="23" r="2.2" fill="#F59E0B" />
                            <path d="M 44 56 C 44 50 60 50 63 56 Z" fill="#18181B" />

                            {/* Sarı Teslimat Çantası */}
                            <g className="box-bounce">
                              <rect x="22" y="34" width="22" height="22" rx="4" fill={`url(#courierGold-${idx})`} stroke="#B45309" strokeWidth="1.2" />
                              <rect x="22" y="43" width="22" height="4" fill="#78350F" opacity="0.7" />
                              <circle cx="33" cy="45" r="2.5" fill="#FEF08A" />
                            </g>
                          </g>
                        </svg>
                      </div>
                    ) : (
                      <i className={`${feat.icon || 'fa-solid fa-seedling'} text-3xl text-amber-500`}></i>
                    )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h4 className="font-extrabold text-base sm:text-lg text-stone-900 tracking-tight pr-6">
                              {displayTitle}
                            </h4>
                            <p className="text-stone-600 text-xs sm:text-sm leading-relaxed">
                              {displayDesc}
                            </p>
                          </div>
                        </div>

                        {isWideBottomTile && (
                          <div className="w-full sm:w-auto bg-stone-50 border border-stone-200/85 rounded-xl px-4 py-2.5 shrink-0 flex flex-col justify-center">
                            <div className="flex items-center gap-1.5 text-stone-900 font-black text-sm">
                              <i className="fa-regular fa-clock text-stone-600 text-xs"></i>
                              <span>25-35 DK</span>
                            </div>
                            <span className="text-[11px] font-medium text-stone-500 mt-0.5">
                              Sıcaklık Garantili &bull; Torbalı İçi
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Alt Aksiyon Butonları & Güven Satırı */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 sm:gap-5">
                    <button
                      type="button"
                      onClick={handleGoToMenu}
                      className="inline-flex items-center justify-center gap-2 bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-red-600 text-white font-extrabold text-sm px-6 py-3 rounded-full shadow-lg shadow-orange-500/25 transition-all cursor-pointer active:scale-[0.98]"
                    >
                      <span>Hemen Sipariş Ver</span>
                      <i className="fa-solid fa-bolt text-amber-200 text-xs"></i>
                    </button>
                    <button
                      type="button"
                      onClick={handleGoToMenu}
                      className="inline-flex items-center gap-1.5 text-stone-900 hover:text-orange-600 font-extrabold text-sm border-b-2 border-stone-800 hover:border-orange-600 pb-0.5 transition-colors cursor-pointer"
                    >
                      <span>Menümüzü Keşfet</span>
                      <i className="fa-solid fa-arrow-right text-xs"></i>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2.5 gap-y-1 text-xs text-stone-500 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <i className="fa-solid fa-check text-emerald-600 text-[11px]"></i>
                      <span>Kapıda Nakit / Kart</span>
                    </span>
                    <span className="text-stone-300">&bull;</span>
                    <span className="inline-flex items-center gap-1">
                      <i className="fa-solid fa-check text-emerald-600 text-[11px]"></i>
                      <span>Günlük Taze Malzeme</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* 5. Müşteri Yorumları Vitrini */}
        {showSection('reviews') && (isPreview || reviewsSection.visible !== false) && (
          <div className="py-2">
            <div className="rounded-3xl p-6 sm:p-10 lg:p-12 border border-stone-200/80 bg-gradient-to-b from-stone-50/80 to-white shadow-xs relative overflow-hidden">
              {/* Sade Başlık Alanı */}
              <div className="text-center max-w-2xl mx-auto mb-8 space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white text-stone-700 border border-stone-200 text-xs font-semibold">
                  <i className="fa-solid fa-star text-amber-500 text-[11px]"></i>
                  <span>4.9 / 5.0 Memnuniyet</span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
                  {reviewsSection.title || 'Lezzet Severler Ne Diyor?'}
                </h3>
                <p className="text-stone-500 text-xs sm:text-sm leading-relaxed max-w-lg mx-auto">
                  {reviewsSection.subtitle ||
                    "Torbalı'da her gün yüzlerce sıcak siparişi lezzet tutkunlarıyla buluşturuyoruz."}
                </p>
              </div>

              {/* Sol: Alt Alta Yorum Kartları | Sağ: Lezzet Vitrini Görseli */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch relative z-10">
                {/* Sol Taraf: Küçülen Büyüyen Yorum Slider'ı */}
                <div
                  className="lg:col-span-7 flex flex-col justify-between gap-3"
                  onMouseEnter={() => setIsReviewHovered(true)}
                  onMouseLeave={() => setIsReviewHovered(false)}
                >
                  <div className="flex flex-col gap-3 flex-1 justify-center">
                    {(() => {
                      const total = approvedReviews.length;
                      if (total === 0) return null;

                      const visibleEntries =
                        total >= 3
                          ? [
                              {
                                review: approvedReviews[(activeReviewIndex - 1 + total) % total],
                                idx: (activeReviewIndex - 1 + total) % total
                              },
                              {
                                review: approvedReviews[activeReviewIndex],
                                idx: activeReviewIndex
                              },
                              {
                                review: approvedReviews[(activeReviewIndex + 1) % total],
                                idx: (activeReviewIndex + 1) % total
                              }
                            ]
                          : approvedReviews.map((review, idx) => ({ review, idx }));

                      const avatarThemes = [
                        {
                          gradient: 'bg-gradient-to-br from-amber-500 via-orange-500 to-red-600',
                          ring: 'ring-4 ring-orange-200/80 shadow-md shadow-orange-500/20',
                          accentLine: 'from-amber-400 via-orange-500 to-red-500'
                        },
                        {
                          gradient: 'bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600',
                          ring: 'ring-4 ring-emerald-200/80 shadow-md shadow-emerald-500/20',
                          accentLine: 'from-emerald-400 via-teal-500 to-cyan-500'
                        },
                        {
                          gradient: 'bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-600',
                          ring: 'ring-4 ring-purple-200/80 shadow-md shadow-purple-500/20',
                          accentLine: 'from-violet-400 via-purple-500 to-fuchsia-500'
                        }
                      ];

                      return visibleEntries.map(({ review, idx }) => {
                        const isActive = idx === activeReviewIndex;
                        const theme = avatarThemes[idx % avatarThemes.length];

                        return (
                          <div
                            key={`${review.id}-${idx}`}
                            onClick={() => !isActive && setActiveReviewIndex(idx)}
                            className={`bg-white rounded-3xl p-5 sm:p-6 border transition-all duration-500 ease-out flex flex-col justify-between relative overflow-hidden ${
                              isActive
                                ? 'scale-100 opacity-100 border-amber-300 shadow-lg z-20'
                                : 'scale-[0.92] opacity-60 hover:opacity-85 border-stone-200/80 shadow-xs cursor-pointer z-10'
                            }`}
                          >
                            {/* Kart Üstü Renkli İnce Çizgi Vurgusu */}
                            <div
                              className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${theme.accentLine} transition-opacity duration-500 ${
                                isActive ? 'opacity-100' : 'opacity-0'
                              }`}
                            ></div>

                            {/* Arka Planda Zarif Filigran Tırnak İkonu */}
                            <i
                              className={`fa-solid fa-quote-right text-6xl absolute -bottom-2 right-3 transition-colors pointer-events-none select-none z-0 ${
                                isActive ? 'text-amber-100/70' : 'text-stone-100'
                              }`}
                            ></i>

                            {/* Üst Kısım: Yıldızlar */}
                            <div className="space-y-3 relative z-10">
                              <div className="flex items-center gap-1.5">
                                <div className="flex text-amber-400 text-xs sm:text-sm gap-0.5">
                                  {[...Array(Number(review.rating) || 5)].map((_, i) => (
                                    <i key={i} className="fa-solid fa-star"></i>
                                  ))}
                                </div>
                                <span className="text-[11px] font-black text-amber-900 bg-amber-100/70 px-1.5 py-0.5 rounded-md">
                                  {Number(review.rating || 5).toFixed(1)}
                                </span>
                              </div>

                              {/* Yorum Metni */}
                              <p className="text-stone-700 text-xs sm:text-sm leading-relaxed font-medium italic">
                                &ldquo;{review.comment}&rdquo;
                              </p>
                            </div>

                            {/* Alt Kısım: Müşteri Profili & Konum */}
                            <div className="flex items-center gap-3 pt-3.5 mt-3.5 border-t border-stone-100 relative z-10">
                              <div className="relative shrink-0">
                                <div
                                  className={`w-10 h-10 ${theme.gradient} ${theme.ring} rounded-full flex items-center justify-center font-black text-xs text-white tracking-wider select-none`}
                                >
                                  {review.initials || 'SD'}
                                </div>
                              </div>

                              <div className="min-w-0 flex-1">
                                <span className="font-bold text-xs sm:text-sm text-stone-900 block truncate">
                                  {review.name}
                                </span>
                                <span className="text-[11px] text-stone-500 font-medium flex items-center gap-1 truncate">
                                  <i className="fa-solid fa-location-dot text-brand-500 text-[10px]"></i>
                                  <span>{review.location || 'Torbalı, İzmir'}</span>
                                  {review.date && (
                                    <span className="text-stone-400 text-[10px]"> &bull; {review.date}</span>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>

                  {/* Slider Kontrolleri */}
                  {approvedReviews.length > 1 && (
                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveReviewIndex(
                            (prev) => (prev - 1 + approvedReviews.length) % approvedReviews.length
                          )
                        }
                        aria-label="Önceki yorum"
                        className="w-8 h-8 rounded-full bg-white border border-stone-200 text-stone-600 hover:border-amber-400 hover:text-amber-600 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                      >
                        <i className="fa-solid fa-chevron-up text-xs"></i>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {approvedReviews.map((r, i) => (
                          <button
                            key={r.id || i}
                            type="button"
                            onClick={() => setActiveReviewIndex(i)}
                            aria-label={`Yorum ${i + 1}`}
                            className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                              i === activeReviewIndex
                                ? 'w-6 bg-amber-500'
                                : 'w-2 bg-stone-300 hover:bg-stone-400'
                            }`}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveReviewIndex((prev) => (prev + 1) % approvedReviews.length)
                        }
                        aria-label="Sonraki yorum"
                        className="w-8 h-8 rounded-full bg-white border border-stone-200 text-stone-600 hover:border-amber-400 hover:text-amber-600 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                      >
                        <i className="fa-solid fa-chevron-down text-xs"></i>
                      </button>
                    </div>
                  )}
                </div>

                {/* Sağ Taraf: Güzel Lezzet Görseli */}
                <div className="lg:col-span-5 flex">
                  <div className="relative w-full rounded-3xl overflow-hidden border border-amber-200/80 shadow-xl bg-stone-900 min-h-[320px] lg:min-h-full group">
                    <img
                      src="/images/reviews_showcase.jpg"
                      alt="Sandviç Diyarı Gurme Lezzetler"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = '/images/hero_banner.jpg';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/85 via-stone-950/20 to-transparent pointer-events-none" />
                    <div className="absolute bottom-5 left-5 right-5 z-10 text-white space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 bg-amber-500/95 text-stone-950 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow-sm">
                        <i className="fa-solid fa-fire text-[10px]"></i>
                        Taze &amp; Sıcak Teslimat
                      </span>
                      <h4 className="text-lg sm:text-xl font-black leading-snug drop-shadow-md">
                        Her Isırıkta Gerçek Gurme Keyfi
                      </h4>
                      <p className="text-xs text-stone-200/90 leading-relaxed">
                        Özel fırınlanmış çıtır ekmekler ve bol malzemeyle hazırlanan lezzetlerimizle Torbalı&apos;nın favorisiyiz.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Alt Alan: Değerlendirme Butonu ve Güven Rozetleri */}
              <div className="mt-8 pt-6 border-t border-stone-200/70 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left relative z-10">
                <div className="flex items-center gap-3 text-xs text-stone-600">
                  <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <i className="fa-solid fa-shield-halved"></i>
                  </span>
                  <span>Tüm değerlendirmeler gerçek ve doğrulanmış müşteri siparişlerine aittir.</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (isPreview) return;
                    const el = document.getElementById('review-name') || document.querySelector('footer');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="bg-brand-500 hover:bg-brand-600 active:scale-98 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-2 cursor-pointer shrink-0"
                >
                  <i className="fa-regular fa-pen-to-square"></i>
                  <span>Siz de Deneyiminizi Paylaşın</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
      )}
    </div>
  );
}
