import Link from 'next/link';

export const metadata = {
  title: 'KVKK Aydınlatma Metni, Gizlilik ve Sipariş Koşulları | Sandviç Diyarı',
  description:
    'Sandviç Diyarı Torbalı 6698 sayılı KVKK Aydınlatma Metni, Gizlilik ve Çerez Politikası, Mesafeli Satış ve İptal-İade Koşulları.',
  alternates: {
    canonical: '/kvkk',
  },
};

export default function KvkkPage() {
  return (
    <main className="min-h-screen bg-[#faf9f7] text-stone-800 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Üst Gezinme */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-stone-700 hover:text-brand-600 bg-white border border-stone-200 px-4 py-2 rounded-xl shadow-2xs transition-colors"
          >
            <i className="fa-solid fa-arrow-left text-xs"></i>
            <span>Ana Sayfaya Dön</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <a
              href="#kvkk"
              className="px-3 py-1.5 rounded-lg bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100 transition-colors"
            >
              KVKK Aydınlatma
            </a>
            <a
              href="#gizlilik"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              Gizlilik &amp; Çerez
            </a>
            <a
              href="#mesafeli-satis"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              Sipariş &amp; İptal Koşulları
            </a>
          </div>
        </div>

        {/* Başlık Kartı */}
        <header className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center text-lg shrink-0">
              <i className="fa-solid fa-shield-halved"></i>
            </div>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand-600">
                Sandviç Diyarı Torbalı • Yasal Bilgilendirme
              </p>
              <h1 className="text-2xl sm:text-3xl font-black text-stone-900 leading-tight">
                KVKK, Gizlilik ve Sipariş Koşulları
              </h1>
            </div>
          </div>
          <p className="text-sm text-stone-600 leading-relaxed">
            Müşterilerimizin kişisel verilerinin güvenliği ve şeffaf sipariş deneyimi önceliğimizdir.
            Bu sayfada 6698 sayılı Kişisel Verilerin Korunması Kanunu (&ldquo;KVKK&rdquo;) aydınlatma metnimizi,
            gizlilik/çerez politikamızı ve sipariş-iptal koşullarımızı inceleyebilirsiniz.
          </p>
        </header>

        {/* 1. KVKK Aydınlatma Metni */}
        <section
          id="kvkk"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-brand-500 text-white text-xs font-black flex items-center justify-center">
              1
            </span>
            <span>6698 Sayılı KVKK Kapsamında Aydınlatma Metni</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>Veri Sorumlusu:</strong> 6698 sayılı Kişisel Verilerin Korunması Kanunu uyarınca
              kişisel verileriniz, veri sorumlusu sıfatıyla <strong>Sandviç Diyarı</strong> (Torbalı
              Mahallesi Hüseyin Kurtuldu Sokak No:32, Torbalı / İZMİR) tarafından aşağıda açıklanan
              kapsamda işlenmektedir.
            </p>
            <p>
              <strong>İşlenen Kişisel Veriler ve Amaçları:</strong> Siparişlerinizin hazırlanması,
              teslimat bölgesinin doğrulanması, kapınıza ulaştırılması ve gerekli hallerde e-posta veya
              WhatsApp/telefon üzerinden onay ve bilgilendirme yapılması amacıyla yalnızca{' '}
              <em>
                Ad-Soyad, Telefon Numarası, E-posta Adresi, Teslimat Adresi (ve isteğe bağlı konum
                doğrulama bilgisi) ile Sipariş İçeriğiniz
              </em>{' '}
              işlenmektedir.
            </p>
            <p>
              <strong>Ödeme Güvenliği:</strong> Sitemizde online kredi kartı veya banka kartı bilgisi
              talep edilmemekte ve saklanmamaktadır. Tüm ödemeler teslimat anında kapıda nakit veya
              fiziksel POS cihazı aracılığıyla tahsil edilir.
            </p>
            <p>
              <strong>Verilerin Aktarımı ve Saklanması:</strong> Kişisel verileriniz, siparişin
              hazırlanması ve teslimatı dışında üçüncü kişilerle veya reklam/pazarlama firmalarıyla
              paylaşılmaz. Veriler SSL/TLS şifrelemesi, tek yönlü parola özetleme (Scrypt + Salt) ve
              yetkilendirme kontrolleriyle korunan sunucularda muhafaza edilir.
            </p>
            <p>
              <strong>KVKK Madde 11 Kapsamındaki Haklarınız:</strong> Kanunun 11. maddesi uyarınca
              kişisel verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya
              silinmesini isteme haklarına sahipsiniz. Taleplerinizi{' '}
              <strong>0 552 104 55 35</strong> numaralı hattımızdan veya şube adresimizden bize
              iletebilirsiniz.
            </p>
          </div>
        </section>

        {/* 2. Gizlilik ve Çerez Politikası */}
        <section
          id="gizlilik"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-black flex items-center justify-center">
              2
            </span>
            <span>Gizlilik, Veri Güvenliği ve Çerez Politikası</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>Hesap ve Parola Güvenliği:</strong> Üye parolaları veritabanımızda açık metin
              olarak tutulmaz; rastgele tuzlama (salt) destekli tek yönlü kriptografik özetleme ile
              saklanır.
            </p>
            <p>
              <strong>Çerez (Cookie) ve Yerel Depolama Kullanımı:</strong> Sitemizde üye oturumunuzu
              güvenli şekilde sürdürmek (HttpOnly oturum çerezi) ve sepet içeriğinizi korumak için
              zorunlu işlevsel çerezler kullanılır. Ek olarak kampanya ve reklam performansını ölçmek
              amacıyla <strong>Meta Pixel</strong> (facebook.com) ölçüm çerezi kullanılmaktadır;
              dilediğiniz zaman ekran altındaki çerez tercih çubuğundan &ldquo;Sadece Zorunlu&rdquo;
              seçeneğini işaretleyerek pazarlama çerezlerini kapatabilirsiniz.
            </p>
            <p>
              <strong>Canlı Sipariş Takibi:</strong> Sipariş takip ekranında kişisel bilgileriniz
              maskelenir; yalnızca sipariş numaranız ve telefon numaranız eşleştiğinde teslimat durumu
              gösterilir.
            </p>
          </div>
        </section>

        {/* 3. Sipariş, Teslimat ve İptal Koşulları */}
        <section
          id="mesafeli-satis"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-amber-600 text-white text-xs font-black flex items-center justify-center">
              3
            </span>
            <span>Sipariş, Teslimat ve İptal / İade Koşulları</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>Teslimat Saatleri ve Bölgeleri:</strong> Paket servisimiz İzmir Torbalı
              bölgelerine her gün <strong>10:00 &ndash; 03:00</strong> saatleri arasında hizmet
              vermektedir. Uzak bölgeler için geçerli minimum sepet tutarları sipariş aşamasında şeffaf
              biçimde gösterilir.
            </p>
            <p>
              <strong>Sipariş İptali ve Değişiklik:</strong> Siparişiniz mutfakta hazırlanmaya
              başlamadan önce telefon/WhatsApp hattımızdan ücretsiz olarak iptal edilebilir veya
              güncellenebilir.
            </p>
            <p>
              <strong>Gıda Ürünlerinde Cayma Hakkı ve Telafi:</strong> 6502 sayılı Tüketicinin
              Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği uyarınca çabuk bozulabilen
              taze hazırlanan gıda ürünlerinde hazırlık sonrası cayma hakkı bulunmamaktadır. Ancak
              eksik, yanlış veya hasarlı teslim edilen her siparişte hızlı telafi veya ücret iadesi
              sağlanır.
            </p>
          </div>
        </section>

        {/* 4. Ticari Elektronik İleti & Veri Sorumlusu İletişim */}
        <section
          id="ticari-ileti"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-black flex items-center justify-center">
              4
            </span>
            <span>Ticari Elektronik İleti (6563 Sayılı ETK) ve Başvuru Kanalları</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>İzinsiz Reklam Gönderilmez:</strong> Paylaştığınız telefon numarası ve e-posta
              adresi yalnızca sipariş doğrulama kodu (OTP), sipariş durumu bilgilendirmesi ve kurye
              teslimatı için kullanılır. Açık onayınız olmaksızın reklam veya pazarlama amaçlı toplu
              SMS/e-posta gönderimi yapılmaz.
            </p>
            <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-4 text-xs sm:text-sm space-y-1.5">
              <p className="font-extrabold text-stone-900">Veri Sorumlusu &amp; İletişim Künyesi</p>
              <p><strong>İşletme:</strong> Sandviç Diyarı (Torbalı / İzmir)</p>
              <p><strong>Adres:</strong> Torbalı Mahallesi Hüseyin Kurtuldu Sokak No:32, Torbalı / İZMİR</p>
              <p><strong>Telefon:</strong> 0 232 856 81 21 &bull; Alo Paket: 0 552 104 55 35</p>
              <p><strong>Web:</strong> https://sandvicdiyarı.com.tr</p>
            </div>
          </div>
        </section>

        {/* Alt İletişim */}
        <footer className="text-center text-xs text-stone-500 pt-2 pb-6 space-y-2">
          <p className="font-semibold text-stone-700">
            Sandviç Diyarı &bull; Torbalı Mahallesi Hüseyin Kurtuldu Sokak No:32, Torbalı / İZMİR
          </p>
          <p>
            Sabit Hat: 0 232 856 81 21 &bull; Alo Paket: 0 552 104 55 35
          </p>
        </footer>
      </div>
    </main>
  );
}
