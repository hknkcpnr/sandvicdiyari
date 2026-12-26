import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Giriş Yap',
  description:
    'Sandviç Diyarı hesabınıza giriş yapın veya misafir olarak hızlıca sipariş verin.',
  alternates: {
    canonical: '/giris',
  },
  robots: {
    index: false,
    follow: true,
  },
};

export default function DirectGirisRoutePage() {
  return <CustomerStorefront initialPage="home" initialAuthTab="login" />;
}
