# App Store ekran görüntüleri

iPhone 6.9" (1320 × 2868) mağaza görselleri: mobil uygulamanın web çıktısından demo verisiyle çekilir, üstüne başlık eklenir.

1. Demo veritabanıyla web `:3001` (bkz. `.claude/skills/verify`).
2. Mobil web çıktısı yerel API'ye bağlı olarak `:8090`'da:
   `cd mobile && EXPO_PUBLIC_API_URL=http://localhost:3001 npx expo export --platform web --output-dir /tmp/mweb && npx serve -s -l 8090 /tmp/mweb`
3. `node tools/store-shots/capture.mjs /tmp/raw 3` → ham ekranlar (3x)
4. `node tools/store-shots/frame.mjs /tmp/raw mobile/store/ios/screenshots` → başlıklı mağaza görselleri

Başlıklar `frame.mjs` içindeki listede. App Store Connect → sürüm → "iPhone 6.9 inç ekran" bölümüne sırayla yüklenir.
