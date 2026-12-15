import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Menü ve Online Sipariş',
  description:
    "Sandviç Diyarı Torbalı menüsü: Maxi Karışık, Kasap Köfte, Megzi Dürüm, Ayvalık Tostu, burgerler ve içecekler. Gece 03:00'e kadar sıcak paket servis!",
  alternates: {
    canonical: '/menu',
  },
  openGraph: {
    title: 'Menü ve Online Sipariş | Sandviç Diyarı Torbalı',
    description:
      "Maxi Karışık, Kasap Köfte, Megzi Dürüm, Ayvalık Tostu ve avantajlı menülerle Torbalı'da gece 03:00'e kadar sıcak paket servis.",
    url: '/menu',
  },
};

export default function DirectMenuRoutePage() {
  return <CustomerStorefront initialPage="menu" initialCategory="all" />;
}
