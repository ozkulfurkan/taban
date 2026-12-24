export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendDailySummaries } from '@/lib/daily-summary';
import { runDueRecurringSales } from '@/lib/recurring-run';
import { sendDueReminders } from '@/lib/reminders';
import { backfillRates, parseTcmbXml, saveRates } from '@/lib/exchange-rates';

export async function GET(req: NextRequest) {
  // Vercel Cron Jobs sends Authorization: Bearer <CRON_SECRET>
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  // Secret tanımlı değilse uç kapalıdır (aksi halde herkes tüm firmaların kurlarını ezebilirdi)
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  }

  // Günlük özet e-postası (TR 10:00): kur sonucundan bağımsız gönderilir
  const summary = await sendDailySummaries().catch(e => { console.error('daily-summary', e); return { error: String(e) }; });
  // Ödeme hatırlatıcıları: o günün (ve kaçırılmış) hatırlatıcıları atanan kişiye bildirilir
  const reminders = await sendDueReminders().catch(e => { console.error('reminders', e); return { error: String(e) }; });
  // Tekrarlayan satışlar: otomatik olanlar kesilir, diğerleri bildirilir
  const recurring = await runDueRecurringSales().catch(e => { console.error('recurring-sales', e); return { error: String(e) }; });

  try {
    const res = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', {
      headers: { Accept: 'application/xml' },
      cache: 'no-store',
    });

    if (!res.ok) throw new Error(`TCMB responded ${res.status}`);

    const xml = await res.text();

    const parse = (code: string): number | null => {
      const re = new RegExp(
        `CurrencyCode="${code}"[^>]*>[\\s\\S]*?<ForexSelling>([\\d.]+)<\\/ForexSelling>`
      );
      const m = xml.match(re);
      return m ? parseFloat(m[1]) : null;
    };

    const usd = parse('USD');
    const eur = parse('EUR');

    if (!usd || !eur) throw new Error('Could not parse rates from TCMB response');

    // Update all companies
    await prisma.company.updateMany({
      data: { usdToTry: usd, eurToTry: eur },
    });

    // Günlük kur geçmişi (raporlarda belge tarihindeki kur); son 10 günde eksik gün varsa arşivden tamamlanır
    const day = parseTcmbXml(xml);
    if (day) await saveRates(day).catch(e => console.error('rates-save', e));
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
    await backfillRates(tenDaysAgo, new Date().toISOString().slice(0, 10), 15).catch(e => console.error('rates-backfill', e));

    const dateMatch = xml.match(/Date="([^"]+)"/);

    return NextResponse.json({
      ok: true,
      usd,
      eur,
      tcmbDate: dateMatch?.[1] ?? null,
      updatedAt: new Date().toISOString(),
      summary,
      reminders,
      recurring,
    });
  } catch (e: any) {
    console.error('Cron update-rates error:', e);
    return NextResponse.json({ error: e.message, summary, reminders, recurring }, { status: 502 });
  }
}
