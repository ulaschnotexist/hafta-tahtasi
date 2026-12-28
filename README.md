# weekKit

**Haftanı planla. Saat saat.**

weekKit; Pazartesi–Pazar, 06:00–24:00 arasındaki 18 saati saatlik dilimlere bölen sade bir haftalık planlayıcıdır. Hafta Tahtam’da kişisel planını yaparsın; **shareKit** ile bir haftayı ya da tarihsiz boş bir hafta düzenini başkalarıyla canlı paylaşırsın. Site **Türkçe, English ve Deutsch** dillerinde çalışır.

- Canlı site: https://ulaschnotexist.github.io/hafta-tahtasi/
- weekKit: https://ulaschnotexist.github.io/hafta-tahtasi/planla.html
- shareKit: https://ulaschnotexist.github.io/hafta-tahtasi/paylasim.html
- Rehber: https://ulaschnotexist.github.io/hafta-tahtasi/rehber.html
- Profil: https://ulaschnotexist.github.io/hafta-tahtasi/profil.html

## Sayfalar

| Sayfa | Dosya | İçerik |
| --- | --- | --- |
| Ana sayfa | `index.html` | Marka, kısa tanıtım ve weekKit / shareKit / Rehber yönlendirmeleri |
| weekKit | `planla.html` | Haftalık tahta, düzenleyici, notlar, ilerleme, dışa/içe aktarma |
| shareKit | `paylasim.html` | Paylaşım oluşturma, bağlantı/izin/kişi yönetimi, canlı ortak tahta |
| Rehber | `rehber.html` | Kısa kullanım ipuçları ve klavye kısayolları |
| Profil | `profil.html` | Görünen ad, profil fotoğrafı / avatar rengi, hesap durumu |

`planla.html` ve `paylasim.html` aynı kabuğu (`src/app-shell.html`) ve aynı istemci mantığını (`src/main.ts`) kullanır. `index.html`, `rehber.html` ve `profil.html` hafif ortak sayfa paketini (`landing.ts`, `landing.css`) kullanır; ana sayfa ve rehber Firebase yüklemez.

## Özellikler

- **7 gün × 18 saat:** 126 saatlik dilim. Tıkla veya sürükle; sürüklenen aralık içeride yuvarlatılmış tek bir kart gibi kesintisiz boyanır. Aynı başlık ve renkteki ardışık saatler, hücre içinde kenarlardan boşluklu, yumuşak köşeli tek parça bir etkinlik kartı olur; saat satırı çizgileri kartın içinden geçmez, sütun çizgileri görünür kalır. Kart silinince ızgara çizgileri geri gelir.
- **Düzenleyici:** Başlık (60 karakter), altı kategori, hızlı öneriler, yukarı açılan bitiş saati menüsü ve **zengin metin notu**. Boş not alanına tıklanınca ortada, arka planı karartan bir pencere doğrudan düzenleme modunda açılır; Apple Notes tarzı araç çubuğuyla başlık (H1/H2/paragraf), kalın/italik/altı çizili/üstü çizili (seçili metinde ya da imlecin olduğu kelimede aç/kapa), madde ve numaralı liste, yazı rengi, vurgu rengi ve biçim temizleme (silgi) yapılabilir. Klavye kısayolları (Cmd/Ctrl+B/I/U, geri al/yinele), düz metin yapıştırma ve güvenli geri al/yinele geçmişi vardır. Metin uzunluğunda kullanıcı sınırı yoktur. Kaydedilen not, düzenleyicide **sarı, kıvrık köşeli bir postit not kağıdı** görünümüne dönüşür; blokta küçük bir simgeyle görünür. Postit önizlemesine tıklanınca pencere ilk olarak yalnızca notu gösteren görüntüleme modunda açılır; **Düzenle** düğmesine basınca araç çubuğu ve editör gelir. Zengin HTML, izin verilen etiket ve renklerle sınırlandırılarak temizlenir; eski düz metin notlar da çalışmaya devam eder. Bitiş saati değiştirilirken yazılan başlık, renk ve not korunur.
- **Ana sayfa arka planı:** Pembe→sarı gradyan, sayfa yüksekliğinden bağımsız olarak köşeden köşeye altbilgiye kadar uzanır; altta boşluk kalmaz.
- **Tamamlama:** Çift tıkla, `Boşluk` tuşuna bas ya da düzenleyicide işaretle. Yüzde, saat sayıları, gün başlıkları ve gün kartları anında güncellenir.
- **Hafta / Gün görünümü:** Masaüstünde hafta; telefonda otomatik gün görünümü. Gün sekmeleri ve gün kartlarıyla gezinme.
- **Çok dilli arayüz:** Türkçe (varsayılan), English, Deutsch. Dil seçici masaüstünde üst şeritte, mobilde menü içindedir; seçim `weekkit:lang` anahtarında saklanır ve sayfa yenilemeden uygulanır. Tarih, gün, ay, kategori, öneri, bildirim, onay ve erişilebilirlik metinleri dahil tüm arayüz çevrilidir.
- **Giriş (isteğe bağlı):** Üst şeritteki **Giriş yap / Log in / Anmelden** düğmesi Google ile oturum açar; ilerleme hesaba bağlı olarak saklanır. Giriş yapmadan da site bu cihazda çalışır. `?login=1` bağlantısı giriş penceresini açar.
- **Profil:** Menüdeki **Profil** bağlantısıyla açılır. Görünen ad, fotoğraf yükleme (tarayıcıda 144 px JPEG’e küçültülür) veya renkli baş harf avatarı seçilir. Yerel profil `weekkit:profile:v1` anahtarında tutulur; giriş yapıldığında ad/fotoğraf hesap bilgisinin görünen kısmının yerine geçer.
- **Genel sayfalarda hesap durumu ve hesap menüsü:** Ana sayfa, rehber ve profil başlığı giriş yapılmışsa “Giriş yap” yerine ad + avatar düğmesini gösterir. Bu düğmeye basmak doğrudan profil sayfasına atmaz; weekKit içindeki **MENÜ** penceresiyle aynı estetikte (ikon daireli satırlar, kesikli ayraçlar, aynı kart ölçüleri) bir hesap menüsü açar: **Profil**, **Şimdi eşitle** (`planla.html?sync=1` ile eşitleme) ve **Çıkış yap**. Mobilde menüdeki hesap düğmesi de aynı menüyü açar. Firebase yüklemeyen hafif sayfalar bunun için uygulama sayfalarının yazdığı `weekkit:account:v1` önbelleğini okur; çıkışta önbellek ve yerel haftalar temizlenir. Profil sayfası oturumu ayrıca doğrular.
- **shareKit:**
  - **Kişisel haftadan tamamen ayrıdır:** Paylaşım oluşturulurken seçilen haftanın yalnızca o andaki kopyası alınır. Hafta Tahtam’daki sonraki değişiklikler (ekleme, silme, temizleme, içe aktarma) paylaşımlı haftaları; paylaşımlı haftalardaki değişiklikler kişisel planı ve kişisel bulut kaydını etkilemez.
  - **Tarihli hafta veya boş hafta:** “Boş hafta · tarihsiz genel düzen” seçeneğiyle tarihe bağlı olmayan, boş başlayan genel bir hafta düzeni paylaşılabilir. Tahtada gün numaraları gösterilmez. Ad oluştururken verilir; sahibi sonradan **tahta başlığının kendisini doğrudan düzenleyerek** (ayrı bir giriş çubuğu yok; Enter kaydeder, Esc iptal eder) veya hafta henüz açılmamışken bile paylaşım kartındaki küçük kalem ikonuyla değiştirebilir. Tarihli haftaların başlığı da değiştirilebilir.
  - **Bağlantı ve izin:** Bağlantı için Görüntüleme veya Düzenleme seçilir. Görüntüleyenler salt okunur tahta görür; düzenleyiciler saat ekleyebilir, güncelleyebilir, not yazabilir, tamamlandı işaretleyebilir ve silebilir.
  - **Canlı yayın:** Tüm değişiklikler Firestore `onSnapshot` ile anında yansır. Canlı güncelleme açık düzenleyicideki taslağı, imleci ve açık bitiş menüsünü bozmaz.
  - **Yönetim:** Sahip bağlantı iznini değiştirebilir, bağlantıyı yeni katılımlara kapatabilir, kişilerin rolünü değiştirebilir, kişiyi çıkarabilir, adı değiştirebilir veya paylaşımı silebilir. Sahibi olmayan üyeler de kompakt çubuktaki **Paylaşımdan ayrıl** düğmesiyle kendi istekleriyle paylaşımdan çıkabilir; yalnızca kendi üyelik kayıtları silinir, diğer kişilerin erişimi ve kişisel plan etkilenmez (`isSelfLeave` kuralı).
  - **Sade arayüz:** Yeni paylaşım ayrı bir pencerede oluşturulur; kartlar yalnızca ad, rol, tarih ve kısa istatistik gösterir. Seçili paylaşım kompakt bir çubukla (rol, canlı durum, Ayarlar ve silme) temsil edilir; hafta adı, tarih aralığı ve sahibi için yeniden adlandırma kalemi tahta başlığında (KPI’nın solunda) yer alır. Bağlantı, izin ve kişi ayarları yalnızca **Ayarlar** düğmesine basınca aşağı kayarak açılan panelde görünür.
- **Yedekleme:** Tüm kişisel haftalar `weekkit-YYYY-MM-DD.json` olarak indirilir; içe aktarma doğrular ve temizler.
- **Klavye & erişilebilirlik:** Ok tuşları, `Enter`, `Boşluk`, `Esc`, `Home/End`; görünür odak halkaları, ARIA etiketleri, `prefers-reduced-motion`, canlı bildirimler.
- **Hafiflik:** Sabit gren kaplaması yok; seçim sırasında tablo yeniden kurulmaz; sürükleme önizlemesi `requestAnimationFrame` ile boyanır.
- **Koyu tema:** Tüm sayfalarda (ana sayfa, weekKit, shareKit, Rehber, Profil) sağ üstteki güneş/ay düğmesi açık ve koyu tema arasında geçirir. Seçim `weekkit:theme` anahtarında saklanır, ilk açılışta sistem tercihi kullanılır; tüm paneller, tahta, gün başlıkları, postit notlar, düzenleyici, pencereler, menüler ve altbilgi koyu palete uyarlanır. Android APK'da durum ve gezinme çubukları da tema rengine uyar.

## Teknoloji ve klasör yapısı

Vite 7 + TypeScript 5.9, saf DOM/CSS. Kimlik doğrulama ve bulut için Firebase Auth (Google Identity Services token akışı) + Cloud Firestore. Reklam, analytics veya izleme yoktur. Yazı tipleri (`Anton`, `Space Grotesk`, `Space Mono`) paketle gelir.

```
index.html / rehber.html / profil.html   Halka açık hafif sayfalar
planla.html / paylasim.html              Uygulama sayfaları (ortak kabuk)
src/app-shell.html                       Uygulama kabuğu (üst şerit, sekmeler, tahta, düzenleyici, modallar)
src/main.ts                              Durum, kayıt, eşitleme, shareKit, notlar, i18n bağlantısı
src/cloud.ts                             Tembel yüklenen Firebase Auth + Firestore katmanı
src/i18n.ts                              TR / EN / DE sözlüğü, tarih-dil verileri, data-i18n uygulayıcı
src/user-profile.ts                      Yerel profil, avatar ve fotoğraf küçültme
src/landing.ts / landing.css             Ana sayfa, rehber, profil etkileşimleri ve stilleri
src/profile.ts                           Profil sayfası mantığı
src/shared.css / style.css               Uygulama düzeni ve tahta tasarım sistemi
firestore.rules                          Kişisel ve paylaşımlı hafta güvenlik kuralları
vite.config.ts                           Çok sayfalı derleme (home, planner, shared, guide, profile)
```

## Geliştirme

Gereksinim: Node.js 20.19+ (önerilen 22 LTS).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build -> dist/
npm run preview    # dist/ önizleme (4173)
npm run typecheck
```

Firebase web yapılandırması kaynak kodda tutulmaz. `.env.example` dosyasını `.env.local` olarak kopyalayıp `VITE_FIREBASE_*` ve `VITE_GOOGLE_CLIENT_ID` değerlerini doldur. GitHub Actions aynı adlarla **Settings → Secrets and variables → Actions → Variables** altında tanımlıdır ve derleme adımına geçirilir. API anahtarı HTTP referrer kısıtlıdır.


## Android uygulaması (APK)

Site, Android WebView içinde tamamen çevrimdışı çalışan yerel varlıklarla paketlenir. WebView `https://ulaschnotexist.github.io/hafta-tahtasi/` adresini yükler; ancak bu adresin altındaki tüm dosyalar `shouldInterceptRequest` ile APK içindeki `assets/www/` klasöründen servis edilir. Böylece:

- Yerel planlayıcı, notlar, diller, tema ve tüm sayfalar internetsiz çalışır; Firebase çağrıları çevrimiçiyken normal şekilde eşitlenir.
- Origin üretim adresiyle aynı kaldığı için paylaşım bağlantıları (`paylasim.html?share=...`) doğrudan üretim adresiyle oluşturulur; uygulama bu bağlantıları intent ile açabilir.
- **Google ile giriş** Android Credential Manager (`GetGoogleIdOption`, `serverClientId` = web istemci kimliği) üzerinden yerel hesap seçiciyle ID belirteci alır ve Firebase `signInWithCredential` akışına köprülenir. Firebase projesinde Android uygulaması `com.weekkit.app` ve debug imza anahtarının SHA-1 parmak izi tanımlıdır.
- **Dışa aktarma** dosyası `AndroidBridge.saveFile` ile cihazın İndirilenler klasörüne (MediaStore) kaydedilir; **içe aktarma** ve profil fotoğrafı Android dosya seçiciyi (`onShowFileChooser`) açar; panoya kopyalama yerel köprüyle yedeklenir.
- Sistem geri tuşu WebView geçmişinde geri gider; durum çubuğu açık, gezinme çubuğu koyu renktedir ve altbilgiyle kesintisiz birleşir; ekran klavyesi açıldığında düzenleyici kartı klavyenin üstünde kalır.

Klasör: `android/` (saf Java + Gradle; WebView dışında ağır bağımlılık yoktur, yalnızca Credential Manager kimlik doğrulaması).
Gereksinimler: Android SDK (platform 34, build-tools), JDK 17+ ve Gradle 8.9 (wrapper dahil).

```bash
npm run android:build   # web'i derler, varlıkları kopyalar, weekkit-android.apk üretir
adb install -r weekkit-android.apk
adb shell am start -n com.weekkit.app/.MainActivity
```

`android/local.properties` (git dışı) SDK yolunu ve `googleWebClientId` değerini `.env.local` dosyasından alır. Farklı bir imza anahtarı kullanılırsa SHA-1 parmak izi Firebase projesine (`weekKit Android`, `com.weekkit.app`) eklenmelidir.

## Firebase ve veri modeli

- Proje: `hafta-tahtasi-a92aa` (eur3, Native mod). Yetkili alan adları: `localhost`, `ulaschnotexist.github.io`, `hafta-tahtasi-a92aa.firebaseapp.com`, `hafta-tahtasi-a92aa.web.app`. Yalnızca Google sağlayıcısı açıktır.
- **Kişisel haftalar:** `users/{uid}/weeks/{YYYY-MM-DD}` → `{ cells, updatedAt }`. Hücre: `{ title, cat, done, note? }`. `note` isteğe bağlıdır; güvenli etiket ve renklerle sınırlandırılmış zengin HTML olarak saklanır, eski düz metin notlar da okunur. Yalnızca sahibi okur/yazar. Yerel depo anahtarı geriye dönük uyumluluk için `hafta-tahtasi:v1`’dir.
- **Paylaşımlı haftalar:** `sharedWeeks/{shareId}` → `{ ownerUid, weekKey, title, cells, updatedAt, createdAt, linkRole, linkEnabled, memberUids, roles, members, updatedBy }`.
  - `weekKey`: tarihli haftada pazartesi (`YYYY-MM-DD`), boş haftada `""`.
  - `title`: 1–60 karakter, satır sonu içermez. Eski belgelerde alan yoksa istemci “53. Hafta / Week 53 / KW 53” veya “Genel Hafta / General week / Allgemeine Woche” gösterir.
  - Kurallar: `get` üyeler ve bağlantı açıksa girişli kullanıcılar için; `list` yalnızca `memberUids` array-contains sorgusuyla üyelere açıktır. Girişli kullanıcı bağlantı açıkken yalnızca kendini bağlantının izniyle ekleyebilir. Düzenleyiciler yalnızca `cells`, `updatedAt`, `updatedBy`; sahip başlık, ayarlar, roller, kişiler ve silme işlemlerini yapabilir. `weekKey`, `ownerUid`, `createdAt` değiştirilemez. Bağlantı kapalıyken üye olmayanlar okuyamaz/katılamaz.
  - Kuralları yayınlama: `firebase deploy --only firestore:rules`.
- **Gizlilik:** Girişsiz kullanımda veriler yalnızca tarayıcıda tutulur. Paylaşılan haftalar yalnızca bağlantıya erişebilen girişli kişilere açıktır; paylaşım silinince diğer kişilerin erişimi kalkar. Çıkışta cihazdaki yerel kopya temizlenir.
