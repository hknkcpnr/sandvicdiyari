import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Hikayemiz',
  description:
    "Sandviç Diyarı Torbalı'nın kuruluş hikayesi, günlük taze ekmek ve özenle seçilmiş malzemelerle hazırlanan lezzet anlayışı.",
  alternates: {
    canonical: '/hikayemiz',
  },
  openGraph: {
    title: 'Hikayemiz | Sandviç Diyarı Torbalı',
    description:
      "Torbalı'da taze ve doyurucu soğuk sandviç tutkusunun hikayesini keşfedin.",
    url: '/hikayemiz',
  },
};

export default function DirectHikayemizRoutePage() {
  return <CustomerStorefront initialPage="hikaye" />;
}
