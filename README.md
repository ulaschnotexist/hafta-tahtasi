# Hafta Tahtası

**Yedi gün. On sekiz saat. Tek tahta.**

Pazartesiden pazara, her gün **06:00–24:00** arasındaki 18 saati saatlik dilimlere bölen haftalık planlama tahtası. Bir saati tıkla ya da birkaç saati fareyle sürükleyip boya; aktiviteni yaz, rengini seç, tamamladıkça işaretle. Her şey tarayıcına otomatik kaydedilir.

> Krem kâğıt dokusu, baskı tipografisi, renkli gün blokları ve oyuncu çıkartmalarla eski usul bir planlama defteri hissi.

## Neler var?

- **7 gün × 18 saat**: Pazartesi–Pazar, 06:00–24:00. Toplam 126 saatlik dilim.
- **Hızlı planlama**: Tek tıkla saat seç; sürükleyerek birden fazla saati aralık olarak boya. Aynı isim ve renkteki ardışık saatler tek bir blok gibi görünür.
- **Düzenleyici panel**: Aktivite adı (60 karakter), altı kategori (İş, Odak, Spor, Kişisel, Sosyal, Dinlenme), hızlı öneriler ve bitiş saatini değiştirme.
- **İlerleme takibi**: Bir bloğa çift tıkla ya da düzenleyicide “Tamamlandı işaretle”ye bas. Haftalık yüzde, planlanan/tamamlanan saat sayısı, gün başlıklarındaki mini çubuklar ve “Gün gün ilerleme” kartları anında güncellenir.
- **Otomatik kayıt**: Her değişiklik `localStorage`’a yazılır. Haftalar arasında ileri/geri gezsen bile tüm haftaların kayıtlı kalır.
- **Hafta gezinme**: Önceki/sonraki hafta ve “Bu hafta” düğmesi. Geçmiş ve gelecek haftalar ayrı ayrı saklanır.
- **Hafta / Gün görünümü**: Masaüstünde tam hafta; telefonda ve dar ekranlarda otomatik gün görünümü. İstediğin zaman üstteki düğmeyle geçiş yapabilirsin.
- **Yedekleme**: Tüm haftaları JSON olarak dışa aktar; başka bir tarayıcıda/cihazda içe aktar. İçe aktarma verileri doğrular ve temizler.
- **Haftayı temizleme**: Onaylı, yalnızca görünen haftayı siler.
- **Klavye**: Yön tuşlarıyla hücreler arasında gez; `Enter` ile seç, `Boşluk` ile tamamlandı işaretle, `Esc` ile kapat. Gün sekmeleri ok tuşlarıyla değişir.
- **Erişilebilirlik**: Belirgin odak halkaları, `aria-label`’lar, `prefers-reduced-motion` desteği, anlamlı renk kontrastı ve ekran okuyucu için canlı bildirimler.
- **Yazdırma**: Tarayıcıdan yazdırırken tahta sade bir çizelgeye dönüşür.

## Nasıl kullanılır?

1. **Seç.** Boş bir saate tıkla. Birden fazla saat için fareyle sürükle. Dokunmatikte tek saate dokun, ardından düzenleyicideki **Bitiş saati** menüsünden aralığı uzat.
2. **Yaz.** Aktivitenin adını yaz, kategori rengini seç ve `Enter`’a bas. Aynı aralığa tekrar tıklayarak her zaman düzenleyebilirsin.
3. **Tamamla.** Dolu bir saate çift tıkla ya da düzenleyicide **Tamamlandı işaretle**’ye bas. İlerleme anında kaydedilir.

## Geliştirme

Gereksinim: Node.js 20.19+ (önerilen: 22 LTS).

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # üretim derlemesi -> dist/
npm run preview    # derlemeyi önizle
npm run typecheck  # TypeScript denetimi
```

Teknoloji yığını: **Vite + TypeScript**, saf DOM/CSS. Çalışma zamanında harici API, sunucu, çerez veya izleme yoktur. Yazı tipleri (`Anton`, `Space Grotesk`, `Space Mono`) paketle birlikte gelir.

### Klasör yapısı

```
index.html                 Sayfa iskeleti, hero illüstrasyonu, rehber ve modallar
src/main.ts                Durum yönetimi, kayıt, etkileşimler, render
src/style.css              Tasarım sistemi ve duyarlı stiller
public/favicon.svg         Site simgesi
.github/workflows/deploy.yml  GitHub Pages otomatik yayını
```

## Veri ve gizlilik

Tüm planlar yalnızca kullandığın tarayıcının `localStorage` alanında (`hafta-tahtasi:v1`) tutulur. Sunucuya hiçbir veri gönderilmez. Tarayıcı verilerini temizlersen planlar da silinir; bu yüzden önemli planlarını ara ara **Dışa aktar** ile JSON yedeği olarak saklaman iyi olur.

## GitHub Pages

`main` dalına yapılan her gönderim, GitHub Actions üzerinden siteyi otomatik olarak derleyip GitHub Pages’e yayınlar. Depo ayarlarında **Settings → Pages → Build and deployment → Source** olarak **GitHub Actions** seçili olmalıdır.
