# Veritabanı yedekleme ve geri yükleme

> Vercel ya da Neon çökerse adım adım kurtarma: [`KURTARMA.md`](KURTARMA.md).

Production veritabanı (Neon) iki katmanla korunur:

| Katman | Ne | Ne kadar geriye | Ne zaman kullanılır |
| --- | --- | --- | --- |
| Neon geçmişe dönüş (PITR) | Neon'un kendi kaydı | Free planda birkaç saat (Launch: 7 gün) | Az önce yanlış silinen / bozulan veri |
| Düzenli yedek (günde 4 kez) | `pg_dump` → AES-256 şifreli → Google Drive | Günlükler 30 gün, aylık 12 ay | Geç fark edilen hata, Neon hesabı / Neon sorunu, başka sağlayıcıya geçiş |

- **Düzenli yedek:** günde 4 kez, TSİ 03:00 / 09:00 / 15:00 / 21:00, `.github/workflows/db-backup.yml`. Ayın 1'indeki gece yedeği aylık klasöre de kopyalanır. Hata olursa GitHub e-posta gönderir.
- **Geri yükleme denemesi:** ayda bir, `.github/workflows/db-restore-test.yml`. Son yedeği geçici bir PostgreSQL'e açar, tablo ve satır sayılarını yazar. Canlı veritabanına dokunmaz.
- **Kapsam:** Görseller, PDF'ler ve e-belge XML'leri veritabanında tutulduğu için yedeğin içindedir.

## Kurulum (bir kez)

### 1. Google Drive yetkisi (`RCLONE_CONFIG`)
Kendi bilgisayarında:
1. rclone'u kur: https://rclone.org/downloads/
2. `rclone config` çalıştır ve şunları seç:
   - `n` (yeni) → ad: **gdrive** → tür: **drive**
   - client_id / client_secret: boş bırak
   - scope: **drive.file**. rclone yalnız kendi oluşturduğu dosyaları görür; Drive'ındaki diğer dosyalara erişemez.
   - Diğer sorular varsayılan. "Use auto config" → **y**; tarayıcıda Google hesabınla izin ver.
3. Dene: `rclone mkdir gdrive:SoleCost-Yedek` ve `rclone lsd gdrive:`
4. `rclone config file` komutunun gösterdiği dosyayı aç. **Tüm içeriğini** GitHub → Settings → Secrets and variables → Actions → New repository secret → `RCLONE_CONFIG` olarak yapıştır.

**"rate_limit_exceeded" (403) hatası alırsan:** rclone'un herkesle paylaştığı Google bağlantısı o an dolu demektir. Kendi bağlantını oluştur:
1. https://console.cloud.google.com → yeni proje → **Google Drive API**'yi etkinleştir.
2. Google Auth Platform → **Branding**:
   - Uygulama adı ve e-posta.
   - Ana sayfa `https://www.solecost.com`, gizlilik `https://www.solecost.com/gizlilik`, yetkili alan adı `solecost.com`.
   - **Logo yükleme.** Logo, Google'ın incelemesini başlatır.
3. **Audience** → **Publish app** → "In production". Test durumunda Google bağlantıyı 7 günde keser.
4. **Clients** → Create client → **Desktop app** → indirilen JSON'daki `client_id` ve `client_secret` değerlerini `rclone config`'te ilgili sorulara gir.
5. Tarayıcıdaki "Google bu uygulamayı doğrulamadı" uyarısında **Gelişmiş → rclone'a git** (uygulama senin).

Bağlantı koparsa: `rclone config reconnect gdrive:` → `rclone.conf` içeriğiyle `RCLONE_CONFIG` secret'ını güncelle.

OneDrive için aynı adımlar geçerli, tür **onedrive**. Uzak bağlantının adı gdrive değilse, Actions → Variables altında `BACKUP_REMOTE` değişkeni o adla eklenir.

### 2. Yalnız okuma yetkili veritabanı rolü (`PROD_DATABASE_URL`)
1. Neon Console → production branch → Roles → **New role**: `backup_reader`. Parolayı kopyala.
2. Neon SQL Editor'de (production) çalıştır:
   ```sql
   GRANT pg_read_all_data TO backup_reader;
   ```
3. Connection details → rol `backup_reader`, **Connection pooling kapalı** (direct). Çıkan adresi `PROD_DATABASE_URL` secret'ı olarak ekle.

Bu rol veriyi okuyabilir ama değiştiremez. Adres sızsa bile veri silinemez.

### 3. Şifreleme parolası (`BACKUP_PASSPHRASE`)
- Uzun, rastgele bir parola üret (ör. şifre yöneticisiyle 32+ karakter) ve `BACKUP_PASSPHRASE` secret'ı olarak ekle.
- **Bu parolayı şifre yöneticisinde ve kâğıtta sakla, Drive'a koyma.** Parola kaybolursa yedekler açılamaz.

### 4. İlk deneme
1. GitHub → Actions → **Veritabanı yedeği** → Run workflow. İş yeşil bitmeli ve Drive'da `SoleCost-Yedek/gunluk/solecost-….dump.gpg` görünmeli.
2. Actions → **Yedek geri yükleme denemesi** → Run workflow. Günlükte firma / kullanıcı / sipariş / satış sayıları yazmalı.

## Yedekle birlikte saklanması gereken anahtarlar
Şifre yöneticisinde ya da kâğıtta tutulur, Drive'a konmaz:

| Anahtar | Neden |
| --- | --- |
| `BACKUP_PASSPHRASE` | Yedek dosyalarını açar |
| `EINVOICE_SECRET_KEY` (Vercel) | Veritabanındaki şifreli e-Fatura entegratör bilgilerini açar. Kaybolursa firmalar bilgilerini yeniden girer |
| `NEXTAUTH_SECRET` (Vercel) | Değişirse yalnız herkes yeniden giriş yapar |

## Geri yükleme

### A. Az önce olan bir hata (birkaç saat içinde)
Neon Console → **Restore** (Backup & Restore):
1. Production branch'i hatadan önceki bir zamana göre geri al. Neon, mevcut hâli otomatik olarak yedek branch'e kaydeder.
2. Emin değilsen önce o zamandan **yeni bir branch** aç. Veriyi orada kontrol edip gerekli satırları SQL ile taşı.

### B. Gece yedeğinden geri yükleme
1. Drive'dan istenen günün `solecost-….dump.gpg` dosyasını indir.
2. Şifresini çöz (parola sorulur):
   ```bash
   gpg --output solecost.dump --decrypt solecost-2026-12-14_0300.dump.gpg
   ```
3. Neon'da **yeni bir branch** aç (production'ı doğrudan ezme). Bağlantı adresini al (direct).
4. Yükle:
   ```bash
   psql "<yeni branch adresi>" -c 'DROP SCHEMA public CASCADE'
   pg_restore --no-owner --no-privileges --exit-on-error -d "<yeni branch adresi>" solecost.dump
   ```
   İlk komut yeni branch'teki mevcut tabloları siler. Adresin **yeni branch** olduğundan emin ol.
5. Kontrol et: ör. `SELECT count(*) FROM "Company";`.
6. Ya Vercel'de `DATABASE_URL` / `DIRECT_URL` değerlerini bu branch'e çevir → Redeploy, ya da yalnız gereken satırları production'a taşı.

### C. Başka bir sağlayıcıya geçiş (Neon tamamen kullanılamazsa)
Yedek standart PostgreSQL biçimindedir. PostgreSQL 15+ çalıştıran her yere açılır: başka bir Neon hesabı, Supabase, AWS RDS, DigitalOcean, kendi sunucun. Şemada Neon'a özel eklenti yoktur.
1. Yeni sağlayıcıda boş bir veritabanı aç.
2. Yukarıdaki B'nin 1, 2, 4 ve 5. adımlarını yeni veritabanının adresiyle uygula.
3. Vercel → Settings → Environment Variables:
   - `DATABASE_URL`: havuzlu (pooled) adres; yoksa direct adres.
   - `DIRECT_URL`: direct adres.
   - Değişkenleri güncelle → Redeploy.
4. `db-backup.yml` için `PROD_DATABASE_URL` secret'ını yeni adresle güncelle.

Kayıp: son yedekten sonraki veri (en fazla ~6 saat).

## Dev'i production'la eşitleme
Deneme ortamı `dev`'dir; `staging` kullanılmıyor. Akış: `CLAUDE.md` → Geliştirme akışı.

1. Neon Console → Branches: dev'in **parent**'ı production olmalı.
2. Branch → **Reset from parent**. Şema ve veri production'ın kopyası olur; o branch'teki eski veri silinir.
   - Parent production değilse: eski branch'i sil → production'dan aynı adla yeni branch aç → Vercel'deki Preview / Development `DATABASE_URL` ve `DIRECT_URL` değerlerini yeni adresle güncelle.
3. Sıfırlamadan sonra:
   - Dev artık **gerçek müşteri verisi** içerir. Bağlantı adresleri production kadar gizli tutulur.
   - Dev'den **gerçek e-belge gönderilmemeli**. Dev uygulamasında E-Fatura Ayarları'nda ortam **test** yapılır ya da entegratör bilgileri silinir.

## Migration kuralı
- Yeni migration SQL'i önce **dev**'de, sürümde **production**'da (Neon SQL Editor) çalıştırılır.
- Production'da çalıştırmadan önce Neon'da production'dan anlık bir branch aç (ör. `once-<migration-adi>`). Sorun çıkarsa geri dönüş tek tıktır.
- `DROP`, `DELETE` ya da `WHERE`siz `UPDATE` içeren migration'lar PR açıklamasında ayrıca belirtilir.
