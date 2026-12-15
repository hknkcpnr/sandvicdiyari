import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Kampanyalar ve Fırsatlar',
  description:
    "Sandviç Diyarı Torbalı güncel kampanyaları, çoklu menü fırsatları ve gece 03:00'e kadar geçerli özel teklifler.",
  alternates: {
    canonical: '/kampanyalar',
  },
  openGraph: {
    title: 'Kampanyalar ve Fırsatlar | Sandviç Diyarı Torbalı',
    description:
      "Torbalı'da avantajlı sandviç menüleri ve güncel kampanyaları hemen keşfedin.",
    url: '/kampanyalar',
  },
};

export default function DirectKampanyalarRoutePage() {
  return <CustomerStorefront initialPage="kampanyalar" />;
}
