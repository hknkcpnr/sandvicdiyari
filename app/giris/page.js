'use client';

import CustomerStorefront from '@/components/CustomerStorefront';

export default function DirectGirisRoutePage() {
  return <CustomerStorefront initialPage="home" initialAuthTab="login" />;
}
