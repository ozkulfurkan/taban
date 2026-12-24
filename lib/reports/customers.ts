// Müşteri satış ve kârlılığı: satış raporuyla aynı kalemler (linesSql), Aylık kâr ile aynı maliyet kuralı (loadUnitCosts).
import { prisma } from '@/lib/prisma';
import { round2 } from '@/lib/money';
import { toDateInputValue } from '@/lib/time';
import { previousRange } from './period';
import { loadUnitCosts } from './profit';
import { linesSql, type ReportParams } from './sales-purchases';
import { buildCustomerRows, changePct, type CustomerProduct, type CustomerReport } from './customer-rows';

const params = (from: string, to: string, partyIds: string[] = []): ReportParams => ({
  side: 'sales', groupBy: 'customer', from, to, partyIds, partyCategoryIds: [], productIds: [], productCategoryIds: [], materialIds: [],
  units: [], currencies: [], payment: null, rateMode: 'doc', target: 'TRY',
});
type Line = { party_id: string; party_name: string; item_key: string; item_id: string | null; name: string; raw_unit: string; variants: unknown; qty: number; net: number; fallback: boolean };
const lineRows = (companyId: string, from: string, to: string, partyIds: string[] = []) => {
  const p = params(from, to, partyIds);
  return prisma.$queryRaw<Line[]>`${linesSql(companyId, p, p, null)}
    SELECT party_id, party_name, item_key, item_id, MAX(item_name) AS name, raw_unit, variants, SUM(sign * qty_abs) AS qty,
      COALESCE(SUM(net_t), 0) AS net, BOOL_OR(fallback AND currency <> 'TRY') AS fallback
    FROM lines GROUP BY party_id, party_name, item_key, item_id, raw_unit, variants`;
};
const partyTotals = async (companyId: string, from: string, to: string) => {
  const p = params(from, to);
  const rows = await prisma.$queryRaw<Array<{ party_id: string; party_name: string; net: number; docs: bigint; fallback: boolean }>>`${linesSql(companyId, p, p, null)}
    SELECT party_id, party_name, COALESCE(SUM(net_t), 0) AS net, COUNT(DISTINCT doc_id) FILTER (WHERE NOT is_return) AS docs, BOOL_OR(fallback AND currency <> 'TRY') AS fallback
    FROM lines GROUP BY party_id, party_name`;
  return new Map(rows.map(r => [r.party_id, { name: r.party_name, net: Number(r.net), docs: Number(r.docs), fallback: !!r.fallback }]));
};

export async function customerReport(companyId: string, from: string, to: string): Promise<CustomerReport> {
  const prev = previousRange(from, to);
  const [lines, now, before] = await Promise.all([lineRows(companyId, from, to), partyTotals(companyId, from, to), partyTotals(companyId, prev.from, prev.to)]);
  const ids = Array.from(new Set([...Array.from(now.keys()), ...Array.from(before.keys())]));
  const [{ costOf }, last] = await Promise.all([
    loadUnitCosts(companyId, lines.map(l => l.item_id)),
    prisma.invoice.groupBy({ by: ['customerId'], where: { companyId, customerId: { in: ids }, isReturn: false, status: { notIn: ['CANCELLED', 'DRAFT'] } }, _max: { date: true } }),
  ]);
  const rows = buildCustomerRows(
    lines.map(l => { const c = costOf(l.item_id, l.raw_unit, l.variants); return { partyId: l.party_id, partyName: l.party_name, net: Number(l.net), cost: c ? c.cost * Number(l.qty) : null }; }),
    now, before, new Map(last.filter(x => x._max.date).map(x => [x.customerId, toDateInputValue(x._max.date)])),
  );
  const sum = (f: (r: (typeof rows)[number]) => number) => round2(rows.reduce((s, r) => s + f(r), 0));
  const net = sum(r => r.net), prevNet = sum(r => r.prevNet);
  return {
    from, to, prevFrom: prev.from, prevTo: prev.to, rows,
    total: { net, prevNet, change: changePct(net, prevNet), profit: sum(r => r.profit ?? 0), unknown: sum(r => r.unknown), buyers: rows.filter(r => r.docs > 0).length, prevBuyers: rows.filter(r => r.prevDocs > 0).length },
    rateFallback: [...Array.from(now.values()), ...Array.from(before.values())].some(x => x.fallback),
  };
}

/** Bir müşterinin dönemde aldığı ürünler */
export async function customerProducts(companyId: string, customerId: string, from: string, to: string): Promise<CustomerProduct[]> {
  const lines = await lineRows(companyId, from, to, [customerId]);
  const { costOf } = await loadUnitCosts(companyId, lines.map(l => l.item_id));
  const map = new Map<string, CustomerProduct>();
  for (const l of lines) {
    const c = costOf(l.item_id, l.raw_unit, l.variants), qty = Number(l.qty);
    // Maliyeti bilinen ve bilinmeyen satırlar ayrı kalır (Aylık kâr ile aynı)
    const key = `${l.item_key}|${l.raw_unit}|${c ? 1 : 0}`;
    const r = map.get(key) ?? { key, productId: l.item_id, name: l.name, unit: l.raw_unit, qty: 0, sales: 0, cost: c ? 0 : null, profit: null };
    r.qty += qty; r.sales += Number(l.net);
    if (c) r.cost = (r.cost ?? 0) + c.cost * qty;
    map.set(key, r);
  }
  return Array.from(map.values()).map(r => {
    const sales = round2(r.sales), cost = r.cost === null ? null : round2(r.cost);
    return { ...r, qty: Math.round(r.qty * 1000) / 1000, sales, cost, profit: cost === null ? null : round2(sales - cost) };
  }).sort((a, b) => b.sales - a.sales);
}
