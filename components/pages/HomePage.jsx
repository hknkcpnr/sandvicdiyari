'use client';

import { useState, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  setActivePage,
  openAuthModal,
  openOptionsModal,
  setReviews
} from '@/store/slices/uiSlice';
import ProductCard from '@/components/ProductCard';
import { DEFAULT_SITE_CONTENT } from '@/lib/siteContentDefaults';
import useRestaurantStatus from '@/lib/useRestaurantStatus';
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
  const featuresSectionRef = useRef(null);
  const [featuresInView, setFeaturesInView] = useState(Boolean(previewContent));
  const restaurantStatus = useRestaurantStatus();

  useEffect(() => {
    if (isPreview) {
      setFeaturesInView(true);
      return;
    }
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setFeaturesInView(true);
      return;
    }
    const el = featuresSectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setFeaturesInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.16, rootMargin: '0px 0px -40px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isPreview]);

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
                    restaurantStatus.isOpen ? (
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
                        disabled
                        aria-disabled="true"
                        className="bg-stone-800/80 text-stone-400 font-bold px-6 py-4 rounded-2xl border border-stone-700/80 flex items-center gap-2.5 cursor-not-allowed opacity-60 select-none"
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

        {/* 4. Neden Sandviç Diyarı? (Koyu Premium Tasarım + Sağda Çerçeveli Video + Alt 3'lü Özellik Şeridi) */}
        {showSection('features') && (isPreview || featuresSection.visible !== false) && (() => {
          const rawSectionTitle = (featuresSection.title || 'Neden Sandviç Diyarı?').replace(/sandwich/gi, 'Sandviç').trim();
          const hasNedenPrefix = /^neden\s+/i.test(rawSectionTitle);
          const titlePrefix = hasNedenPrefix ? rawSectionTitle.slice(0, rawSectionTitle.indexOf(' ')).trim() : '';
          const titleAccent = hasNedenPrefix ? rawSectionTitle.slice(rawSectionTitle.indexOf(' ') + 1).trim() : rawSectionTitle;

          const handleGoToMenu = () => {
            dispatch(setActivePage('menu'));
            if (typeof window !== 'undefined') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          };

          const rawItems = Array.isArray(featuresSection.items) && featuresSection.items.length > 0
            ? featuresSection.items.slice(0, 3)
            : [{}, {}, {}];

          const defaultFeatureCards = [
            {
              title: 'Günlük Taze Tedarik',
              desc: 'Her sabah yerel fırın ve üreticilerden gelen çıtır ekmek ve yeşillik.',
            },
            {
              title: 'Anında Sıcak Izgara',
              desc: 'Siparişin geldiği an ızgarada hazırlanır; bekletilmiş ürün kullanılmaz.',
            },
            {
              title: 'Sıcak & Hızlı Kurye',
              desc: 'Isı yalıtımlı çantayla Torbalı içine sıcak teslimat.',
            },
          ];

          const featureCards = [0, 1, 2].map((idx) => {
            const src = rawItems[idx] || {};
            return {
              id: src.id || idx,
              num: String(idx + 1).padStart(2, '0'),
              title: src.title || defaultFeatureCards[idx].title,
              desc: src.desc || defaultFeatureCards[idx].desc,
            };
          });

          const totalReviewCount = Math.max(53, Number(approvedReviews?.length || 0));

          return (
          <div
            ref={featuresSectionRef}
            className="relative overflow-hidden rounded-[28px] sm:rounded-[34px] min-h-[560px] sm:min-h-[620px] lg:min-h-[680px] border border-amber-400/20 shadow-2xl shadow-stone-950/40 bg-stone-950 flex flex-col justify-between p-6 sm:p-10 lg:p-12"
          >
            {/* TAM EKRAN ARKA PLAN VİDEOSU */}
            <video
              src="/videos/intro.mp4?v=5"
              poster="/videos/intro-poster.jpg?v=5"
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-[1.01]"
            />

            {/* ŞEFFAF SİYAH & SICAK KEHRİBAR TRANSPARAN KATMAN */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-black/45 to-black/85"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(245,158,11,0.16),transparent_48%),radial-gradient(circle_at_85%_80%,rgba(0,0,0,0.55),transparent_55%)]"
            />

            {/* ÜST BÖLÜM: Soldan Kayan Başlık & Butonlar + Sağdan Kayan Buzlu Cam Bilgi Kartı */}
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start lg:items-center pt-1">
              {/* SOLDAN GELEN ANA METİN & AKSİYON */}
              <div
                className={`lg:col-span-7 space-y-5 text-center lg:text-left transition-all duration-700 ease-out ${
                  featuresInView
                    ? 'opacity-100 translate-x-0'
                    : 'opacity-0 -translate-x-12'
                }`}
              >
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-amber-400/35 text-amber-300 text-[11px] font-bold tracking-[0.12em] uppercase shadow-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]"></span>
                  <span>TORBALI &middot; HER GÜN 10:00 – 03:00</span>
                </div>

                <h3 className="text-4xl sm:text-5xl lg:text-[56px] font-black tracking-tight leading-[1.05] drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
                  {titlePrefix && (
                    <span className="block text-white">{titlePrefix}</span>
                  )}
                  <span className="block text-amber-400">{titleAccent}</span>
                </h3>

                <p className="text-stone-100/95 text-sm sm:text-base max-w-xl mx-auto lg:mx-0 leading-relaxed drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
                  {featuresSection.subtitle ||
                    'Taptaze günlük ekmekler, ızgarada anında pişen lezzetler ve kapına sıcak ulaşan Torbalı klasiği.'}
                </p>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleGoToMenu}
                    className="inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-sm px-7 py-3.5 rounded-full shadow-lg shadow-amber-500/30 transition-all cursor-pointer active:scale-[0.98]"
                  >
                    <span>Hemen Sipariş Ver</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGoToMenu}
                    className="inline-flex items-center justify-center gap-2 bg-black/40 hover:bg-black/60 backdrop-blur-md text-white border border-white/25 hover:border-amber-400/70 font-bold text-sm px-6 py-3.5 rounded-full transition-all cursor-pointer active:scale-[0.98]"
                  >
                    <span>Menümüzü Keşfet</span>
                    <i className="fa-solid fa-arrow-right text-xs text-amber-300"></i>
                  </button>
                </div>
              </div>

              {/* SAĞDAN GELEN BUZLU CAM TESLİMAT & GÜVEN KARTI */}
              <div
                className={`lg:col-span-5 flex justify-center lg:justify-end transition-all duration-700 ease-out delay-150 ${
                  featuresInView
                    ? 'opacity-100 translate-x-0'
                    : 'opacity-0 translate-x-12'
                }`}
              >
                <div className="w-full max-w-sm bg-black/45 backdrop-blur-md border border-white/15 rounded-2xl p-5 shadow-2xl space-y-4">
                  <div className="flex items-center gap-3.5 pb-3.5 border-b border-white/10">
                    <span className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                      <i className="fa-regular fa-clock text-lg"></i>
                    </span>
                    <div className="leading-tight">
                      <span className="block text-lg font-black text-white tracking-tight">
                        25–35 DK
                      </span>
                      <span className="block text-xs font-medium text-stone-200/90 mt-0.5">
                        Sıcak Teslimat &middot; Torbalı İçi
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs text-stone-200/95">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                        <i className="fa-solid fa-star text-amber-400 text-[11px]"></i>
                        <span>4.8 Google Puanı</span>
                      </span>
                      <span className="text-amber-300/90 font-bold">{totalReviewCount} yorum</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-stone-300">
                      <span className="inline-flex items-center gap-1.5">
                        <i className="fa-solid fa-moon text-amber-400/80 text-[11px]"></i>
                        <span>Gece 03:00&apos;e Kadar Açık</span>
                      </span>
                      <span className="text-emerald-300 font-bold">Aktif</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-stone-300">
                      <span className="inline-flex items-center gap-1.5">
                        <i className="fa-solid fa-credit-card text-amber-400/80 text-[11px]"></i>
                        <span>Kapıda Nakit / Kart</span>
                      </span>
                      <span className="text-stone-200 font-semibold">Temassız POS</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ALT BÖLÜM: Soldan (01), Alttan (02) ve Sağdan (03) Kayan Transparan Özellik Kartları */}
            <div className="relative z-10 mt-10 sm:mt-14">
              <div
                aria-hidden="true"
                className="h-[2px] w-full bg-gradient-to-r from-transparent via-amber-400/90 to-transparent mb-4 rounded-full"
              />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4">
                {featureCards.map((card, idx) => {
                  const hiddenTransform =
                    idx === 0
                      ? 'opacity-0 -translate-x-10 translate-y-6'
                      : idx === 1
                        ? 'opacity-0 translate-y-12'
                        : 'opacity-0 translate-x-10 translate-y-6';
                  const delayClass =
                    idx === 0 ? 'delay-200' : idx === 1 ? 'delay-300' : 'delay-500';

                  return (
                    <div
                      key={card.id}
                      className={`group rounded-2xl bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/15 hover:border-amber-400/50 p-5 sm:p-6 shadow-xl flex flex-col justify-between gap-3.5 transition-all duration-700 ease-out hover:-translate-y-1 ${delayClass} ${
                        featuresInView
                          ? 'opacity-100 translate-x-0 translate-y-0'
                          : hiddenTransform
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xl sm:text-2xl font-black text-amber-400 tracking-tight leading-none">
                          {card.num}
                        </span>
                        <span className="text-amber-400/95 shrink-0 transition-transform duration-300 group-hover:scale-110">
                          {idx === 0 ? (
                            <svg
                              width="28"
                              height="28"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.65"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M5 10a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1a2 2 0 0 1-1 1.73V18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-5.27A2 2 0 0 1 5 11v-1Z" />
                              <path d="M9.5 9.5 11 11" />
                              <path d="M13 9.5 14.5 11" />
                            </svg>
                          ) : idx === 1 ? (
                            <svg
                              width="28"
                              height="28"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.65"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <ellipse cx="10" cy="16" rx="6" ry="3" />
                              <path d="M16 16h5" />
                              <path d="M7.5 10c0-1.2 1-1.6 1-2.8" />
                              <path d="M10.5 9.5c0-1.2 1-1.6 1-2.8" />
                              <path d="M13.5 10c0-1.2 1-1.6 1-2.8" />
                            </svg>
                          ) : (
                            <svg
                              width="28"
                              height="28"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.65"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="6.5" cy="17.5" r="2.2" />
                              <circle cx="17.5" cy="17.5" r="2.2" />
                              <path d="M8.7 17.5h6.6" />
                              <path d="M4 13h5l2.2 4.5" />
                              <path d="M14.5 17.5 16 11h2.5l1.5 3.5" />
                              <rect x="4" y="8" width="5" height="4" rx="1" />
                            </svg>
                          )}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        <h4 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                          {card.title}
                        </h4>
                        <p className="text-xs sm:text-[13px] text-stone-200/85 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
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
