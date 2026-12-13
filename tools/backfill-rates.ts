// İlk kurulum: en eski satış/alış tarihinden bugüne TCMB günlük kurlarını ExchangeRate tablosuna doldurur.
// Kullanım: DATABASE_URL=... npx tsx tools/backfill-rates.ts [başlangıç YYYY-MM-DD]
import { prisma } from '../lib/prisma';
import { backfillRates } from '../lib/exchange-rates';

async function main() {
  const arg = process.argv[2];
  let from = arg;
  if (!from) {
    const [inv, pur] = await Promise.all([
      prisma.invoice.aggregate({ _min: { date: true } }),
      prisma.purchase.aggregate({ _min: { date: true } }),
    ]);
    const min = [inv._min.date, pur._min.date].filter(Boolean).sort((a, b) => a!.getTime() - b!.getTime())[0];
    from = (min ?? new Date()).toISOString().slice(0, 10);
  }
  const to = new Date().toISOString().slice(0, 10);
  console.log(`Kurlar dolduruluyor: ${from} → ${to}`);
  let total = 0;
  for (;;) {
    const r = await backfillRates(from!, to, 200);
    total += r.fetched;
    console.log(`  ${r.fetched} gün indirildi, ${r.missing.length} gün yayın yok (tatil)`);
    if (r.fetched === 0) break;
  }
  console.log(`Bitti: ${total} gün.`);
  await prisma.$disconnect();
}
main().catch(e => { console.error(e); process.exit(1); });
