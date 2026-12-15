import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Ekonomik ve Çoklu Menüler',
  description:
    "1, 2, 3 ve 4 kişilik avantajlı sandviç ve burger menüleri! Patates kızartması ve soğuk içecek dahil doyurucu menüleri Torbalı'da kapınıza getirelim.",
  alternates: {
    canonical: '/menuler',
  },
  openGraph: {
    title: 'Ekonomik ve Çoklu Menüler | Sandviç Diyarı Torbalı',
    description:
      '1, 2, 3 ve 4 kişilik doyurucu sandviç menüleri. Patates kızartması ve içecek dahil hızlı paket servis.',
    url: '/menuler',
  },
};

export default function DirectMenulerRoutePage() {
  return <CustomerStorefront initialPage="menu" initialCategory="menu" />;
}
