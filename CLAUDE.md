# SoleCost: çalışma kuralları

## Geliştirme akışı (dev → production)
- Yeni işlerin PR'ları **`dev`** dalına açılır (`base=dev`). CI ("test", mobil değişiklikte "check") geçince `dev`'e birleştirilir.
- Vercel `dev` dalını önizleme olarak yayınlar. Bu ortam Neon'daki **dev** veritabanına bağlıdır (production'dan sıfırlanmış kopya). İşler orada denenir.
- **Production'a alma yalnız kullanıcı "production'a al" deyince yapılır.**
  - `dev → main` sürüm PR'ı açılır. Gövdesinde sürüme giren işler ve production'da çalıştırılacak migration SQL'leri sırayla listelenir.
  - Kullanıcı production'da SQL'i çalıştırıp "Çalıştırdım" der, sonra birleştirilir.
  - Ardından Vercel Production dağıtımı GitHub deployment statuses'tan kontrol edilir.
- **Acil düzeltme (hotfix):** doğrudan `main`'e PR açılır. Birleştirildikten sonra `main`, `dev`'e de birleştirilir; dallar ayrışmaz.
- `staging` dalı ve Neon staging branch'i kullanılmıyor.
- Mobil mağaza derlemeleri (EAS) yalnız `main`'den alınır.

## Migration
- Migration SQL'i PR gövdesine yazılır. Veritabanı **Neon** (Supabase değil); SQL "Neon SQL Editor"de çalıştırılır.
- Sıra:
  1. `dev` PR'ında kullanıcı SQL'i Neon **dev** branch'inde çalıştırır ve "Çalıştırdım" der; ondan sonra `dev`'e birleştirilir.
  2. Sürüm PR'ında aynı SQL production'da çalıştırılır. Kullanıcı önce production'dan anlık bir Neon branch'i açar (geri dönüş noktası).
- `DROP`, `DELETE` ya da `WHERE`siz `UPDATE` içeren SQL, PR'da ayrıca işaretlenir.
- Yedekleme ve geri yükleme: `docs/YEDEKLEME.md`.
