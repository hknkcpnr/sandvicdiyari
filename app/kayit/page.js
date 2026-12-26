import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  title: 'Üye Ol',
  description:
    'Sandviç Diyarı üyeliğinizi oluşturun, kayıtlı adresiniz ve favori sandviçlerinizle hızlıca sipariş verin.',
  alternates: {
    canonical: '/kayit',
  },
  robots: {
    index: false,
    follow: true,
  },
};

export default function DirectKayitRoutePage() {
  return <CustomerStorefront initialPage="home" initialAuthTab="register" />;
}
