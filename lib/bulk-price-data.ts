// Toplu fiyat değişikliği: önizleme, uygulama ve geri alma. Hesap sunucudadır (lib/bulk-price.ts).
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { MAX_ROWS, parseRule, priceRow, ruleText, type PriceRow, type PriceRule } from '@/lib/bulk-price';

export type Plan = { rule: PriceRule; currency: string | null; rows: PriceRow[] };
export type Fail = { error: string; status: 400 | 404 | 409 };

/** Seçilen ürünlerin (ve istenirse müşteriye özel fiyatlarının) yeni fiyatları */
export async function planPrices(companyId: string, body: any): Promise<Plan | Fail> {
  const rule = parseRule(body?.rule);
  if (typeof rule === 'string') return { error: rule, status: 400 };
  const ids = Array.isArray(body?.productIds) ? Array.from(new Set(body.productIds.filter((x: unknown): x is string => typeof x === 'string' && !!x))) as string[] : [];
  if (!ids.length) return { error: 'Ürün seçin', status: 400 };
  if (ids.length > MAX_ROWS) return { error: `Bir seferde en çok ${MAX_ROWS} ürün seçilebilir`, status: 400 };
  const products = await prisma.product.findMany({
    where: { companyId, id: { in: ids } }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, code: true, name: true, unitPrice: true, currency: true },
  });
  if (products.length !== ids.length) return { error: 'Seçilen ürünlerden bazıları bulunamadı. Sayfayı yenileyin.', status: 409 };
  let currency: string | null = null;
  if (rule.mode === 'amount') {
    const all = Array.from(new Set(products.filter(p => p.unitPrice > 0).map(p => p.currency)));
    if (all.length > 1) return { error: 'Tutar ile değişiklikte tek para birimindeki ürünleri seçin', status: 400 };
    currency = all[0] ?? null;
  }
  const special = body?.includeCustomer === true ? await prisma.customerProductPrice.findMany({
    where: { companyId, productId: { in: ids } }, include: { customer: { select: { name: true } } }, orderBy: { createdAt: 'asc' },
  }) : [];
  const byProduct = new Map<string, typeof special>();
  for (const s of special) byProduct.set(s.productId, [...(byProduct.get(s.productId) ?? []), s]);
  const rows = products.flatMap(p => {
    const base = { productId: p.id, code: p.code, name: p.name };
    return [
      priceRow({ ...base, kind: 'product', id: p.id, customerName: null, currency: p.currency, old: p.unitPrice }, rule, currency),
      ...(byProduct.get(p.id) ?? []).map(s => priceRow({ ...base, kind: 'customer', id: s.id, customerName: s.customer.name, currency: s.currency, old: s.unitPrice }, rule, currency)),
    ];
  });
  return { rule, currency, rows };
}

class Conflict extends Error {}
type Tx = Prisma.TransactionClient;

/** Fiyatları yalnız hâlâ beklenen değerdeyse yazar; yazılan kayıtların kimliklerini döner */
async function setPrices(tx: Tx, companyId: string, kind: PriceRow['kind'], rows: Array<{ id: string; currency: string; from: number; to: number }>) {
  if (!rows.length) return new Set<string>();
  const table = Prisma.raw(kind === 'product' ? '"Product"' : '"CustomerProductPrice"');
  const hit = await tx.$queryRaw<Array<{ id: string }>>`
    UPDATE ${table} t SET "unitPrice" = v.new, "updatedAt" = NOW()
    FROM unnest(${rows.map(r => r.id)}::text[], ${rows.map(r => r.currency)}::text[], ${rows.map(r => r.from)}::float8[], ${rows.map(r => r.to)}::float8[]) AS v(id, cur, old, new)
    WHERE t."id" = v.id AND t."companyId" = ${companyId} AND t."unitPrice" = v.old AND t."currency" = v.cur
    RETURNING t."id"`;
  return new Set(hit.map(h => h.id));
}

const CHANGED = 'Önizlemeden sonra bazı fiyatlar değişmiş. Hiçbir fiyat yazılmadı; önizlemeyi yenileyip yeniden deneyin.';

/** body.rows: önizlemede onaylanan satırlar [{ kind, id, old, new }]. Biri bile tutmazsa hiçbir şey yazılmaz. */
export async function applyPrices(user: { id?: string; name?: string | null; companyId: string }, body: any): Promise<{ id: string; count: number; summary: string } | Fail> {
  const plan = await planPrices(user.companyId, body);
  if ('error' in plan) return plan;
  const wanted: any[] = Array.isArray(body?.rows) ? body.rows : [];
  if (!wanted.length) return { error: 'Değişecek fiyat seçilmedi', status: 400 };
  const open = new Map(plan.rows.filter(r => !r.skip).map(r => [`${r.kind}:${r.id}`, r]));
  const rows: PriceRow[] = [];
  for (const w of wanted) {
    const key = `${w?.kind}:${w?.id}`, r = open.get(key);
    if (!r || r.old !== w.old || r.new !== w.new) return { error: CHANGED, status: 409 };
    open.delete(key); // aynı satır iki kez gelirse ikincisi bulunamaz
    rows.push(r);
  }
  const summary = ruleText(plan.rule, plan.currency);
  try {
    const id = await prisma.$transaction(async tx => {
      for (const kind of ['product', 'customer'] as const) {
        const part = rows.filter(r => r.kind === kind);
        const done = await setPrices(tx, user.companyId, kind, part.map(r => ({ id: r.id, currency: r.currency, from: r.old, to: r.new })));
        if (done.size !== part.length) throw new Conflict();
      }
      const change = await tx.priceChange.create({ data: { companyId: user.companyId, userId: user.id ?? null, userName: user.name ?? null, summary } });
      await tx.priceChangeItem.createMany({ data: rows.map(r => ({
        changeId: change.id, kind: r.kind, targetId: r.id, name: r.code ? `${r.code} · ${r.name}` : r.name, customerName: r.customerName,
        currency: r.currency, oldPrice: r.old, newPrice: r.new,
      })) });
      return change.id;
    }, { timeout: 60_000, maxWait: 10_000 });
    return { id, count: rows.length, summary };
  } catch (e) {
    if (e instanceof Conflict) return { error: CHANGED, status: 409 };
    throw e;
  }
}

/** Yalnız fiyatı hâlâ bu değişiklikteki gibi olan kayıtlar eski fiyatına döner; sonradan değişen ve silinenler olduğu gibi kalır. */
export async function revertPrices(user: { name?: string | null; companyId: string }, id: string): Promise<{ reverted: number; kept: string[]; summary: string } | Fail> {
  const change = await prisma.priceChange.findFirst({ where: { id, companyId: user.companyId }, include: { items: { orderBy: { id: 'asc' } } } });
  if (!change) return { error: 'Kayıt bulunamadı.', status: 404 };
  if (change.revertedAt) return { error: 'Bu değişiklik zaten geri alınmış.', status: 409 };
  try {
    return await prisma.$transaction(async tx => {
      // Aynı anda iki istekten yalnız biri geri alır
      const claim = await tx.priceChange.updateMany({ where: { id, revertedAt: null }, data: { revertedAt: new Date(), revertedByName: user.name ?? null } });
      if (!claim.count) throw new Conflict('Bu değişiklik zaten geri alınmış.');
      const done = new Set<string>();
      for (const kind of ['product', 'customer'] as const) {
        const part = change.items.filter(i => i.kind === kind);
        const ids = await setPrices(tx, user.companyId, kind, part.map(i => ({ id: i.targetId, currency: i.currency, from: i.newPrice, to: i.oldPrice })));
        for (const i of part) if (ids.has(i.targetId)) done.add(i.id);
      }
      if (!done.size) throw new Conflict('Bu değişiklikteki fiyatların hepsi sonradan değişmiş; geri alınacak fiyat yok.');
      await tx.priceChangeItem.updateMany({ where: { changeId: id, id: { in: Array.from(done) } }, data: { reverted: true } });
      const kept = change.items.filter(i => !done.has(i.id)).map(i => (i.customerName ? `${i.name} (${i.customerName})` : i.name));
      return { reverted: done.size, kept, summary: change.summary };
    }, { timeout: 60_000, maxWait: 10_000 });
  } catch (e) {
    if (e instanceof Conflict) return { error: e.message, status: 409 };
    throw e;
  }
}
