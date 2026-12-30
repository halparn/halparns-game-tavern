# Halparn’s Game Tavern

**Altı Cevap** arkadaşlarla aynı ekranda oynanan Türkçe bir takım yarışması. Televizyon soru panosunu gösterir, telefonlar yarışma butonuna dönüşür. Sunucu cevapları laptoptan girer ve gizli cevapları önceden görmeden oyuna katılabilir.

## Beş botla prova

Node.js 22 veya üzeriyle çalışır. Paket kurulumu gerekmez.

```sh
git clone https://github.com/halparn/halparns-game-tavern.git
cd halparns-game-tavern
node server.js --practice
```

1. Laptopta [prova panelini](http://127.0.0.1:3001/?prova=5555) aç. Terminalde gösterilen yönetici kodunu gir.
2. **Odayı aç** ve ardından **TV ekranı** düğmesini kullan.
3. Telefonla QR kodunu okut veya **Laptoptan oyuncu olarak katıl** seçeneğini kullan.
4. **Yeni tur** ile başla. Botlardan önce butona bas ve takımının cevaplarını panelde yaz.

## Arkadaşlarla oyun

```sh
node server.js
```

[Sunucu panelinde](http://127.0.0.1:3000) 2–10 kişilik oda oluştur. TV ve laptop için iki ayrı ekran veya tarayıcı penceresi kullan. Telefonların aynı yerel ağdaki bilgisayara bağlanabilmesi gerekir. Konuk ağı ve cihaz izolasyonu bağlantıyı engelleyebilir.

- En hızlı oyuncu başlar. Düelloda daha popüler cevabı bulan takım devam eder.
- Her takım kendi puanını alır. Daha az popüler cevaplar daha değerlidir.
- Yanlışta sıra değişir. İki yanlış yapan takım turdan çıkar.
- Tüm cevaplar bulununca veya iki takım da elenince tur biter.

## Kendi soruların

Oyun varsayılan olarak altı örnek soru içerir. Kendi havuzun için `private/questions.json` oluştur. Her soru altı cevap grubu içermeli. Grupları en popülerden başlayarak sırala. Her grubun ilk ifadesi ekranda görünür, diğerleri de doğru kabul edilir.

```json
[
  {
    "question": "Bir renk söyleyin.",
    "answers": [["Kırmızı", "Al"], ["Mavi"], ["Sarı"], ["Yeşil"], ["Mor"], ["Turuncu"]]
  }
]
```

Özel sorular ve oda kayıtları Git dışında kalır. Sunucu güvenilen yerel ağlar için tasarlanmıştır. İnternete doğrudan açmayın.

## Geliştirme

- `game.js` oyun kuralları ve cevap eşleştirme
- `server.js` HTTP, SSE, oda kayıtları ve QR üretimi
- `practice.js` botlar ve örnek sorular
- `public/` sunucu, TV ve telefon ekranları
- `qr/` qrcode-terminal paketindeki QRCode modülü ve lisans bilgileri

`node test.js` ayrı bir geçici dizinde altı oyuncuyla entegrasyon testlerini çalıştırır.

## Vercel ve Supabase

Vercel, `public/` içindeki ekranları ve `api/game.js` işlevini yayınlar. Bulut sürümünde oda durumu Supabase Postgres üzerinde saklanır. Aynı sürüme yapılan eşzamanlı yazmalardan yalnızca biri kabul edilir. Bot zamanları oyun kaydına yazılır. Bağlı ekranlar durumu sorguladığında süresi gelen bot oynar.

1. Yeni bir Supabase projesinde `supabase/migrations/` altındaki SQL dosyasını uygula.
2. Rastgele bir sunucu anahtarı üret. Anahtarın SHA-256 özetini küçük harfli hex olarak özel `tavern_private.config.digest` sütununa tek satır ekle.
3. Vercel üretim ortamında `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TAVERN_SECRET` (sunucu anahtarı), `TAVERN_PIN` (yönetici kodu) ve `PRACTICE_INVITE` (32 rastgele hex karakteri) tanımla. Gerçek değerleri repoya yazma.
4. GitHub reposunu Vercel’e bağla. Ana sayfada yönetim paneli, `/?prova=5555` adresinde beş botlu prova bulunur. Oyuncu daveti TV'deki QR kodla paylaşılır.

Bulut sürümü yalnızca örnek soruları kullanır. Özel yerel sorular ve kayıtlar dağıtıma dahil edilmez.
