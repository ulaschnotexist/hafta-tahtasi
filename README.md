# Hafta Tahtası

**Yedi gün. On sekiz saat. Tek tahta.**

Pazartesiden pazara, her gün **06:00–24:00** arasındaki 18 saati saatlik dilimlere bölen haftalık planlama tahtası. Bir saati tıkla ya da birkaç saati fareyle sürükleyip boya; aktiviteni yaz, rengini seç, tamamladıkça işaretle. Her şey otomatik kaydedilir; Google hesabınla giriş yaparsan tüm haftaların hesabına bağlı buluta eşitlenir.

> Krem kâğıt dokusu, baskı tipografisi, renkli gün blokları ve oyuncu çıkartmalarla eski usul bir planlama defteri hissi.

## Neler var?

- **7 gün × 18 saat**: Pazartesi–Pazar, 06:00–24:00. Toplam 126 saatlik dilim.
- **Hızlı planlama**: Tek tıkla saat seç; sürükleyerek birden fazla saati aralık olarak boya. Aynı isim ve renkteki ardışık saatler tek bir blok gibi görünür.
- **Düzenleyici panel**: Aktivite adı (60 karakter), altı kategori (İş, Odak, Spor, Kişisel, Sosyal, Dinlenme), hızlı öneriler ve **yukarı açılan özel bitiş saati menüsü** (07:00–24:00 arası tüm seçenekler kaydırılabilir; düzenleyicinin alt kenarında kırpılmaz).
- **İlerleme takibi**: Bir bloğa çift tıkla ya da düzenleyicide “Tamamlandı işaretle”ye bas. Haftalık yüzde, planlanan/tamamlanan saat sayısı, gün başlıklarındaki mini çubuklar ve “Gün gün ilerleme” kartları anında güncellenir.
- **Google ile giriş ve bulut kaydı**: Sağ üstteki “Google ile giriş” düğmesiyle oturum aç. Haftaların Firestore’da `users/{uid}/weeks/{hafta}` altında saklanır; başka bir cihazda aynı hesapla girdiğinde buluttan gelir. Giriş yapmadan da site yalnızca bu cihazda çalışmaya devam eder.
- **Akıllı eşitleme**: Giriş sırasında yerel ve bulut haftaları zaman damgasına göre birleştirilir (yeni olan kazanır); yalnızca yerelde olan haftalar buluta yüklenir. Sonraki değişiklikler kısa bir gecikmeyle (debounce) buluta yazılır; bağlantı koparsa değişiklikler yerelde bekler ve çevrimiçi olunca yeniden denenir.
- **Çıkış güvenliği**: Çıkış yapmadan önce bekleyen değişiklikler buluta gönderilir. Çıkışta cihazdaki yerel kopya silinir; kayıtlar hesabına bağlı bulutta kalır ve tekrar girişte geri gelir.
- **Hafta gezinme**: Önceki/sonraki hafta ve “Bu hafta” düğmesi. Geçmiş ve gelecek haftalar ayrı ayrı saklanır.
- **Hafta / Gün görünümü**: Masaüstünde tam hafta; telefonda ve dar ekranlarda otomatik gün görünümü. İstediğin zaman üstteki düğmeyle geçiş yapabilirsin.
- **Yedekleme**: Tüm haftaları JSON olarak dışa aktar; başka bir yerde içe aktar. İçe aktarma verileri doğrular ve temizler.
- **Haftayı temizleme**: Onaylı, yalnızca görünen haftayı siler; bulut kaydından da kaldırır.
- **Klavye**: Yön tuşlarıyla hücreler arasında gez; `Enter` ile seç, `Boşluk` ile tamamlandı işaretle, `Esc` ile kapat. Bitiş menüsü ok tuşları, Home/End, Enter ve Esc ile kullanılabilir. Gün sekmeleri ok tuşlarıyla değişir.
- **Erişilebilirlik**: Belirgin odak halkaları, `aria-label`’lar, `prefers-reduced-motion` desteği, anlamlı renk kontrastı ve ekran okuyucu için canlı bildirimler.
- **Yazdırma**: Tarayıcıdan yazdırırken tahta sade bir çizelgeye dönüşür.

## Performans notları

Düşük donanımlı cihazlarda akıcı kalması için:

- **İlk paket küçük tutuldu**: Firebase SDK’sı (~583 kB) ayrı bir parçadır ve yalnızca sayfa ilk kez çizildikten sonra, boşta (idle) yüklenir. Ana uygulama paketi ~42 kB’dir (gzip ~15 kB).
- **Seçim sırasında tam tablo yeniden çizilmez**: Hücre seçmek, sürüklemek veya bitiş saatini değiştirmek yalnızca etkilenen hücrelerin sınıflarını günceller; 126 hücreli ızgara yalnızca veri değiştiğinde yeniden kurulur.
- **Sürükleme önizlemesi `requestAnimationFrame` ile kare başına en fazla bir kez boyanır.**
- **Sabit tam ekran gren kaplaması ve `mix-blend-mode` kaldırıldı**: Gren artık gövde arka planında tekrar eden hafif bir PNG dokusu; kaydırmada ekstra kompozit maliyeti yok.
- **Sürekli SVG animasyonları kaldırıldı**, modal arka planındaki `backdrop-filter` bulanıklığı kaldırıldı.
- **Ekran dışı bölümler** (`content-visibility: auto`) ilk açılışta çizilmez; aşağı kaydırdıkça hazırlanır.
- Bitiş menüsü yalnızca açıldığında oluşturulur ve `body` üzerinde sabit konumlanır.

## Nasıl kullanılır?

1. **Seç.** Boş bir saate tıkla. Birden fazla saat için fareyle sürükle. Dokunmatikte tek saate dokun, ardından **Bitiş saati** düğmesine basıp açılan listeden bitiş saatini seç.
2. **Yaz.** Aktivitenin adını yaz, kategori rengini seç ve `Enter`’a bas. Aynı aralığa tekrar tıklayarak her zaman düzenleyebilirsin.
3. **Tamamla.** Dolu bir saate çift tıkla ya da düzenleyicide **Tamamlandı işaretle**’ye bas. İlerleme anında kaydedilir.
4. **Buluta al.** Sağ üstteki **Google ile giriş** düğmesine bas, hesabını seç. Yerel haftaların hesabına bağlı buluta eşitlenir.

## Geliştirme

Gereksinim: Node.js 20.19+ (önerilen: 22 LTS).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # üretim derlemesi -> dist/
npm run preview    # derlemeyi önizle
npm run typecheck  # TypeScript denetimi
```

Teknoloji yığını: **Vite + TypeScript**, saf DOM/CSS; kimlik doğrulama ve bulut için **Firebase Auth (Google) + Cloud Firestore**. Çalışma zamanında reklam, analytics veya izleme yoktur. Yazı tipleri (`Anton`, `Space Grotesk`, `Space Mono`) paketle birlikte gelir.

### Klasör yapısı

```
index.html                 Sayfa iskeleti, hero illüstrasyonu, rehber ve modallar
src/main.ts                Durum yönetimi, kayıt, bulut eşitleme, etkileşimler, render
src/cloud.ts               Tembel yüklenen Firebase Auth + Firestore katmanı
src/style.css              Tasarım sistemi ve duyarlı stiller
firestore.rules            Kullanıcı başına erişim ve veri doğrulama kuralları
firebase.json / .firebaserc  Firebase proje yapılandırması
public/favicon.svg         Site simgesi
.github/workflows/deploy.yml  GitHub Pages otomatik yayını
```

### Firebase projesi

- Proje: `hafta-tahtasi-a92aa` (“Hafta Tahtasi”)
- Kimlik doğrulama: Google sağlayıcısı açık; yetkili alan adları `localhost`, `ulaschnotexist.github.io`, `hafta-tahtasi-a92aa.firebaseapp.com`, `hafta-tahtasi-a92aa.web.app`.
- Giriş akışı: **Google Identity Services** (token modeli, popup) ile alınan Google erişim jetonu, Firebase Auth’ta `signInWithCredential` ile oturuma dönüştürülür. Böylece `firebaseapp.com` yardımcı alan adına veya üçüncü taraf çerezlerine ihtiyaç duyulmaz. OAuth Web istemcisinin yetkili JavaScript kaynakları: `http://localhost`, `http://localhost:5000`, `http://localhost:5173`, `https://hafta-tahtasi-a92aa.firebaseapp.com`, `https://ulaschnotexist.github.io`.
- Giriş için tarayıcı popup’ına izin vermelidir. Popup engellenirse site “Açılır pencere engellendi” uyarısı gösterir; adres çubuğundaki popup engelleyicisinden bu siteye izin verip tekrar denemek yeterlidir. GIS betiği ve bulut modülü sayfa boşta kaldığında önceden yüklenir; böylece popup tıklama anında beklemeden açılır.
- Firestore: `eur3` (Avrupa), Native mod, ücretsiz katman.
- Veri yolu: `users/{uid}/weeks/{YYYY-MM-DD}` → `{ cells: map, updatedAt: timestamp }`.
- Güvenlik kuralları yalnızca belge sahibinin okuma/yazma/silmesine izin verir; tüm diğer yollar kapalıdır. Kuralları yayınlamak için: `firebase deploy --only firestore:rules`.
- Tarayıcı API anahtarı yalnızca yetkili alan adlarına (HTTP referrer kısıtlaması) açıktır. Firebase web yapılandırması istemciye açıktır; gizli bilgi değildir, erişim Firestore kuralları ve Google yetkili alan adlarıyla korunur.

### Ortam değişkenleri

Firebase web yapılandırması kaynak kodda tutulmaz. Yerel geliştirme için proje kökünde `.env.local` oluştur (`.gitignore` kapsamındadır):

```bash
cp .env.example .env.local
# VITE_FIREBASE_* ve VITE_GOOGLE_CLIENT_ID değerlerini doldur
```

GitHub Actions ortamında aynı değerler depo **Settings → Secrets and variables → Actions → Variables** altında `VITE_FIREBASE_*` ve `VITE_GOOGLE_CLIENT_ID` adlarıyla tanımlıdır ve derleme adımına aktarılır. Böylece API anahtarı depo geçmişine yeni commit’lerde eklenmez.

### Bitiş saati menüsü

Düzenleyicideki “Bitiş saati” düğmesi, 07:00–24:00 arası tüm bitişleri (`1 saat`…`18 saat`) gösteren özel bir listbox açar. Menü `body` üzerinde `position: fixed` olarak konumlanır; düzenleyicinin `overflow` alanı tarafından kırpılmaz, alan varsa yukarı doğru açılır ve seçili saat görünür kalacak şekilde kaydırılır. Klavye: `↑` `↓` `Home` `End` ile gezin, `Enter`/`Boşluk` ile seç, `Esc` ile kapat.

## Veri ve gizlilik

- **Giriş yapmadan:** Tüm planlar yalnızca bu tarayıcının `localStorage` alanında (`hafta-tahtasi:v1`) tutulur; hiçbir veri sunucuya gönderilmez.
- **Google ile giriş yapınca:** Haftalar Google hesabına bağlı Firestore’da `users/{uid}/weeks/...` altında saklanır. Yalnızca sen okuyup yazabilirsin. Firebase Authentication adını, e-posta adresini ve (varsa) profil fotoğrafını sağlar; başka bir veri toplanmaz, analytics kapalıdır.
- Tarayıcı verilerini temizlemek yerel kopyayı siler; bulut kopyası hesabında kalır ve tekrar girişte geri gelir. Yine de önemli planlar için ara ara **Dışa aktar** ile JSON yedeği almak iyi bir alışkanlıktır.
- Çıkış yaptığında bu cihazdaki yerel kopya silinir; kayıtlar hesabına bağlı bulutta bekler.

## GitHub Pages

`main` dalına yapılan her gönderim, GitHub Actions üzerinden siteyi otomatik olarak derleyip GitHub Pages’e yayınlar. Depo ayarlarında **Settings → Pages → Build and deployment → Source** olarak **GitHub Actions** seçilidir.

Canlı adres: https://ulaschnotexist.github.io/hafta-tahtasi/
