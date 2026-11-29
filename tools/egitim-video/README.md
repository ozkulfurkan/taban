# Eğitim videoları

Her modül için demo ortamında gerçek işlemleri yapan, ekranda adım adım açıklama yazan kullanım videoları.

- Modüller: `modules/*.mjs` (`{ slug, title, summary, recap, prepare?, as?, mobile?, run(h) }`)
  - `as`: `staff` (varsayılan), `portal`, `buyer` ya da `none` (oturumsuz; kayıt videosu)
  - `mobile: true`: telefon çerçevesinde mobil uygulama gösterilir (mobil web çıktısı :8090)
- Kayıt: `node tools/egitim-video/record.mjs [slug,...]` → `out/<slug>.mp4` (1920×1080)
  - Ön koşul: demo veritabanıyla web `:3001` (bkz. `.claude/skills/verify`), mobil video için mobil web çıktısı `:8090`
  - Kayıt videosu (`kayit`): web sunucusu `NOTIFY_OUTBOX=/tmp/egitim-outbox.jsonl` ile başlatılır; doğrulama e-postası bu dosyadan okunur
  - `STEPS=1` adımları yazdırır; hata olursa `out/_hata_<slug>.png`
- YouTube başlık/açıklama: `node tools/egitim-video/youtube.mjs > tools/egitim-video/youtube.json`
- Yayın: dosyalar `public/egitim/` altında (solecost.com/egitim/<slug>.mp4); YouTube'a bu adresten yüklenir
