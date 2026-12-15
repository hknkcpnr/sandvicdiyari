import CustomerStorefront from '@/components/CustomerStorefront';

export const metadata = {
  alternates: {
    canonical: '/',
  },
};

export default function Home() {
  return <CustomerStorefront />;
}
