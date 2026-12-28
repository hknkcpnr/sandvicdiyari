import Link from 'next/link';
import { getServerSiteSettings } from '@/lib/seoServer';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'KVKK, Ön Bilgilendirme, Mesafeli Satış ve Çerez Politikası | Sandviç Diyarı',
  description:
    'Sandviç Diyarı Torbalı 6698 sayılı KVKK Aydınlatma Metni, Ön Bilgilendirme Formu, Mesafeli Satış Sözleşmesi, Çerez Politikası, İptal-İade Koşulları ve 6563 sayılı ETK İşletme Künyesi.',
  alternates: {
    canonical: '/kvkk',
  },
};

export default async function KvkkPage() {
  const settings = await getServerSiteSettings();
  const businessTitle = settings.legalBusinessTitle || settings.storeName || 'Sandviç Diyarı';
  const storeAddress =
    settings.storeAddress || 'Torbalı Mahallesi Hüseyin Kurtuldu Sokak No:32, Torbalı / İZMİR';
  const storePhone = settings.storePhone || '0 232 856 81 21 / 0 552 104 55 35';
  const taxOffice = settings.legalTaxOffice || 'Torbalı Vergi Dairesi';
  const taxNumber = settings.legalTaxNumber || '';
  const mersisNumber = settings.legalMersisNumber || '';
  const legalEmail = settings.legalEmail || 'aykuttkanal@gmail.com';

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
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <a
              href="#kvkk"
              className="px-3 py-1.5 rounded-lg bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100 transition-colors"
            >
              KVKK
            </a>
            <a
              href="#on-bilgilendirme"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              Ön Bilgilendirme
            </a>
            <a
              href="#mesafeli-satis"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              Mesafeli Satış &amp; İptal
            </a>
            <a
              href="#gizlilik"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              Çerez Politikası
            </a>
            <a
              href="#kunye"
              className="px-3 py-1.5 rounded-lg bg-white text-stone-700 border border-stone-200 hover:bg-stone-100 transition-colors"
            >
              İşletme Künyesi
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
                {businessTitle} • Yasal Bilgilendirme Merkezi
              </p>
              <h1 className="text-2xl sm:text-3xl font-black text-stone-900 leading-tight">
                KVKK, Ön Bilgilendirme ve Mesafeli Satış Koşulları
              </h1>
            </div>
          </div>
          <p className="text-sm text-stone-600 leading-relaxed">
            6698 sayılı Kişisel Verilerin Korunması Kanunu (&ldquo;KVKK&rdquo;), 6502 sayılı Tüketicinin
            Korunması Hakkında Kanun ve 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun
            kapsamındaki tüm aydınlatma metinlerimizi, sözleşmelerimizi ve işletme künye bilgilerimizi
            bu sayfada şeffaf biçimde inceleyebilirsiniz.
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
              <strong>Veri Sorumlusu:</strong> 6698 sayılı KVKK uyarınca kişisel verileriniz, veri
              sorumlusu sıfatıyla <strong>{businessTitle}</strong> ({storeAddress}) tarafından
              aşağıda açıklanan kapsamda işlenmektedir.
            </p>
            <p>
              <strong>İşlenen Kişisel Veriler ve Amaçları:</strong> Siparişlerinizin hazırlanması,
              teslimat bölgesinin doğrulanması, kapınıza ulaştırılması, yasal fatura/fiş düzenlenmesi
              ve gerekli hallerde e-posta veya WhatsApp/telefon üzerinden onay ve bilgilendirme
              yapılması amacıyla yalnızca{' '}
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
              <strong>Verilerin Aktarımı ve Saklanması:</strong> Kişisel verileriniz, yalnızca
              siparişin hazırlanması ve kurye teslimatı amacıyla ve kanunen yetkili kamu kurumlarının
              talebi halinde aktarılabilir; izinsiz reklam veya pazarlama firmalarıyla paylaşılmaz.
              Veriler SSL/TLS şifrelemesi, tek yönlü parola özetleme (Scrypt + Salt) ve yetkilendirme
              kontrolleriyle korunan sunucularda muhafaza edilir.
            </p>
            <p>
              <strong>KVKK Madde 11 Kapsamındaki Haklarınız:</strong> Kanunun 11. maddesi uyarınca
              kişisel verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya
              silinmesini isteme haklarına sahipsiniz. Taleplerinizi{' '}
              <strong>{legalEmail}</strong> e-posta adresimizden veya <strong>{storePhone}</strong>{' '}
              hatlarımızdan bize iletebilirsiniz.
            </p>
          </div>
        </section>

        {/* 2. Ön Bilgilendirme Formu */}
        <section
          id="on-bilgilendirme"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-sky-600 text-white text-xs font-black flex items-center justify-center">
              2
            </span>
            <span>Ön Bilgilendirme Formu (6502 Sayılı Kanun)</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>Satıcı Bilgileri:</strong> {businessTitle} &bull; {storeAddress} &bull; Tel:{' '}
              {storePhone} &bull; E-Posta: {legalEmail}
              {taxNumber ? ` • ${taxOffice} / VKN: ${taxNumber}` : ''}
            </p>
            <p>
              <strong>Sözleşme Konusu Ürünler ve Fiyatlandırma:</strong> Sitede yer alan tüm sandviç,
              menü, atıştırmalık ve içecek fiyatları Türk Lirası (₺) cinsinden olup{' '}
              <strong>tüm vergiler (KDV) dahildir</strong>. Sipariş edilen ürünlerin adet, içerik ve
              toplam tutarı onay öncesi sepet ve sipariş özetinde açıkça gösterilir.
            </p>
            <p>
              <strong>Teslimat Ücreti ve Süresi:</strong> Paket servis kapsamındaki bölgelerimiz için{' '}
              <strong>teslimat ücretsizdir</strong>. Siparişler çalışma saatleri içinde (10:00 &ndash;
              03:00) ortalama <strong>25 &ndash; 45 dakika</strong> içerisinde teslimat adresine
              ulaştırılır.
            </p>
            <p>
              <strong>Ödeme Yöntemi:</strong> Ödemeler teslimat sırasında alıcının seçimine göre{' '}
              <strong>Kapıda Nakit</strong> veya <strong>Kapıda Kredi/Banka Kartı (POS)</strong> ile
              yapılır.
            </p>
          </div>
        </section>

        {/* 3. Mesafeli Satış Sözleşmesi & İptal / İade Koşulları */}
        <section
          id="mesafeli-satis"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-amber-600 text-white text-xs font-black flex items-center justify-center">
              3
            </span>
            <span>Mesafeli Satış Sözleşmesi ve İptal / İade Koşulları</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>Sözleşmenin Kurulması:</strong> Alıcı, internet sitesi üzerinden sepetini
              oluşturup Ön Bilgilendirme Formu ile işbu Mesafeli Satış Sözleşmesi&apos;ni elektronik
              ortamda onayladığında satış sözleşmesi kurulmuş sayılır (ödemenin kapıda yapılması bu
              niteliği değiştirmez).
            </p>
            <p>
              <strong>Teslimat Saatleri ve Bölgeleri:</strong> Paket servisimiz İzmir Torbalı
              bölgelerine her gün <strong>10:00 &ndash; 03:00</strong> saatleri arasında hizmet
              vermektedir. Uzak bölgeler için geçerli minimum sepet tutarları sipariş aşamasında şeffaf
              biçimde gösterilir.
            </p>
            <p>
              <strong>Sipariş İptali ve Değişiklik:</strong> Siparişiniz mutfakta hazırlanmaya
              başlamadan önce telefon veya WhatsApp hattımız üzerinden ücretsiz olarak iptal
              edilebilir veya değiştirilebilir.
            </p>
            <p>
              <strong>14 Günlük Cayma Hakkı İstisnası (Taze Gıda Ürünleri):</strong> 6502 sayılı
              Tüketicinin Korunması Hakkında Kanun ve <em>Mesafeli Sözleşmeler Yönetmeliği Madde 15/ç</em>{' '}
              uyarınca, çabuk bozulabilen veya son kullanma tarihi geçebilecek nitelikteki{' '}
              <strong>taze hazırlanan gıda/yemek siparişlerinde 14 günlük cayma hakkı uygulanmaz</strong>.
              Hazırlığa alınmış veya teslim edilmiş taze gıda ürünlerinde keyfi iade yapılamaz.
            </p>
            <p>
              <strong>Kusurlu, Eksik veya Yanlış Ürün Telafisi:</strong> Teslimat anında eksik, yanlış
              veya hasarlı ürün tespit edilmesi halinde alıcı aynı gün iletişim hatlarımızdan bildirimde
              bulunabilir; mağduriyet en hızlı şekilde yeni ürün gönderimi veya ücret iadesiyle
              giderilir. Uyuşmazlıklarda Torbalı / İzmir Tüketici Hakem Heyetleri yetkilidir.
            </p>
          </div>
        </section>

        {/* 4. Gizlilik ve Çerez Politikası */}
        <section
          id="gizlilik"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-black flex items-center justify-center">
              4
            </span>
            <span>Gizlilik, Veri Güvenliği ve Çerez (Cookie) Politikası</span>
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

        {/* 5. 6563 Sayılı ETK İşletme Künyesi & Ticari İleti */}
        <section
          id="kunye"
          className="bg-white border border-stone-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-extrabold text-stone-900 flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white text-xs font-black flex items-center justify-center">
              5
            </span>
            <span>İşletme Künye Bilgileri (6563 Sayılı ETK) ve Ticari İleti</span>
          </h2>
          <div className="space-y-3 text-sm text-stone-600 leading-relaxed">
            <p>
              <strong>İzinsiz Reklam Gönderilmez:</strong> Paylaştığınız telefon numarası ve e-posta
              adresi yalnızca sipariş doğrulama kodu (OTP), sipariş durumu bilgilendirmesi ve kurye
              teslimatı için kullanılır. Açık onayınız olmaksızın reklam veya pazarlama amaçlı toplu
              SMS/e-posta gönderimi yapılmaz.
            </p>
            <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-4 text-xs sm:text-sm space-y-1.5">
              <p className="font-extrabold text-stone-900">Resmi İşletme &amp; Veri Sorumlusu Künyesi</p>
              <p><strong>İşletme Unvanı:</strong> {businessTitle}</p>
              <p><strong>Açık İş Yeri Adresi:</strong> {storeAddress}</p>
              <p>
                <strong>Vergi Dairesi{taxNumber ? ' / Vergi No' : ''}:</strong> {taxOffice}
                {taxNumber ? ` — ${taxNumber}` : ''}
              </p>
              {mersisNumber && (
                <p><strong>MERSİS No:</strong> {mersisNumber}</p>
              )}
              <p><strong>Telefon:</strong> {storePhone}</p>
              <p><strong>E-Posta:</strong> {legalEmail}</p>
              <p><strong>Web Sitesi:</strong> https://sandvicdiyarı.com.tr</p>
            </div>
          </div>
        </section>

        {/* Alt İletişim */}
        <footer className="text-center text-xs text-stone-500 pt-2 pb-6 space-y-1.5">
          <p className="font-semibold text-stone-700">
            {businessTitle} &bull; {storeAddress}
          </p>
          <p>
            Tel: {storePhone} &bull; E-Posta: {legalEmail}
          </p>
        </footer>
      </div>
    </main>
  );
}
