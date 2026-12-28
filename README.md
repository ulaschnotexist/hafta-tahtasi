# Hafta Tahtası

**Yedi gün. On sekiz saat. Tek tahta.**

Pazartesiden pazara, her gün **06:00–24:00** arasındaki 18 saati saatlik dilimlere bölen haftalık planlama tahtası. Bir saati tıkla ya da birkaç saati fareyle sürükleyip boya; aktiviteni yaz, rengini seç, tamamladıkça işaretle. Her şey otomatik kaydedilir; Google hesabınla giriş yaparsan tüm haftaların hesabına bağlı buluta eşitlenir. Bir haftayı ya da tarih seçmeden, adını verdiğin genel bir hafta düzenini bağlantıyla paylaşıp görüntüleme ya da düzenleme izniyle birlikte canlı olarak da planlayabilirsin.

> Krem kâğıt dokusu, baskı tipografisi, renkli gün blokları ve oyuncu çıkartmalarla eski usul bir planlama defteri hissi.

## Sayfalar

Site tek bir uygulama sayfası değil, birbirine tıklanarak geçilebilen dört sayfadır:

| Sayfa | Adres | Ne işe yarar? |
| --- | --- | --- |
| Ana sayfa | `index.html` (`/`) | Sade tanıtım: ne olduğu, üç adım, paylaşımlı haftalar ve başlama düğmeleri |
| Hafta Tahtam | `planla.html` | Kişisel haftalık tahta, düzenleyici, ilerleme, dışa/içe aktarma |
| Paylaşımlı Haftalar | `paylasim.html` | Paylaşım oluşturma, bağlantı ve izin yönetimi, paylaşılan haftaların listesi ve canlı ortak tahta |
| Nasıl çalışır? | `rehber.html` | Ayrıntılı rehber, klavye kısayolları, sık sorulan sorular |

`planla.html` ve `paylasim.html` aynı uygulama kabuğunu (`src/app-shell.html`) ve aynı istemci mantığını (`src/main.ts`) kullanır. Ana sayfa ve rehber ise hafif, ayrı bir pakettir (`src/landing.ts` + `src/landing.css`); Firebase bu sayfalarda hiç yüklenmez.

Üst şeritte yalnızca marka, hesap düğmesi ve menü bulunur. Sayfa geçişleri üst şeridin altındaki ince sekme şeridinden yapılır; sürüm bilgisi altbilgide yazar.

## Neler var?

- **7 gün × 18 saat**: Pazartesi–Pazar, 06:00–24:00. Toplam 126 saatlik dilim.
- **Hızlı planlama**: Tek tıkla saat seç; sürükleyerek birden fazla saati aralık olarak boya. Aynı isim ve renkteki ardışık saatler tek bir blok gibi görünür.
- **Düzenleyici panel**: Aktivite adı (60 karakter), altı kategori (İş, Odak, Spor, Kişisel, Sosyal, Dinlenme), hızlı öneriler ve **yukarı açılan özel bitiş saati menüsü** (07:00–24:00 arası tüm seçenekler kaydırılabilir; düzenleyicinin alt kenarında kırpılmaz).
- **İlerleme takibi**: Bir bloğa çift tıkla ya da düzenleyicide “Tamamlandı işaretle”ye bas. Haftalık yüzde, planlanan/tamamlanan saat sayısı, gün başlıklarındaki mini çubuklar ve “Gün gün ilerleme” kartları anında güncellenir.
- **Google ile giriş ve bulut kaydı**: Sağ üstteki hesap düğmesiyle oturum aç. Kişisel haftaların Firestore’da `users/{uid}/weeks/{hafta}` altında saklanır; başka bir cihazda aynı hesapla girdiğinde buluttan gelir. Giriş yapmadan da Hafta Tahtam yalnızca bu cihazda çalışır.
- **Akıllı eşitleme**: Giriş sırasında yerel ve bulut haftaları zaman damgasına göre birleştirilir (yeni olan kazanır); yalnızca yerelde olan haftalar buluta yüklenir. Sonraki değişiklikler kısa bir gecikmeyle (debounce) buluta yazılır; bağlantı koparsa değişiklikler yerelde bekler ve çevrimiçi olunca yeniden denenir.
- **Çıkış güvenliği**: Çıkış yapmadan önce bekleyen değişiklikler buluta gönderilir. Çıkışta cihazdaki yerel kopya silinir; kayıtlar hesabına bağlı bulutta kalır ve tekrar girişte geri gelir.
- **Hafta gezinme**: Önceki/sonraki hafta ve “Bu hafta” düğmesi. Geçmiş ve gelecek haftalar ayrı ayrı saklanır.
- **Hafta / Gün görünümü**: Masaüstünde tam hafta; telefonda ve dar ekranlarda otomatik gün görünümü. İstediğin zaman üstteki düğmeyle geçiş yapabilirsin.
- **Paylaşımlı haftalar**:
  - **Kişisel haftadan tamamen ayrıdır:** Paylaşım oluşturulurken seçilen haftanın yalnızca bir kopyası alınır. Sonrasında “Hafta Tahtam”daki ekleme, silme, temizleme veya içe aktarma işlemleri sahip olunan paylaşımlı haftaları; paylaşımlı haftalardaki değişiklikler de kişisel planı etkilemez.
  - **Tarihsiz “boş hafta”:** Belirli bir haftaya bağlı olmayan, boş başlayan genel bir hafta düzeni paylaşılabilir. Adı oluştururken verilir; sahibi sonradan kalem düğmesiyle değiştirebilir (tarihli haftaların başlığı da değiştirilebilir). Boş haftada tahta gün numaraları olmadan yalnızca günler ve saatlerle gösterilir.
  - Bir haftayı bağlantıyla paylaş; bağlantıya giren girişli kişiler haftayı otomatik olarak kendi Paylaşımlı Haftalar listesinde bulur.
  - Bağlantı için **Görüntüleme** ya da **Düzenleme** izni seçilir. Görüntüleyenler salt okunur bir tahta görür; düzenleyiciler saat ekleyebilir, güncelleyebilir, tamamlandı işaretleyebilir ve silebilir.
  - Tüm değişiklikler Firestore `onSnapshot` ile **canlı** yayılır; sayfa yenilemek gerekmez.
  - Paylaşımın sahibi bağlantı iznini sonradan değiştirebilir, bağlantıyı yeni katılımlara kapatabilir, kişilerin rolünü tek tek değiştirebilir, birini çıkarabilir, paylaşımı yeniden adlandırabilir veya silebilir.
  - Paylaşımlı Haftalar sayfası sade tutulur: yeni paylaşım ayrı bir pencerede oluşturulur; kartlar yalnızca ad, rol, tarih ve kısa istatistik gösterir; seçili paylaşımın bağlantı, izin ve kişi ayarları tek bir detay kartında toplanır.
- **Yedekleme**: Tüm kişisel haftaları JSON olarak dışa aktar; başka bir yerde içe aktar. İçe aktarma verileri doğrular ve temizler.
- **Haftayı temizleme**: Onaylı, yalnızca görünen haftayı siler; bulut kaydından da kaldırır. O hafta paylaşımlıysa bağlantıyı açan kişilerin tahtası da boşalır.
- **Klavye**: Yön tuşlarıyla hücreler arasında gez; `Enter` ile seç, `Boşluk` ile tamamlandı işaretle, `Esc` ile kapat. Bitiş menüsü ok tuşları, Home/End, Enter ve Esc ile kullanılabilir. Gün sekmeleri ok tuşlarıyla değişir.
- **Erişilebilirlik**: Belirgin odak halkaları, `aria-label`’lar, `role="tab"`/`aria-current`, `prefers-reduced-motion` desteği, anlamlı renk kontrastı ve ekran okuyucu için canlı bildirimler.
- **Yazdırma**: Tarayıcıdan yazdırırken tahta sade bir çizelgeye dönüşür.

## Performans notları

Düşük donanımlı cihazlarda akıcı kalması için:

- **Sayfalar ayrı paketlere bölündü**: Ana sayfa ve rehber yalnızca küçük bir landing paketi yükler (JS ~0,9 kB, CSS ~28 kB). Uygulama sayfalarında ana paket ~92 kB (gzip ~28 kB), Firebase SDK’sı (~602 kB) ayrı bir parçadır ve yalnızca ihtiyaç anında dinamik olarak yüklenir; paylaşım sayfasında hemen, Hafta Tahtam’da sayfa boşta kalınca.
- **Seçim sırasında tam tablo yeniden çizilmez**: Hücre seçmek, sürüklemek veya bitiş saatini değiştirmek yalnızca etkilenen hücrelerin sınıflarını günceller; 126 hücreli ızgara yalnızca veri değiştiğinde yeniden kurulur.
- **Sürükleme önizlemesi `requestAnimationFrame` ile kare başına en fazla bir kez boyanır.**
- **Sabit tam ekran gren kaplaması ve `mix-blend-mode` kaldırıldı**: Gren artık gövde arka planında tekrar eden hafif bir PNG dokusu; kaydırmada ekstra kompozit maliyeti yok.
- **Canlı paylaşım güncellemeleri düzenleyiciyi bozmaz**: Uzak değişiklik geldiğinde tahta tazelenir; açık düzenleyicideki taslak, imleç konumu ve açık bitiş menüsü korunur.
- **Ekran dışı bölümler** (`content-visibility: auto`) ilk açılışta çizilmez; aşağı kaydırdıkça hazırlanır.
- Bitiş menüsü yalnızca açıldığında oluşturulur ve `body` üzerinde sabit konumlanır.

## Nasıl kullanılır?

1. **Seç.** Hafta Tahtam sayfasında boş bir saate tıkla. Birden fazla saat için fareyle sürükle. Dokunmatikte tek saate dokun, ardından **Bitiş saati** düğmesine basıp açılan listeden bitiş saatini seç.
2. **Yaz.** Aktivitenin adını yaz, kategori rengini seç ve `Enter`’a bas. Aynı aralığa tekrar tıklayarak her zaman düzenleyebilirsin.
3. **Tamamla.** Dolu bir saate çift tıkla ya da düzenleyicide **Tamamlandı işaretle**’ye bas. İlerleme anında kaydedilir.
4. **Buluta al.** Sağ üstteki hesap düğmesinden **Google ile devam et**’i seç. Yerel haftaların hesabına bağlı buluta eşitlenir.
5. **Paylaş.** Paylaşımlı Haftalar sayfasında **Yeni paylaşım** kartından bir hafta ve bağlantı izni seçip **Bağlantı oluştur**’a bas. Bağlantıyı gönderdiğin girişli kişi haftayı otomatik olarak açar.

## Geliştirme

Gereksinim: Node.js 20.19+ (önerilen: 22 LTS).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # üretim derlemesi -> dist/ (dört HTML sayfası)
npm run preview    # derlemeyi önizle
npm run typecheck  # TypeScript denetimi
```

Teknoloji yığını: **Vite + TypeScript**, saf DOM/CSS; kimlik doğrulama ve bulut için **Firebase Auth (Google) + Cloud Firestore**. Çok sayfalı derleme `vite.config.ts` içindeki `rollupOptions.input` ile yapılır. Çalışma zamanında reklam, analytics veya izleme yoktur. Yazı tipleri (`Anton`, `Space Grotesk`, `Space Mono`) paketle birlikte gelir.

### Klasör yapısı

```
index.html                 Ana sayfa (landing)
planla.html                Hafta Tahtam sayfası (uygulama kabuğunu yükler)
paylasim.html              Paylaşımlı Haftalar sayfası (aynı kabuğu yükler)
rehber.html                Nasıl çalışır? sayfası
src/app-shell.html         Uygulama sayfalarının ortak HTML kabuğu (üst şerit, sekmeler, tahta, düzenleyici, modallar)
src/main.ts                Durum yönetimi, kayıt, bulut eşitleme, paylaşımlı haftalar, etkileşimler, render
src/cloud.ts               Tembel yüklenen Firebase Auth + Firestore katmanı (kişisel ve paylaşımlı haftalar)
src/shared.css             Uygulama sayfası düzeni, paylaşım merkezi, salt görüntüleme stilleri
src/landing.ts             Ana sayfa + rehber etkileşimleri (mobil menü, yıl)
src/landing.css            Ana sayfa + rehber tasarımı
src/style.css              Tahta tasarım sistemi ve duyarlı stiller
firestore.rules            Kişisel haftalar ve paylaşımlı haftalar için erişim/doğrulama kuralları
firebase.json / .firebaserc  Firebase proje yapılandırması
public/favicon.svg         Site simgesi
.github/workflows/deploy.yml  GitHub Pages otomatik yayını
```

### Firebase projesi

- Proje: `hafta-tahtasi-a92aa` (“Hafta Tahtasi”)
- Kimlik doğrulama: Google sağlayıcısı açık; diğer sağlayıcılar (e-posta/şifre vb.) kapalıdır. Yetkili alan adları `localhost`, `ulaschnotexist.github.io`, `hafta-tahtasi-a92aa.firebaseapp.com`, `hafta-tahtasi-a92aa.web.app`.
- Giriş akışı: **Google Identity Services** (token modeli, popup) ile alınan Google erişim jetonu, Firebase Auth’ta `signInWithCredential` ile oturuma dönüştürülür. Böylece `firebaseapp.com` yardımcı alan adına veya üçüncü taraf çerezlerine ihtiyaç duyulmaz. OAuth Web istemcisinin yetkili JavaScript kaynakları: `http://localhost`, `http://localhost:5000`, `http://localhost:5173`, `https://hafta-tahtasi-a92aa.firebaseapp.com`, `https://ulaschnotexist.github.io`.
- Giriş için tarayıcı popup’ına izin vermelidir. Popup engellenirse site “Açılır pencere engellendi” uyarısı gösterir; adres çubuğundaki popup engelleyicisinden bu siteye izin verip tekrar denemek yeterlidir. GIS betiği ve bulut modülü Hafta Tahtam’da sayfa boşta kaldığında önceden yüklenir; paylaşım sayfasında hemen yüklenir.
- Firestore: `eur3` (Avrupa), Native mod, ücretsiz katman.
- **Kişisel haftalar:** `users/{uid}/weeks/{YYYY-MM-DD}` → `{ cells: map, updatedAt: timestamp }`. Yalnızca sahibi okur/yazar.
- **Paylaşımlı haftalar:** `sharedWeeks/{shareId}` →
  `{ ownerUid, weekKey, title, cells, updatedAt, createdAt, linkRole: 'viewer'|'editor', linkEnabled, memberUids: [uid], roles: { uid: 'owner'|'editor'|'viewer' }, members: { uid: { uid, role, name, email, photo, joinedAt } }, updatedBy }`.
  - `weekKey` tarihli haftalarda pazartesi anahtarıdır (`YYYY-MM-DD`); tarihsiz boş haftalarda boş dizedir (`""`). `title` paylaşımın görünen adıdır (1–60 karakter; boş haftalarda serbestçe değiştirilebilir; alanı olmayan eski belgelerde istemci “53. Hafta” / “Genel Hafta” varsayılanını gösterir).
  - `shareId`, 18 rastgele bayttan üretilen 24 karakterlik URL güvenli bir kimliktir; bağlantı `paylasim.html?share={shareId}` biçimindedir.
  - Kurallar: üyeler listelerini yalnızca `memberUids` dizisinde kendileri olan belgeler için alabilir. Bağlantı açıksa girişli bir kullanıcı belgeyi kimliğiyle okuyabilir ve yalnızca kendisini bağlantının o anki izniyle ekleyebilir. Düzenleyiciler yalnızca `cells`, `updatedAt`, `updatedBy` alanlarını değiştirebilir; sahip başlığı, ayarları (`linkRole`, `linkEnabled`), rolleri ve kişileri yönetebilir; silme yalnızca sahibe aittir. Bağlantı kapatıldığında üye olmayanlar okuyamaz ve katılamaz. `weekKey`, `ownerUid` ve `createdAt` sahip tarafından değiştirilemez.
  - Kuralları yayınlamak için: `firebase deploy --only firestore:rules`.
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

- **Giriş yapmadan:** Tüm kişisel planlar yalnızca bu tarayıcının `localStorage` alanında (`hafta-tahtasi:v1`) tutulur; hiçbir veri sunucuya gönderilmez. Paylaşımlı haftalar için Google hesabıyla giriş gerekir.
- **Google ile giriş yapınca:** Kişisel haftalar Firestore’da `users/{uid}/weeks/...` altında saklanır. Firebase Authentication adını, e-posta adresini ve (varsa) profil fotoğrafını sağlar; başka bir veri toplanmaz, analytics kapalıdır.
- **Paylaşımlı haftalarda:** Paylaştığın haftanın oluşturma anındaki kopyası, başlığı, hafta anahtarı ve üyelerin adı/e-postası `sharedWeeks/{shareId}` belgesinde tutulur. Bu belge kişisel haftalardan ayrıdır; bir taraftaki değişiklik diğerine otomatik yazılmaz. Bağlantıya sahip ve giriş yapmış kişiler katılabilir; bağlantıyı yalnızca görmesini istediğin kişilerle paylaş. Bağlantı kapatıldığında yeni katılım engellenir; paylaşım silindiğinde diğer kişiler erişimini kaybeder. Kişisel haftaların aksini istemedikçe kimseyle paylaşılmaz.
- Tarayıcı verilerini temizlemek yerel kopyayı siler; bulut kopyası hesabında kalır ve tekrar girişte geri gelir. Yine de önemli planlar için ara ara **Dışa aktar** ile JSON yedeği almak iyi bir alışkanlıktır.
- Çıkış yaptığında bu cihazdaki yerel kopya ve paylaşım listesi temizlenir; kişisel kayıtlar hesabına bağlı bulutta bekler.

## GitHub Pages

`main` dalına yapılan her gönderim, GitHub Actions üzerinden siteyi otomatik olarak derleyip GitHub Pages’e yayınlar. Depo ayarlarında **Settings → Pages → Build and deployment → Source** olarak **GitHub Actions** seçilidir.

Canlı adres: https://ulaschnotexist.github.io/hafta-tahtasi/

- Ana sayfa: https://ulaschnotexist.github.io/hafta-tahtasi/
- Hafta Tahtam: https://ulaschnotexist.github.io/hafta-tahtasi/planla.html
- Paylaşımlı Haftalar: https://ulaschnotexist.github.io/hafta-tahtasi/paylasim.html
- Nasıl çalışır?: https://ulaschnotexist.github.io/hafta-tahtasi/rehber.html
