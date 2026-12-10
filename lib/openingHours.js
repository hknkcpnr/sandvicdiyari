// Restaurant operating hours: 10:00 - 03:00 every day
export const MIN_ORDER_AMOUNT = 150;

export const CLOSED_MESSAGE =
  "Restoranımız saat 03:00 ile 10:00 arasında kapalıdır. Bu saatlerde WhatsApp mesajı ve telefon araması kabul edilmemektedir. Sabah 10:00'da hizmetinizdeyiz!";

// lat/lng: Bölgenin merkez koordinatı (dükkan sabit koordinatı ile aradaki gerçek mesafeyi ölçmek için)
// approxKm: Harita servisine ulaşılamadığında kullanılacak yedek yaklaşık araç yolu mesafesi (km)
export const TORBALI_NEIGHBORHOODS = [
  { name: 'Torbalı Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 1, lat: 38.1563, lng: 27.3624 },
  { name: 'Ertuğrul Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 1.5, lat: 38.1538, lng: 27.3601 },
  { name: 'Tepeköy Mahallesi (Merkez)', minAmount: 150, estimate: '20-30 dk', approxKm: 2, lat: 38.1618, lng: 27.3665 },
  { name: 'Muratbey Mahallesi (Merkez)', minAmount: 150, estimate: '25-35 dk', approxKm: 2.5, lat: 38.1586, lng: 27.3526 },
  { name: 'Cumhuriyet Mahallesi', minAmount: 150, estimate: '25-35 dk', approxKm: 2.5, lat: 38.1492, lng: 27.3510 },
  { name: 'Alpkent Mahallesi (Merkez)', minAmount: 150, estimate: '25-35 dk', approxKm: 3, lat: 38.1665, lng: 27.3595 },
  { name: 'Atatürk Mahallesi', minAmount: 150, estimate: '25-35 dk', approxKm: 3.5, lat: 38.1712, lng: 27.3485 },
  { name: 'Yemişlik Mahallesi', minAmount: 180, estimate: '30-40 dk', approxKm: 4, lat: 38.1455, lng: 27.3755 },
  { name: 'Çaybaşı Mahallesi', minAmount: 250, estimate: '35-45 dk', approxKm: 6, lat: 38.1285, lng: 27.3928 },
  { name: 'Yazıbaşı', minAmount: 250, estimate: '35-45 dk', approxKm: 7, lat: 38.1985, lng: 27.3245 },
  { name: 'Kuşçuburun', minAmount: 280, estimate: '35-45 dk', approxKm: 8, lat: 38.2098, lng: 27.3145 },
  { name: 'Ayrancılar', minAmount: 300, estimate: '40-50 dk', approxKm: 9.5, lat: 38.2345, lng: 27.2845 },
  { name: 'Pancar', minAmount: 300, estimate: '40-50 dk', approxKm: 10.5, lat: 38.2215, lng: 27.2725 },
  { name: 'Subaşı', minAmount: 350, estimate: '45-55 dk', approxKm: 12, lat: 38.1112, lng: 27.4368 },
  { name: 'Diğer / Açık Adres', minAmount: 150, estimate: '30-40 dk', approxKm: null, lat: null, lng: null }
];

export function getIstanbulHour() {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const parsed = parseInt(formatted, 10);
    if (!Number.isNaN(parsed)) {
      return parsed === 24 ? 0 : parsed;
    }
  } catch {}
  return new Date().getHours();
}

export function getMinOrderAmountForAddress(neighborhood = '', address = '') {
  const cleanNh = String(neighborhood || '').trim().toLowerCase();
  const cleanAddr = String(address || '').trim().toLowerCase();

  let matched = null;
  if (cleanNh) {
    matched = TORBALI_NEIGHBORHOODS.find(
      (n) => n.name.toLowerCase() === cleanNh || cleanNh.includes(n.name.toLowerCase())
    );
  }
  if (!matched && cleanAddr) {
    const bracketMatch = cleanAddr.match(/^\[([^\]]+)\]/);
    if (bracketMatch && bracketMatch[1]) {
      const inner = bracketMatch[1].trim().toLowerCase();
      matched = TORBALI_NEIGHBORHOODS.find(
        (n) => n.name.toLowerCase() === inner || inner.includes(n.name.toLowerCase())
      );
    }
  }
  return matched?.minAmount || MIN_ORDER_AMOUNT;
}

export function getRestaurantStatus() {
  const hour = getIstanbulHour();

  // Open from 10:00 (10 AM) to 03:00 (3 AM next day)
  const isOpen = hour >= 10 || hour < 3;

  if (isOpen) {
    return {
      isOpen: true,
      badgeText: '🟢 Siparişe Açık',
      deliveryEstimate: '25 - 35 dk',
      message: "Şu an açığız! Gece 03:00'e kadar ev ve işyerlerine sıcak paket servisimiz vardır."
    };
  }

  return {
    isOpen: false,
    badgeText: '🔴 Şu an Kapalıyız',
    nextOpeningTime: '10:00',
    message: "Restoranımız saat 03:00 ile 10:00 arasında kapalıdır. Bu saatlerde WhatsApp sipariş hattımız ve telefon araması kapalıdır. Sabah 10:00'da ilk sırada hazırlanmak üzere online sipariş verebilirsiniz."
  };
}
