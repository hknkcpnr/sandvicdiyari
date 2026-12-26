import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'İletişim',
  description:
    "Sandviç Diyarı Torbalı adres, telefon, çalışma saatleri ve hızlı iletişim formu. Her gün 10:00 – 03:00 arası hizmetinizdeyiz.",
  alternates: {
    canonical: '/iletisim',
  },
  openGraph: {
    title: 'İletişim | Sandviç Diyarı Torbalı',
    description:
      "Sandviç Diyarı Torbalı iletişim bilgileri, adres ve müşteri destek hattı.",
    url: '/iletisim',
  },
};

export default function DirectIletisimRoutePage() {
  return <CustomerStorefront initialPage="iletisim" />;
}
