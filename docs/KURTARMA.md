# Kurtarma planı: Vercel ya da Neon çökerse

Bu belge "sabah uyandım, site açılmıyor" anında adım adım ne yapılacağını anlatır. Yedekleme ayrıntıları: [`YEDEKLEME.md`](YEDEKLEME.md).

## Özet

| Ne çöktü | Ne yapılır | Süre | Veri kaybı |
| --- | --- | --- | --- |
| **Vercel** (site açılmıyor, veritabanı sağlam) | Render'daki yedek sunucuyu aç + DNS'i çevir (Runbook A) | **15–30 dk** | Yok |
| **Neon kısa kesinti** (1 saatten az) | Bekle, kullanıcılara duyur | — | Yok |
| **Neon uzun kesinti / hesap / veri kaybı** | Son yedeği başka PostgreSQL'e aç (Runbook B) | **~1 saat** | En çok ~6 saat (yedek günde 4 kez) |
| **İkisi birden** | Önce B, sonra A | ~1,5 saat | En çok ~6 saat |

Hazırlık yapılmadan (Render kurulu değil, TTL yüksek) aynı iş 4–8 saat sürer. **Bu yüzden "Bir kez yapılacaklar" bölümü şimdiden tamamlanmalı.**

## Bir kez yapılacaklar (hazırlık)

### 1. DNS TTL'ini düşür (5 dk)
Alan adı firmasının panelinde (`solecost.com`) `www` ve `@` kayıtlarının **TTL** değerini **300** (5 dakika) yapın.
- TTL yüksekse (ör. 3600 ya da 86400), DNS değişikliği kullanıcılara saatlerce ulaşmaz.
- Bugünkü kayıtları ekran görüntüsüyle bir yere kaydedin. Vercel'e geri dönerken aynı değerler girilecek.

### 2. Uptime takibi (10 dk)
Çöktüğünü sabah değil, çöktüğü anda öğrenmek için:
1. https://uptimerobot.com → ücretsiz hesap.
2. New Monitor → **HTTP(s)** → URL `https://www.solecost.com/api/health` → aralık 5 dakika.
3. Alert contacts: e-posta. Mobil uygulamasını kurarsanız telefon bildirimi de gelir.

`/api/health` uygulama ve veritabanı çalışıyorsa **200**, veritabanına ulaşılamıyorsa **503** döner. Gizli bilgi göstermez.

### 3. Gizli bilgiler şifre yöneticisinde (15 dk)
Vercel'e erişilemezse bu değerler ancak buradan alınır. Vercel → Project → Settings → Environment Variables'tan **Production** değerlerini şifre yöneticisine kopyalayın:

| Değişken | Ne işe yarar | Kaybolursa |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | Neon bağlantısı | Neon'dan yeniden alınır |
| `NEXTAUTH_SECRET` | Oturumlar | Herkes yeniden giriş yapar |
| `EINVOICE_SECRET_KEY` | Şifreli e-Fatura entegratör bilgileri | Firmalar entegratör bilgisini yeniden girer |
| `CRON_SECRET` | Zamanlanmış işler | Yenisi üretilir |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (ve varsa `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`) | E-posta | Gmail uygulama şifresi yeniden alınır |
| `EXPO_ACCESS_TOKEN` | Mobil bildirim | Expo'dan yeniden alınır |
| `EDESPATCH_TEMPLATE_CODE`, `NEXT_PUBLIC_*` | Ayarlar | Vercel'deki değerler |
| `BACKUP_PASSPHRASE` | Yedekleri açar | **Yedekler açılamaz** |

> Önceki güvenlik raporundaki sızan anahtarlar (Neon parolası, `NEXTAUTH_SECRET`, SMTP) henüz değiştirilmediyse önce onları değiştirin, sonra yeni değerleri kaydedin.

### 4. Render'da yedek sunucuyu kur (30–45 dk, bir kez)
1. https://render.com → GitHub ile giriş → `ozkulfurkan/taban` reposuna izin verin.
2. **New → Blueprint** → repo `ozkulfurkan/taban`, dal `main`. Render `render.yaml`'ı okur ve üç servis önerir:
   - `solecost-yedek`: web sitesi.
   - `solecost-yedek-kur` ve `solecost-yedek-hesap-silme`: zamanlanmış işler.
3. İstenen gizli değerleri girin. **Bu ilk kurulum bir tatbikattır:**
   - `DATABASE_URL` / `DIRECT_URL` olarak Neon'un **dev** branch'ini kullanın (production değil).
   - `NEXTAUTH_URL` değerini geçici olarak `https://solecost-yedek.onrender.com` yapın.
4. Deploy bitince `https://solecost-yedek.onrender.com/api/health` adresi `{"ok":true,"db":"ok","host":"render"}` göstermeli. Giriş yapıp birkaç ekranı açın.
5. Bitince üç servisi de **Suspend** edin (Settings → Suspend). Askıdayken ücret yok ya da çok düşük; zamanlanmış işler Vercel'dekilerle çift çalışmaz.

Ücret: kullanıldığı sürece web servisi Starter planla aylık ~7 $, cron'lar dakika başına çok küçük ücret.

### 5. Tatbikat: 3 ayda bir (20 dk)
Render servisini Resume edin → **Manual Deploy → Deploy latest commit** (`main`). `/api/health` 200 dönüyor mu, giriş yapılabiliyor mu bakın. Sonra Suspend edin. Aylık **Yedek geri yükleme denemesi** iş akışı zaten otomatik çalışır (GitHub Actions).

## Teşhis (ilk 5 dakika)

1. **https://www.solecost.com/api/health** açın:
   - Sayfa hiç açılmıyor / Vercel hata sayfası → uygulama tarafı (Vercel ya da DNS).
   - `503` ve `"db":"down"` → veritabanı (Neon).
   - `200` → site çalışıyor; sorun belirli bir ekranda ya da kullanıcının bağlantısında.
2. Durum sayfaları:
   - https://www.vercel-status.com
   - https://neonstatus.com
   - Alan adı firmasının durum sayfası
3. **Karar:**
   - Sağlayıcı "kesinti var, düzeltiliyor" diyorsa ve 1 saatten kısa süreceği belliyse: **bekleyin**, kullanıcılara duyurun (aşağıdaki metin).
   - 1 saati geçtiyse, süre belirsizse ya da hesap erişimi gittiyse: ilgili runbook'u uygulayın.

## Runbook A: Vercel çöktü (veritabanı sağlam), 15–30 dk

1. Render → `solecost-yedek` → **Resume**. Kod güncel değilse **Manual Deploy → Deploy latest commit**. Derleme 5–10 dk sürer.
2. Environment'ta kontrol edin:
   - `DATABASE_URL` / `DIRECT_URL` = **production** Neon adresleri (tatbikatta dev girilmişti; değiştirin).
   - `NEXTAUTH_URL` = `https://www.solecost.com`.
   - Değiştirdiyseniz kaydedin; servis yeniden başlar.
3. `https://solecost-yedek.onrender.com/api/health` → `{"ok":true,"db":"ok","host":"render"}`.
4. Render → `solecost-yedek` → **Settings → Custom Domains**: `www.solecost.com` ve `solecost.com` ekleyin. Render, girilecek DNS kayıtlarını gösterir.
5. Alan adı panelinde:
   - `www` → **CNAME** `solecost-yedek.onrender.com`.
   - `@` (kök) → Render'ın verdiği **A** kaydı.
   - Vercel'in eski kayıtlarını silin ya da değiştirin.
6. 5–10 dk içinde Render SSL sertifikasını otomatik alır. `https://www.solecost.com/api/health` → `"host":"render"`. Site ve mobil uygulama artık Render'dan çalışır; mobil için güncelleme gerekmez.
7. Zamanlanmış işler: `solecost-yedek-kur` ve `solecost-yedek-hesap-silme` → **Resume**.

**Vercel geri gelince:**
1. DNS'i eski Vercel kayıtlarına çevirin (hazırlıkta aldığınız ekran görüntüsü).
2. `/api/health` → `"host":"vercel"` görününce Render'daki üç servisi **Suspend** edin.

## Runbook B: Neon kullanılamıyor, ~1 saat

1. Yeni PostgreSQL açın (15 sürüm ve üstü). En hızlısı:
   - **Render → New → PostgreSQL**, bölge Frankfurt, Basic plan; ya da
   - Supabase / başka bir Neon hesabı.
2. Son yedeği açın: [`YEDEKLEME.md`](YEDEKLEME.md) → **Geri yükleme B ve C**. Özetle: Drive → `SoleCost-Yedek/gunluk/` → en yeni dosya → `gpg --decrypt` → `pg_restore`.
3. Kontrol edin: `SELECT count(*) FROM "Company";` gibi sayımlar.
4. Uygulamanın baktığı yerde (Vercel ya da Render) `DATABASE_URL` ve `DIRECT_URL` değerlerini yeni veritabanına çevirin → Redeploy / Restart.
5. `/api/health` → 200.
6. GitHub → Settings → Secrets → `PROD_DATABASE_URL` değerini yeni veritabanının yalnız okuma rolüyle güncelleyin. Yedekler artık yeni yerden alınır.
7. Kullanıcılara son yedekten sonraki kayıtları (en çok ~6 saat) yeniden girmelerini duyurun.

**Neon geri gelince:** yeni veritabanında çalışmaya devam edilebilir. Neon'a dönülecekse yeni veritabanından `pg_dump` alıp Neon'a yükleyin (aynı adımlar, ters yönde) ve adresleri değiştirin.

## Runbook C: ikisi birden
Önce **B** (veritabanı), sonra **A** (uygulama). A'nın 2. adımında veritabanı adresi olarak B'de açılan veritabanını girin.

## Kullanıcılara duyuru metni

> **SoleCost'ta geçici kesinti**
> Altyapı sağlayıcımızdaki bir sorun nedeniyle SoleCost'a şu an erişilemiyor. Verileriniz güvende ve yedekli. Sistemi yedek sunucumuza taşıyoruz; tahmini süre {süre}. Gelişmeleri bu kanaldan paylaşacağız. Anlayışınız için teşekkür ederiz.

Veri kaybı olduysa ekleyin:

> Son yedek {tarih saat} itibarıyla alındı. Bu saatten sonra girdiğiniz kayıtları (satış, tahsilat, sipariş) kontrol edip eksik olanları yeniden girmenizi rica ederiz.

## Teknik notlar
- `Dockerfile`: yedek sunucu imajı. Next.js bağımsız çıktısı yalnız Docker'da kullanılır (`STANDALONE=1`); Vercel derlemesi değişmez.
- `render.yaml`: Render Blueprint. Gizli değerler repoya yazılmaz (`sync: false`).
- `.github/workflows/docker.yml`: imaj her `main` push'unda ve haftada bir derlenip ayağa kaldırılır. Yedek sunucu her an derlenebilir kalır; bozulursa GitHub e-posta gönderir.
- `app/api/health`: sağlık ucu. Uptime takibi ve Render bunu kullanır.
- Dosyalar (görsel, PDF, e-belge XML) veritabanında tutulur. Veritabanı yedeği tüm veriyi kapsar; ayrıca dosya taşımaya gerek yoktur.
