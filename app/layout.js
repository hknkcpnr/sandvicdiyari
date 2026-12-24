import './globals.css';
import Script from 'next/script';
import ReduxProvider from '@/store/ReduxProvider';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import { getServerSiteSettings } from '@/lib/seoServer';
import {
  buildRestaurantJsonLd,
  normalizeSeoSettings,
  toSafeMetadataBaseUrl,
} from '@/lib/seoSettings';

export async function generateMetadata() {
  const settings = await getServerSiteSettings();
  const seo = normalizeSeoSettings(settings);
  const metadataBase = toSafeMetadataBaseUrl(seo.seoSiteUrl);
  const ogTitle = seo.seoOgTitle || seo.seoTitle;
  const ogDescription = seo.seoOgDescription || seo.seoDescription;
  const keywordsList = seo.seoKeywords
    ? seo.seoKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    : undefined;

  const verification = {};
  if (seo.seoGoogleVerification) verification.google = seo.seoGoogleVerification;
  if (seo.seoYandexVerification) verification.yandex = seo.seoYandexVerification;

  return {
    metadataBase,
    title: {
      default: seo.seoTitle,
      template: seo.seoTitleTemplate || `%s | ${seo.seoSiteName}`,
    },
    description: seo.seoDescription,
    ...(keywordsList && keywordsList.length > 0 ? { keywords: keywordsList } : {}),
    applicationName: seo.seoSiteName,
    authors: [{ name: seo.seoSiteName }],
    creator: seo.seoSiteName,
    publisher: seo.seoSiteName,
    manifest: '/manifest.json',
    robots: {
      index: seo.seoAllowIndexing !== false,
      follow: seo.seoAllowIndexing !== false,
      googleBot: {
        index: seo.seoAllowIndexing !== false,
        follow: seo.seoAllowIndexing !== false,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    formatDetection: {
      telephone: false,
    },
    icons: {
      icon: [{ url: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png' }],
      shortcut: '/icon-192.png?v=2',
      apple: '/icon-192.png?v=2',
    },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      url: metadataBase.origin,
      siteName: seo.seoSiteName,
      images: [
        {
          url: seo.seoOgImage || '/images/hero_banner.jpg',
          width: 1200,
          height: 630,
          alt: ogTitle,
        },
      ],
      locale: 'tr_TR',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description: ogDescription,
      images: [seo.seoOgImage || '/images/hero_banner.jpg'],
      ...(seo.seoTwitterHandle ? { creator: seo.seoTwitterHandle } : {}),
    },
    ...(Object.keys(verification).length > 0 ? { verification } : {}),
    other: {
      'facebook-domain-verification': 'yfeyl8x0t5thxsmu51q0j5632q66eq',
    },
  };
}

export const viewport = {
  themeColor: '#ea580c',
};

export default async function RootLayout({ children }) {
  const settings = await getServerSiteSettings();
  const restaurantJsonLd = buildRestaurantJsonLd(settings, settings);
  const safeJsonLdString = JSON.stringify(restaurantJsonLd).replace(/</g, '\\u003c');

  return (
    <html lang="tr">
      <head>
        {/* Hızlı DNS ve font ön-bağlantısı (FCP & CLS optimizasyonu) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLdString }}
        />
      </head>
      <body className="bg-stone-50 text-stone-800 antialiased selection:bg-brand-500 selection:text-white min-h-screen flex flex-col font-sans">
        <Script id="meta-pixel" strategy="afterInteractive">
          {`
            (function() {
              try {
                if (window.localStorage && window.localStorage.getItem('sd_cookie_consent') === 'essential') {
                  return;
                }
              } catch (e) {}
              !function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '2179975905937597');
              fbq('track', 'PageView');
            })();
          `}
        </Script>
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: 'none' }}
            src="https://www.facebook.com/tr?id=2179975905937597&ev=PageView&noscript=1"
            alt=""
          />
        </noscript>
        <ReduxProvider>
          {children}
          <CookieConsentBanner />
        </ReduxProvider>
      </body>
    </html>
  );
}
