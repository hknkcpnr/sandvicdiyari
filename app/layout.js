import './globals.css';
import ReduxProvider from '@/store/ReduxProvider';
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
        <ReduxProvider>
          {children}
        </ReduxProvider>
      </body>
    </html>
  );
}
