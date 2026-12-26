// Aylık kâr: KDV'siz satış − iade − ürün maliyeti − giderler (TL). Satış ve gider belge günü kuruyla, maliyet BUGÜNKÜ
// hammadde / alış fiyatı ve kurla. Maliyeti bilinmeyen satış kâra katılmaz, ayrı gösterilir (kâr olduğundan yüksek çıkmasın).
import { prisma } from '@/lib/prisma';
import { rateOn } from '@/lib/exchange-rates';
import { convertCurrency } from '@/lib/currency-convert';
import { round2 } from '@/lib/money';
import { partNeed, selectedMaterial } from '@/lib/material-needs';
import { calcProductCost, costInputOf, type Rates } from '@/lib/product-cost';
import { parseDateEndOfDay, parseDateInput, toDateInputValue } from '@/lib/time';
import { istanbulToday } from './period';
import { linesSql, type ReportParams } from './sales-purchases';

export type CostSource = 'recipe' | 'purchase' | 'service';
export type ProfitProduct = {
  key: string; productId: string | null; code: string | null; name: string; unit: string; qty: number; sales: number;
  /** null: maliyeti bilinmiyor */
  cost: number | null; source: CostSource | null; profit: number | null; margin: number | null;
};
export type ProfitReport = {
  from: string; to: string;
  sales: number; returns: number; net: number;
  knownSales: number; unknownSales: number; cost: number; gross: number;
  expenses: { total: number; categories: Array<{ category: string; amount: number }> };
  /** Maaş ve avans ödemeleri; Personel izni olmayan kullanıcıda null */
  personnel: number | null;
  products: ProfitProduct[];
  /** Belge gününün kuru bulunamadı, firmanın kayıtlı kuru kullanıldı */
  rateFallback: boolean;
};

type Price = { price: number; currency: string };
type CostProduct = { unit: string; trackStock: boolean; currency: string; parts: any[] };
const norm = (u: string | null | undefined) => (u ?? '').trim().toLocaleLowerCase('tr');

/**
 * Bir birimin bugünkü TL maliyeti. Sıra: eksiksiz reçete → son alış fiyatı (+ işçilik, koli, ek maliyet) → stok tutulmayan
 * hizmet. Fiyatı girilmemiş hammaddesi olan reçete, birimi farklı kalem ve kuru olmayan döviz "bilinmiyor" sayılır.
 */
export function unitCost(
  p: CostProduct | null | undefined, lineUnit: string, variants: unknown,
  ctx: { materials: Map<string, Price>; lastPurchase: (Price & { unit: string }) | null | undefined; rates: Rates },
): { cost: number; source: CostSource } | null {
  if (!p || (lineUnit && norm(lineUnit) !== norm(p.unit))) return null;
  const parts = p.parts.map(x => {
    const m = ctx.materials.get(selectedMaterial(x, variants) ?? '');
    return { ...x, material: m ? { pricePerKg: m.price, currency: m.currency } : null };
  });
  const calc = calcProductCost(costInputOf({ ...p, parts }), ctx.rates);
  const own = calc.missingRates.length ? null : convertCurrency(calc.total, p.currency, 'TRY', ctx.rates);
  const used = parts.filter(x => partNeed(x, 1) > 0);
  if (used.length && used.every(x => (x.material?.pricePerKg ?? 0) > 0)) return own === null ? null : { cost: own, source: 'recipe' };
  const b = ctx.lastPurchase;
  if (b && norm(b.unit) === norm(p.unit)) {
    const rate = b.currency === 'TRY' ? 1 : b.currency === 'USD' ? ctx.rates.usdToTry : b.currency === 'EUR' ? ctx.rates.eurToTry : 0;
    if (b.currency !== 'TRY' && !(rate > 1)) return null;
    // Eksik reçetenin hammadde kısmı alış fiyatına eklenmez
    const extra = calcProductCost(costInputOf({ ...p, parts: [] }), ctx.rates);
    if (extra.missingRates.length) return null;
    return { cost: b.price * rate + convertCurrency(extra.total, p.currency, 'TRY', ctx.rates), source: 'purchase' };
  }
  if (!p.trackStock && !used.length && own !== null) return { cost: own, source: 'service' };
  return null;
}

/** Ürünlerin bugünkü birim maliyeti (reçete, hammadde fiyatı, son alış ve kur bir kez okunur); satır başına çağrılır */
export async function loadUnitCosts(companyId: string, productIds: Array<string | null>) {
  const ids = Array.from(new Set(productIds.filter((x): x is string => !!x)));
  const today = istanbulToday();
  const [company, products, materials, purchases, usd, eur] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { usdToTry: true, eurToTry: true } }),
    prisma.product.findMany({
      where: { companyId, id: { in: ids } },
      select: {
        id: true, unit: true, trackStock: true, currency: true, laborCostPerPair: true, laborCurrency: true, ciftPerKoli: true, koliFiyati: true, koliCurrency: true,
        parts: { select: { id: true, name: true, materialId: true, gramsPerPiece: true, wasteRate: true, quantity: true } },
        extraCosts: { select: { name: true, amount: true, currency: true } },
      },
    }),
    prisma.material.findMany({ where: { companyId }, select: { id: true, pricePerKg: true, currency: true } }),
    prisma.$queryRaw<Array<{ id: string; price: number; currency: string; unit: string }>>`
      SELECT DISTINCT ON (pm."productId") pm."productId" AS id, pm."pricePerKg" AS price, pu.currency, COALESCE(pm.unit, p.unit) AS unit
      FROM "PurchaseMaterial" pm JOIN "Purchase" pu ON pu.id = pm."purchaseId" JOIN "Product" p ON p.id = pm."productId"
      WHERE pu."companyId" = ${companyId} AND pm."productId" = ANY(${ids}) AND pm."pricePerKg" > 0
        AND NOT pu."isReturn" AND pu.status NOT IN ('CANCELLED', 'DRAFT')
      ORDER BY pm."productId", pu.date DESC, pu."createdAt" DESC`,
    rateOn('USD', today), rateOn('EUR', today),
  ]);
  const saved: Record<string, number> = { USD: company?.usdToTry ?? 0, EUR: company?.eurToTry ?? 0 };
  const rates: Rates = { usdToTry: usd ?? saved.USD, eurToTry: eur ?? saved.EUR };
  const productOf = new Map(products.map(p => [p.id, p]));
  const purchaseOf = new Map(purchases.map(p => [p.id, { price: Number(p.price), currency: p.currency, unit: p.unit }]));
  const materialOf = new Map(materials.map(m => [m.id, { price: Number(m.pricePerKg), currency: m.currency }]));
  const costOf = (itemId: string | null, lineUnit: string, variants: unknown) => (itemId
    ? unitCost(productOf.get(itemId), lineUnit, variants, { materials: materialOf, lastPurchase: purchaseOf.get(itemId), rates }) : null);
  return { costOf, savedRates: saved };
}

export async function profitReport(companyId: string, from: string, to: string, opts: { personnel: boolean }): Promise<ProfitReport> {
  const params: ReportParams = {
    side: 'sales', groupBy: 'product', from, to, partyIds: [], partyCategoryIds: [], productIds: [], productCategoryIds: [], materialIds: [],
    units: [], currencies: [], payment: null, rateMode: 'doc', target: 'TRY',
  };
  const date = { gte: parseDateInput(from)!, lte: parseDateEndOfDay(to)! };
  const [lines, expenses, ledger] = await Promise.all([
    prisma.$queryRaw<Array<{ item_key: string; item_id: string | null; code: string | null; name: string; raw_unit: string; variants: unknown; qty: number; net: number; returned: number | null; fallback: boolean }>>`
      ${linesSql(companyId, params, params, null)}
      SELECT item_key, item_id, MAX(item_code) AS code, MAX(item_name) AS name, raw_unit, variants, SUM(sign * qty_abs) AS qty,
        COALESCE(SUM(net_t), 0) AS net, SUM(net_t) FILTER (WHERE is_return) AS returned, BOOL_OR(fallback AND currency <> 'TRY') AS fallback
      FROM lines GROUP BY item_key, item_id, raw_unit, variants`,
    prisma.payment.findMany({
      where: { companyId, type: 'PAID', expenseCategory: { not: null }, date },
      select: { date: true, amount: true, originalAmount: true, currency: true, expenseCategory: true, account: { select: { currency: true } } },
    }),
    opts.personnel ? prisma.personnelLedger.findMany({
      where: { companyId, date, type: { in: ['Maaş', 'Avans'] } }, select: { date: true, debit: true, employee: { select: { currency: true } } },
    }) : null,
  ]);

  const { costOf, savedRates: saved } = await loadUnitCosts(companyId, lines.map(l => l.item_id));

  // Aynı ürün farklı hammadde seçimleriyle satılmış olabilir: satırlar üründe toplanır. Bir satırı bilinmeyen ürün ikiye ayrılır.
  const rows = new Map<string, ProfitProduct>();
  let sales = 0, returns = 0, known = 0, cost = 0, rateFallback = false;
  for (const l of lines) {
    const net = Number(l.net), returned = Number(l.returned ?? 0), qty = Number(l.qty);
    sales += net - returned; returns += returned;
    rateFallback ||= !!l.fallback;
    const c = costOf(l.item_id, l.raw_unit, l.variants);
    if (c) { known += net; cost += c.cost * qty; }
    const key = `${l.item_key}|${l.raw_unit}|${c?.source ?? 'none'}`;
    const r = rows.get(key) ?? { key, productId: l.item_id, code: l.code, name: l.name, unit: l.raw_unit, qty: 0, sales: 0, cost: c ? 0 : null, source: c?.source ?? null, profit: null, margin: null };
    r.qty += qty; r.sales += net;
    if (c) r.cost = (r.cost ?? 0) + c.cost * qty;
    rows.set(key, r);
  }

  const cache = new Map<string, Promise<number>>();
  const toTry = async (amount: number, currency: string, d: Date) => {
    if (currency === 'TRY') return amount;
    const day = toDateInputValue(d), k = `${currency}|${day}`;
    if (!cache.has(k)) cache.set(k, rateOn(currency, day).then(r => { if (r === null) rateFallback = true; return r ?? saved[currency] ?? 1; }));
    return amount * (await cache.get(k)!);
  };
  const byCategory = new Map<string, number>();
  for (const e of expenses) {
    const v = await toTry(e.originalAmount ?? e.amount, e.account?.currency ?? e.currency, e.date);
    byCategory.set(e.expenseCategory!, (byCategory.get(e.expenseCategory!) ?? 0) + v);
  }
  let personnel: number | null = null;
  if (ledger) { personnel = 0; for (const x of ledger) personnel += await toTry(x.debit, x.employee.currency || 'TRY', x.date); }

  const out = { sales: round2(sales), returns: round2(-returns), knownSales: round2(known), cost: round2(cost) };
  const net = round2(out.sales - out.returns);
  const categories = Array.from(byCategory, ([category, amount]) => ({ category, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
  return {
    from, to, ...out, net, unknownSales: round2(net - out.knownSales), gross: round2(out.knownSales - out.cost),
    expenses: { total: round2(categories.reduce((s, c) => s + c.amount, 0)), categories },
    personnel: personnel === null ? null : round2(personnel),
    products: Array.from(rows.values()).map(r => {
      const s = round2(r.sales), c = r.cost === null ? null : round2(r.cost);
      return { ...r, qty: Math.round(r.qty * 1000) / 1000, sales: s, cost: c, profit: c === null ? null : round2(s - c), margin: c === null || !(s > 0) ? null : Math.round((1 - c / s) * 1000) / 10 };
    }).sort((a, b) => b.sales - a.sales),
    rateFallback,
  };
}
