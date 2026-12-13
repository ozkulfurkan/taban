import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { backfillRates } from '@/lib/exchange-rates';

/** Rapor uçları: firma kullanıcısı (izin kontrolü merkezi: lib/access.ts → "reports") */
export async function reportUser() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

/** Rapor aralığındaki eksik kur günlerini arka planda (en fazla 30 gün) tamamlar; raporu bekletmez */
export function warmRates(from: string, to: string) {
  // Testlerde dış ağa çıkılmaz (sonuç kur tablosundaki bilinen kayıtlara bağlı kalsın)
  if (process.env.RATES_OFFLINE === '1') return;
  backfillRates(from, to, 30).catch(() => {});
}
