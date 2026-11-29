// Günlük TCMB döviz satış kurları (1 birim döviz kaç TL). Raporlar belge tarihindeki kuru bu tablodan alır.
// Kaynak: https://www.tcmb.gov.tr/kurlar/today.xml (bugün) ve kurlar/YYYYMM/DDMMYYYY.xml (arşiv; hafta sonu ve
// tatillerde dosya yoktur, o günler için bir önceki iş gününün kuru kullanılır).
import { prisma } from '@/lib/prisma';

export const RATE_CURRENCIES = ['USD', 'EUR'] as const;
export type RateCurrency = (typeof RATE_CURRENCIES)[number];
export type DayRates = { date: string; rates: Partial<Record<RateCurrency, number>> };

const TCMB = 'https://www.tcmb.gov.tr/kurlar';

/** "2026-11-28" → Date (UTC gece yarısı; DATE kolonuyla eşleşir) */
export const dayToDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
/** Date → "2026-11-28" (UTC) */
export const dateToDay = (d: Date) => d.toISOString().slice(0, 10);

/** TCMB XML'inden tarih ve döviz satış kurları */
export function parseTcmbXml(xml: string): DayRates | null {
  // <Tarih_Date Tarih="28.11.2026" Date="11/28/2026" ...>
  const m = xml.match(/Tarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  if (!m) return null;
  const date = `${m[3]}-${m[2]}-${m[1]}`;
  const rates: DayRates['rates'] = {};
  for (const c of RATE_CURRENCIES) {
    const r = xml.match(new RegExp(`CurrencyCode="${c}"[^>]*>[\\s\\S]*?<ForexSelling>([\\d.]+)</ForexSelling>`));
    const v = r ? parseFloat(r[1]) : NaN;
    if (Number.isFinite(v) && v > 0) rates[c] = v;
  }
  return Object.keys(rates).length ? { date, rates } : null;
}

/** Kurları kaydeder (aynı gün varsa günceller) */
export async function saveRates(day: DayRates) {
  for (const c of RATE_CURRENCIES) {
    const rate = day.rates[c];
    if (!rate) continue;
    await prisma.exchangeRate.upsert({
      where: { currency_date: { currency: c, date: dayToDate(day.date) } },
      create: { currency: c, date: dayToDate(day.date), rate },
      update: { rate },
    });
  }
}

async function fetchXml(url: string): Promise<string | null> {
  const res = await fetch(url, { headers: { Accept: 'application/xml' }, cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.text();
}

/** Bugünün kurları (günlük cron) */
export async function fetchTodayRates(): Promise<DayRates | null> {
  const xml = await fetchXml(`${TCMB}/today.xml`);
  return xml ? parseTcmbXml(xml) : null;
}

/** Arşivdeki bir günün kurları; o gün yayın yoksa (hafta sonu, tatil) null */
export async function fetchArchiveRates(day: string): Promise<DayRates | null> {
  const [y, mo, d] = day.split('-');
  const xml = await fetchXml(`${TCMB}/${y}${mo}/${d}${mo}${y}.xml`);
  return xml ? parseTcmbXml(xml) : null;
}

/** [from, to] aralığındaki günler (YYYY-MM-DD) */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = dayToDate(from).getTime(); t <= dayToDate(to).getTime(); t += 86_400_000) out.push(dateToDay(new Date(t)));
  return out;
}

/**
 * Eksik günleri TCMB arşivinden doldurur (hafta sonları atlanır). En fazla `limit` gün indirir; büyük aralıklar
 * (ilk kurulum) tools/backfill-rates.ts ile parça parça doldurulur. Dönen: indirilen gün sayısı ve hâlâ eksik iş günleri.
 */
export async function backfillRates(from: string, to: string, limit = 400) {
  const today = dateToDay(new Date());
  const end = to > today ? today : to;
  if (from > end) return { fetched: 0, missing: [] as string[] };
  const have = await prisma.exchangeRate.findMany({
    where: { currency: 'USD', date: { gte: dayToDate(from), lte: dayToDate(end) } }, select: { date: true },
  });
  const known = new Set(have.map(h => dateToDay(h.date)));
  const weekdays = daysBetween(from, end).filter(d => { const w = dayToDate(d).getUTCDay(); return w !== 0 && w !== 6; });
  const todo = weekdays.filter(d => !known.has(d)).slice(0, limit);
  let fetched = 0;
  const missing: string[] = [];
  // Aynı anda en fazla 4 istek
  for (let i = 0; i < todo.length; i += 4) {
    const batch = todo.slice(i, i + 4);
    const res = await Promise.all(batch.map(d => fetchArchiveRates(d)));
    for (let j = 0; j < batch.length; j++) {
      const r = res[j];
      if (r) { await saveRates({ ...r, date: batch[j] }); fetched++; } else missing.push(batch[j]);
    }
  }
  return { fetched, missing };
}

/** Bir günün kuru: o gün ya da öncesindeki en yakın kayıt (TRY için 1); yoksa null */
export async function rateOn(currency: string, day: string): Promise<number | null> {
  if (currency === 'TRY') return 1;
  const r = await prisma.exchangeRate.findFirst({
    where: { currency, date: { lte: dayToDate(day) } }, orderBy: { date: 'desc' }, select: { rate: true },
  });
  return r?.rate ?? null;
}
