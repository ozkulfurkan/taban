// "Satış ve Alış" raporu (G-16). Tüm toplamlar veritabanında hesaplanır: satış faturası kalemleri ya da alış
// kalemleri tek bir "lines" ifadesinde toplanır; iptal ve taslak belgeler hariç, iadeler eksi işaretle düşülür.
// Kur: belge tarihindeki TCMB döviz satış kuru (ExchangeRate; o gün yoksa önceki iş günü, hiç yoksa firmanın kayıtlı
// kuru) ya da istenirse bugünün kuru. Birimler asla toplanmaz; ton ve gram kg'a çevrilir.
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { parseDateEndOfDay, parseDateInput } from '@/lib/time';
import { round2 } from '@/lib/money';
import { previousRange, defaultBucket } from './period';
import { SQL_UNIT_CASE, SQL_UNIT_FACTOR } from './units';
import { salesPaymentStates, purchasePaymentStates, type PaymentState } from './payment-status';

export type Side = 'sales' | 'purchases';
export type GroupBy = 'product' | 'customerCategory' | 'customer' | 'supplierCategory' | 'supplier';
export type TargetCurrency = 'TRY' | 'USD' | 'EUR';

export type ReportParams = {
  side: Side;
  groupBy: GroupBy;
  from: string; to: string;
  partyIds: string[]; partyCategoryIds: string[];
  productIds: string[]; productCategoryIds: string[]; materialIds: string[];
  units: string[]; currencies: string[];
  payment: PaymentState | null;
  rateMode: 'doc' | 'today';
  target: TargetCurrency;
  bucket?: 'day' | 'week' | 'month';
};

export const NONE = '__none__';

const n = (v: unknown) => (v == null ? 0 : Number(v));
const pct = (cur: number, prev: number) => (Math.abs(prev) < 1e-9 ? null : round2(((cur - prev) / Math.abs(prev)) * 100));

/** Satış ya da alış kalemleri: her kalem bir satır; tutar/miktar işaretli, kur ve hedef döviz karşılığı hesaplı */
export function linesSql(companyId: string, p: ReportParams, range: { from: string; to: string }, docIds: string[] | null) {
  const start = parseDateInput(range.from)!;
  const end = parseDateEndOfDay(range.to)!;
  const f: Prisma.Sql[] = [];
  const any = (col: string, ids: string[]) => {
    const real = ids.filter(x => x !== NONE);
    const parts: Prisma.Sql[] = [];
    if (real.length) parts.push(Prisma.sql`${Prisma.raw(col)} = ANY(${real})`);
    if (ids.includes(NONE)) parts.push(Prisma.sql`${Prisma.raw(col)} IS NULL`);
    if (parts.length) f.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
  };

  let base: Prisma.Sql;
  if (p.side === 'sales') {
    any('inv."customerId"', p.partyIds);
    any('c."categoryId"', p.partyCategoryIds);
    any('ii."productId"', p.productIds);
    any('p."categoryId"', p.productCategoryIds);
    if (p.currencies.length) f.push(Prisma.sql`inv.currency = ANY(${p.currencies})`);
    if (docIds) f.push(Prisma.sql`inv.id = ANY(${docIds})`);
    const where = f.length ? Prisma.sql`AND ${Prisma.join(f, ' AND ')}` : Prisma.empty;
    base = Prisma.sql`
      SELECT inv.id AS doc_id, inv."invoiceNo" AS doc_no, inv.date AS doc_date, inv."isReturn" AS is_return, inv.currency,
        inv."customerId" AS party_id, c.name AS party_name, c."categoryId" AS party_cat_id, cc.name AS party_cat_name,
        COALESCE(ii."productId", 'free:' || ii.description) AS item_key, ii."productId" AS item_id,
        p.code AS item_code, COALESCE(p.name, ii.description) AS item_name, p."categoryId" AS item_cat_id,
        (CASE WHEN ii."productId" IS NULL THEN 'Serbest kalem' ELSE pc.name END) AS item_cat_name,
        lower(trim(COALESCE(ii.unit, p.unit, ''))) AS raw_unit,
        ABS(ii.quantity) AS qty_abs, ABS(ii.total) AS net_abs, COALESCE(inv."vatRate", 0) AS vat_rate, ii."partVariantsData" AS variants
      FROM "InvoiceItem" ii
      JOIN "Invoice" inv ON inv.id = ii."invoiceId"
      JOIN "Customer" c ON c.id = inv."customerId"
      LEFT JOIN "CustomerCategory" cc ON cc.id = c."categoryId"
      LEFT JOIN "Product" p ON p.id = ii."productId"
      LEFT JOIN "ProductCategory" pc ON pc.id = p."categoryId"
      WHERE inv."companyId" = ${companyId} AND inv.status NOT IN ('CANCELLED','DRAFT')
        AND inv.date >= ${start} AND inv.date <= ${end} ${where}`;
  } else {
    any('pu."supplierId"', p.partyIds);
    any('s."categoryId"', p.partyCategoryIds);
    if (p.productIds.length || p.materialIds.length) {
      const parts: Prisma.Sql[] = [];
      if (p.productIds.length) parts.push(Prisma.sql`pm."productId" = ANY(${p.productIds})`);
      if (p.materialIds.length) parts.push(Prisma.sql`pm."materialId" = ANY(${p.materialIds})`);
      f.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
    }
    any('p."categoryId"', p.productCategoryIds);
    if (p.currencies.length) f.push(Prisma.sql`pu.currency = ANY(${p.currencies})`);
    if (docIds) f.push(Prisma.sql`pu.id = ANY(${docIds})`);
    const where = f.length ? Prisma.sql`AND ${Prisma.join(f, ' AND ')}` : Prisma.empty;
    // Ürün/hammadde filtresi yoksa kalemsiz (yalnız toplam girilmiş) alışlar da gelir
    const headerOnly = p.productIds.length || p.materialIds.length || p.productCategoryIds.length ? Prisma.empty : Prisma.sql`
      UNION ALL
      SELECT pu.id, COALESCE(pu."invoiceNo", ''), pu.date, pu."isReturn", pu.currency,
        pu."supplierId", s.name, s."categoryId", sc.name,
        'nolines' AS item_key, NULL, NULL, 'Kalemsiz alış', NULL, NULL,
        '' AS raw_unit, 0, ABS(pu.total) / (1 + pu."vatRate" / 100.0), pu."vatRate"
      FROM "Purchase" pu
      JOIN "Supplier" s ON s.id = pu."supplierId"
      LEFT JOIN "SupplierCategory" sc ON sc.id = s."categoryId"
      WHERE pu."companyId" = ${companyId} AND pu.status NOT IN ('CANCELLED','DRAFT')
        AND pu.date >= ${start} AND pu.date <= ${end}
        AND NOT EXISTS (SELECT 1 FROM "PurchaseMaterial" x WHERE x."purchaseId" = pu.id) ${where}`;
    base = Prisma.sql`
      SELECT pu.id AS doc_id, COALESCE(pu."invoiceNo", '') AS doc_no, pu.date AS doc_date, pu."isReturn" AS is_return, pu.currency,
        pu."supplierId" AS party_id, s.name AS party_name, s."categoryId" AS party_cat_id, sc.name AS party_cat_name,
        COALESCE('m:' || pm."materialId", 'p:' || pm."productId", 'line:' || pm.id) AS item_key, COALESCE(pm."materialId", pm."productId") AS item_id,
        p.code AS item_code, COALESCE(m.name, p.name, 'Kalem') AS item_name, p."categoryId" AS item_cat_id, COALESCE(m.category, pc.name) AS item_cat_name,
        lower(trim(COALESCE(pm.unit, CASE WHEN pm."materialId" IS NOT NULL THEN COALESCE(m.unit, 'kg') ELSE p.unit END, ''))) AS raw_unit,
        ABS(pm."kgAmount") AS qty_abs, ABS(pm."kgAmount" * COALESCE(pm."pricePerKg", 0)) AS net_abs, pu."vatRate" AS vat_rate
      FROM "PurchaseMaterial" pm
      JOIN "Purchase" pu ON pu.id = pm."purchaseId"
      JOIN "Supplier" s ON s.id = pu."supplierId"
      LEFT JOIN "SupplierCategory" sc ON sc.id = s."categoryId"
      LEFT JOIN "Material" m ON m.id = pm."materialId"
      LEFT JOIN "Product" p ON p.id = pm."productId"
      LEFT JOIN "ProductCategory" pc ON pc.id = p."categoryId"
      WHERE pu."companyId" = ${companyId} AND pu.status NOT IN ('CANCELLED','DRAFT')
        AND pu.date >= ${start} AND pu.date <= ${end} ${where}
      ${headerOnly}`;
  }

  // Kur: belge günü (İstanbul) ya da öncesindeki en yakın TCMB kuru; yoksa firmanın kayıtlı kuru (fallback işaretlenir)
  const rateAt = (cur: Prisma.Sql) => p.rateMode === 'today'
    ? Prisma.sql`(SELECT er.rate FROM "ExchangeRate" er WHERE er.currency = ${cur} ORDER BY er.date DESC LIMIT 1)`
    : Prisma.sql`(SELECT er.rate FROM "ExchangeRate" er WHERE er.currency = ${cur} AND er.date <= (b.doc_date + interval '3 hours')::date ORDER BY er.date DESC LIMIT 1)`;
  const companyRate = (cur: Prisma.Sql) => Prisma.sql`(CASE ${cur} WHEN 'USD' THEN co."usdToTry" WHEN 'EUR' THEN co."eurToTry" END)`;
  const unitFilter = p.units.length
    ? Prisma.sql`WHERE COALESCE(unit, ${'__none__'}) = ANY(${p.units})`
    : Prisma.empty;

  return Prisma.sql`
    WITH b AS (${base}),
    r AS (
      SELECT b.*,
        ${Prisma.raw(SQL_UNIT_CASE)} AS unit,
        (CASE WHEN b.is_return THEN -1 ELSE 1 END) AS sign,
        (CASE WHEN b.currency = 'TRY' THEN 1 ELSE ${rateAt(Prisma.sql`b.currency`)} END) AS rate_db,
        (CASE WHEN ${p.target} = 'TRY' THEN 1 ELSE ${rateAt(Prisma.sql`${p.target}`)} END) AS target_db,
        ${Prisma.raw(SQL_UNIT_FACTOR)} AS factor
      FROM b
    ),
    l AS (
      SELECT r.*,
        r.sign * r.qty_abs * r.factor AS qty,
        r.sign * r.net_abs AS net,
        r.sign * r.net_abs * (1 + r.vat_rate / 100.0) AS gross,
        COALESCE(r.rate_db, ${companyRate(Prisma.sql`r.currency`)}) AS rate_try,
        COALESCE(r.target_db, ${companyRate(Prisma.sql`${p.target}`)}) AS target_try,
        (r.rate_db IS NULL OR r.target_db IS NULL) AS fallback
      FROM r CROSS JOIN (SELECT "usdToTry", "eurToTry" FROM "Company" WHERE id = ${companyId}) co
    ),
    lines AS (
      SELECT l.*, l.net * l.rate_try / NULLIF(l.target_try, 0) AS net_t, l.gross * l.rate_try / NULLIF(l.target_try, 0) AS gross_t
      FROM l ${unitFilter}
    )`;
}

/** Ödeme durumu filtresi: dönemdeki belgelerden bu duruma uyanların kimlikleri (iadeler filtre açıkken hariç) */
async function docIdsForPayment(companyId: string, p: ReportParams): Promise<string[] | null> {
  if (!p.payment) return null;
  const start = parseDateInput(p.from)!, end = parseDateEndOfDay(p.to)!;
  if (p.side === 'sales') {
    const docs = await prisma.invoice.findMany({
      where: { companyId, date: { gte: start, lte: end }, isReturn: false, status: { notIn: ['CANCELLED', 'DRAFT'] }, ...(p.partyIds.length ? { customerId: { in: p.partyIds } } : {}) },
      select: { id: true, customerId: true },
    });
    const states = await salesPaymentStates(companyId, Array.from(new Set(docs.map(d => d.customerId))));
    return docs.filter(d => states.get(d.id) === p.payment).map(d => d.id);
  }
  const docs = await prisma.purchase.findMany({
    where: { companyId, date: { gte: start, lte: end }, isReturn: false, status: { notIn: ['CANCELLED', 'DRAFT'] }, ...(p.partyIds.length ? { supplierId: { in: p.partyIds } } : {}) },
    select: { id: true, supplierId: true },
  });
  const states = await purchasePaymentStates(companyId, Array.from(new Set(docs.map(d => d.supplierId))));
  return docs.filter(d => states.get(d.id) === p.payment).map(d => d.id);
}

type SummaryRow = { currency: string | null; unit: string | null; g_cur: number; g_unit: number; net: number; gross: number; returns_net: number; net_t: number; gross_t: number; qty: number; docs: number; returns: number; parties: number };

async function summaryFor(companyId: string, p: ReportParams, range: { from: string; to: string }, docIds: string[] | null) {
  const rows = await prisma.$queryRaw<SummaryRow[]>`${linesSql(companyId, p, range, docIds)}
    SELECT currency, unit, GROUPING(currency)::int AS g_cur, GROUPING(unit)::int AS g_unit,
      SUM(net) AS net, SUM(gross) AS gross, SUM(net) FILTER (WHERE is_return) AS returns_net,
      SUM(net_t) AS net_t, SUM(gross_t) AS gross_t, SUM(qty) AS qty,
      COUNT(DISTINCT doc_id) FILTER (WHERE NOT is_return) AS docs, COUNT(DISTINCT doc_id) FILTER (WHERE is_return) AS returns,
      COUNT(DISTINCT party_id) AS parties
    FROM lines GROUP BY GROUPING SETS ((currency), (unit), ())`;
  const total = rows.find(r => n(r.g_cur) === 1 && n(r.g_unit) === 1);
  return {
    byCurrency: rows.filter(r => n(r.g_cur) === 0 && n(r.g_unit) === 1)
      .map(r => ({ currency: r.currency!, net: round2(n(r.net)), gross: round2(n(r.gross)), returnsNet: round2(n(r.returns_net)), netTarget: round2(n(r.net_t)) }))
      .sort((a, b) => b.netTarget - a.netTarget),
    total: { currency: p.target, net: round2(n(total?.net_t)), gross: round2(n(total?.gross_t)) },
    qtyByUnit: rows.filter(r => n(r.g_unit) === 0 && n(r.g_cur) === 1 && r.unit)
      .map(r => ({ unit: r.unit!, qty: Math.round(n(r.qty) * 1000) / 1000 }))
      .sort((a, b) => Math.abs(b.qty) - Math.abs(a.qty)),
    docCount: n(total?.docs), returnCount: n(total?.returns), partyCount: n(total?.parties),
  };
}

/** Özet, önceki dönem karşılaştırması, trend, ilk 10 ve döviz dağılımı */
export async function salesPurchasesReport(companyId: string, p: ReportParams) {
  const docIds = await docIdsForPayment(companyId, p);
  const prevRange = previousRange(p.from, p.to);
  const prevDocIds = p.payment ? await docIdsForPayment(companyId, { ...p, ...prevRange }) : null;
  const bucket = p.bucket ?? defaultBucket(p.from, p.to);
  const L = linesSql(companyId, p, p, docIds);

  const [summary, previous, trendRows, fallbackRows] = await Promise.all([
    summaryFor(companyId, p, p, docIds),
    summaryFor(companyId, p, prevRange, prevDocIds),
    prisma.$queryRaw<Array<{ bucket: Date; currency: string; net: number; net_t: number }>>`${L}
      SELECT date_trunc(${bucket}, doc_date + interval '3 hours') AS bucket, currency, SUM(net) AS net, SUM(net_t) AS net_t
      FROM lines GROUP BY 1, 2 ORDER BY 1`,
    prisma.$queryRaw<Array<{ day: Date }>>`${L}
      SELECT DISTINCT (doc_date + interval '3 hours')::date AS day FROM lines WHERE fallback AND currency <> 'TRY' ORDER BY 1 LIMIT 31`,
  ]);

  const trendMap = new Map<string, { bucket: string; net: number; byCurrency: Record<string, number> }>();
  for (const r of trendRows) {
    const k = new Date(r.bucket).toISOString().slice(0, 10);
    const t = trendMap.get(k) ?? { bucket: k, net: 0, byCurrency: {} };
    t.net = round2(t.net + n(r.net_t));
    t.byCurrency[r.currency] = round2((t.byCurrency[r.currency] ?? 0) + n(r.net));
    trendMap.set(k, t);
  }

  const totalTarget = summary.total.net;
  const prevQty = new Map(previous.qtyByUnit.map(q => [q.unit, q.qty]));
  return {
    side: p.side,
    period: { from: p.from, to: p.to }, previous: prevRange, bucket,
    rates: {
      mode: p.rateMode, target: p.target,
      note: p.rateMode === 'today' ? 'Bugünün TCMB döviz satış kuru' : 'Belge tarihindeki TCMB döviz satış kuru',
      missingDays: fallbackRows.map(r => new Date(r.day).toISOString().slice(0, 10)),
    },
    summary: {
      ...summary,
      change: {
        totalNet: pct(summary.total.net, previous.total.net),
        docCount: pct(summary.docCount, previous.docCount),
        qtyByUnit: summary.qtyByUnit.map(q => ({ unit: q.unit, pct: pct(q.qty, prevQty.get(q.unit) ?? 0) })),
      },
      previous: { total: previous.total, qtyByUnit: previous.qtyByUnit, docCount: previous.docCount },
    },
    trend: Array.from(trendMap.values()),
    currencyMix: summary.byCurrency.map(c => ({ currency: c.currency, net: c.net, netTarget: c.netTarget, pct: Math.abs(totalTarget) > 1e-9 ? round2((c.netTarget / totalTarget) * 100) : 0 })),
  };
}

// ---- Gruplanmış tablo ----

export type ReportRow = {
  key: string; code: string | null; name: string; category: string | null;
  unit: string | null; qty: number | null; qtyByUnit: Array<{ unit: string; qty: number }>;
  byCurrency: Array<{ currency: string; net: number; avgUnitPrice: number | null }>;
  revenueTarget: number; share: number; docCount: number; orderCount: number;
};

type GroupRow = {
  key: string; g_unit: number; g_cur: number; unit: string | null; currency: string | null;
  code: string | null; name: string | null; category: string | null;
  net: number; net_t: number; qty: number; docs: number; orders: number;
};

function groupExpr(groupBy: GroupBy) {
  switch (groupBy) {
    case 'customer': case 'supplier':
      return { key: 'party_id', name: 'MAX(party_name)', code: 'NULL', category: 'MAX(party_cat_name)' };
    case 'customerCategory': case 'supplierCategory':
      return { key: `COALESCE(party_cat_id, '${NONE}')`, name: `COALESCE(MAX(party_cat_name), 'Kategorisiz')`, code: 'NULL', category: 'NULL' };
    case 'product': default:
      return { key: 'item_key', name: 'MAX(item_name)', code: 'MAX(item_code)', category: `MAX(item_cat_name)` };
  }
}

export const SORTS = ['code', 'name', 'category', 'unit', 'qty', 'revenueTarget', 'share', 'docCount'] as const;
export type Sort = (typeof SORTS)[number];

/** Seçilen gruplamaya göre satırlar (birim ve döviz başına ayrı), ara toplamlar; sunucuda sıralama ve sayfalama */
export async function salesPurchasesRows(companyId: string, p: ReportParams, opts: { sort: Sort; dir: 'asc' | 'desc'; page: number; pageSize: number }) {
  const docIds = await docIdsForPayment(companyId, p);
  const g = groupExpr(p.groupBy);
  // Sipariş sayısı (yalnız satış): faturaya bağlı siparişler (doğrudan çevrilmiş ya da sevkiyatı faturalanmış)
  const orderJoin = p.side === 'sales'
    ? Prisma.sql`LEFT JOIN (
        SELECT so."invoiceId" AS inv_id, so.id AS order_id FROM "SoleOrder" so WHERE so."companyId" = ${companyId} AND so."invoiceId" IS NOT NULL
        UNION SELECT os."invoiceId", os."orderId" FROM "OrderShipment" os JOIN "SoleOrder" so2 ON so2.id = os."orderId"
          WHERE so2."companyId" = ${companyId} AND os."invoiceId" IS NOT NULL
      ) od ON od.inv_id = lines.doc_id`
    : Prisma.sql`LEFT JOIN (SELECT NULL::text AS order_id) od ON false`;
  const rows = await prisma.$queryRaw<GroupRow[]>`${linesSql(companyId, p, p, docIds)}
    SELECT ${Prisma.raw(g.key)} AS key, unit, currency,
      GROUPING(unit)::int AS g_unit, GROUPING(currency)::int AS g_cur,
      ${Prisma.raw(g.code)} AS code, ${Prisma.raw(g.name)} AS name, ${Prisma.raw(g.category)} AS category,
      SUM(net) AS net, SUM(net_t) AS net_t, SUM(qty) AS qty,
      COUNT(DISTINCT doc_id) AS docs, COUNT(DISTINCT od.order_id) AS orders
    FROM lines ${orderJoin}
    GROUP BY GROUPING SETS ((${Prisma.raw(g.key)}), (${Prisma.raw(g.key)}, unit), (${Prisma.raw(g.key)}, currency))`;

  const byKey = new Map<string, ReportRow>();
  const units = new Map<string, Map<string, number>>();
  const curs = new Map<string, Array<{ currency: string; net: number; qty: number }>>();
  for (const r of rows) {
    if (n(r.g_unit) === 1 && n(r.g_cur) === 1) {
      byKey.set(r.key, {
        key: r.key, code: r.code || null, name: r.name ?? '—', category: r.category ?? null,
        unit: null, qty: null, qtyByUnit: [], byCurrency: [],
        revenueTarget: round2(n(r.net_t)), share: 0, docCount: n(r.docs), orderCount: n(r.orders),
      });
    } else if (n(r.g_unit) === 0 && r.unit) {
      const m = units.get(r.key) ?? new Map(); m.set(r.unit, n(r.qty)); units.set(r.key, m);
    } else if (n(r.g_cur) === 0 && r.currency) {
      const a = curs.get(r.key) ?? []; a.push({ currency: r.currency, net: n(r.net), qty: n(r.qty) }); curs.set(r.key, a);
    }
  }
  const total = Array.from(byKey.values()).reduce((s, r) => s + r.revenueTarget, 0);
  for (const row of Array.from(byKey.values())) {
    const u = Array.from((units.get(row.key) ?? new Map<string, number>()).entries()).map(([unit, qty]) => ({ unit, qty: Math.round(qty * 1000) / 1000 }));
    row.qtyByUnit = u;
    if (u.length === 1) { row.unit = u[0].unit; row.qty = u[0].qty; }
    // Ortalama birim fiyat: tek birimli satırda döviz başına net / miktar
    row.byCurrency = (curs.get(row.key) ?? []).map(c => ({
      currency: c.currency, net: round2(c.net),
      avgUnitPrice: u.length === 1 && Math.abs(c.qty) > 1e-9 ? Math.round((c.net / c.qty) * 10000) / 10000 : null,
    }));
    row.share = Math.abs(total) > 1e-9 ? round2((row.revenueTarget / total) * 100) : 0;
  }

  const all = Array.from(byKey.values());
  const val = (r: ReportRow): string | number => {
    switch (opts.sort) {
      case 'code': return r.code ?? '';
      case 'name': return r.name.toLocaleLowerCase('tr');
      case 'category': return (r.category ?? '').toLocaleLowerCase('tr');
      case 'unit': return r.unit ?? '';
      case 'qty': return r.qty ?? -Infinity;
      case 'docCount': return r.docCount;
      case 'share': case 'revenueTarget': default: return r.revenueTarget;
    }
  };
  all.sort((a, b) => {
    const x = val(a), y = val(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'tr');
    return opts.dir === 'asc' ? c : -c;
  });

  // Ara toplamlar: birim ve döviz başına (tüm satırlar üzerinden)
  const subUnits = new Map<string, number>(); const subUnitRev = new Map<string, number>();
  for (const r of all) {
    if (r.qtyByUnit.length === 1) subUnitRev.set(r.qtyByUnit[0].unit, (subUnitRev.get(r.qtyByUnit[0].unit) ?? 0) + r.revenueTarget);
    for (const q of r.qtyByUnit) subUnits.set(q.unit, (subUnits.get(q.unit) ?? 0) + q.qty);
  }
  const subCur = new Map<string, number>();
  for (const r of all) for (const c of r.byCurrency) subCur.set(c.currency, (subCur.get(c.currency) ?? 0) + c.net);

  const start = (opts.page - 1) * opts.pageSize;
  return {
    rows: all.slice(start, start + opts.pageSize),
    total: all.length, page: opts.page, pageSize: opts.pageSize,
    subtotals: {
      byUnit: Array.from(subUnits.entries()).map(([unit, qty]) => ({ unit, qty: Math.round(qty * 1000) / 1000, revenueTarget: round2(subUnitRev.get(unit) ?? 0) })),
      byCurrency: Array.from(subCur.entries()).map(([currency, net]) => ({ currency, net: round2(net) })),
      revenueTarget: round2(total),
    },
    target: p.target,
  };
}

/** Bir satırın (ürün, cari ya da kategori) belge satırları */
export async function salesPurchasesDocs(companyId: string, p: ReportParams, key: string) {
  const docIds = await docIdsForPayment(companyId, p);
  const g = groupExpr(p.groupBy);
  const rows = await prisma.$queryRaw<Array<{ doc_id: string; doc_no: string; doc_date: Date; is_return: boolean; party_name: string; item_name: string; unit: string | null; qty: number; currency: string; net: number; net_t: number; rate_try: number; fallback: boolean }>>`${linesSql(companyId, p, p, docIds)}
    SELECT doc_id, doc_no, doc_date, is_return, party_name, item_name, unit, qty, currency, net, net_t, rate_try, fallback
    FROM lines WHERE ${Prisma.raw(g.key)} = ${key} ORDER BY doc_date DESC, doc_no LIMIT 500`;
  return rows.map(r => ({
    docId: r.doc_id, docNo: r.doc_no, date: r.doc_date, isReturn: r.is_return, party: r.party_name, item: r.item_name,
    unit: r.unit, qty: Math.round(n(r.qty) * 1000) / 1000, unitPrice: Math.abs(n(r.qty)) > 1e-9 ? Math.round((n(r.net) / n(r.qty)) * 10000) / 10000 : null,
    currency: r.currency, net: round2(n(r.net)), netTarget: round2(n(r.net_t)), rate: n(r.rate_try), rateFallback: r.fallback,
    href: p.side === 'sales' ? `/invoices/${r.doc_id}` : `/purchases/${r.doc_id}`,
  }));
}

/** Bu ay satılan / alınan miktarlar (dashboard kartı) */
export async function monthlyQtyByUnit(companyId: string, from: string, to: string) {
  const base = { groupBy: 'product' as GroupBy, from, to, partyIds: [], partyCategoryIds: [], productIds: [], productCategoryIds: [], materialIds: [], units: [], currencies: [], payment: null, rateMode: 'doc' as const, target: 'TRY' as TargetCurrency };
  const [sold, bought] = await Promise.all([
    summaryFor(companyId, { ...base, side: 'sales' }, { from, to }, null),
    summaryFor(companyId, { ...base, side: 'purchases' }, { from, to }, null),
  ]);
  return { sold: sold.qtyByUnit, bought: bought.qtyByUnit };
}
