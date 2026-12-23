// G-27 PR-2: hızlı sipariş girişi (saf yardımcılar, birim testli).
// Son siparişi sepete çevirme (A-3) ve yarım formun taslağı (A-7).
import { orderBrief } from '@shared/order-entry';
import { isSized } from '@shared/sizes';
import { cartItem, formatQty, orderUnit, type CatalogProduct, type OrderItem } from './portal';

export { bump, fillRange } from '@shared/order-entry';

export type CartRow = OrderItem & { key: string };

const count = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };

let seq = 0;
export const cartKey = () => `${Date.now().toString(36)}-${seq++}`;

type SavedOrder = {
  productId?: string | null; color?: string | null; unit?: string | null; totalQuantity?: number;
  sizeDistribution?: Record<string, unknown> | null; orderItems?: unknown;
};

/**
 * Kaydedilmiş siparişin kalemlerini sepete çevirir ("Aynısını getir").
 * Ürünü katalogda olmayan ya da miktarı geçersiz kalem atlanır; kaç kalemin atlandığı döner.
 */
export function cartFromOrder(o: SavedOrder | null | undefined, products: CatalogProduct[]): { items: CartRow[]; skipped: number } {
  if (!o) return { items: [], skipped: 0 };
  const raw: any[] = Array.isArray(o.orderItems) && o.orderItems.length
    ? o.orderItems as any[]
    : [{ productId: o.productId, color: o.color, unit: o.unit, sizeDistribution: o.sizeDistribution, totalQuantity: o.totalQuantity }];
  const items: CartRow[] = [];
  let skipped = 0;
  for (const i of raw) {
    const p = products.find(x => x.id === i?.productId);
    if (!p) { skipped++; continue; }
    if (isSized(p)) {
      const sizeDistribution: Record<string, number> = {};
      for (const [k, v] of Object.entries(i?.sizeDistribution && typeof i.sizeDistribution === 'object' ? i.sizeDistribution : {})) {
        const n = count(v);
        if (n) sizeDistribution[k] = n;
      }
      const totalQuantity = Object.values(sizeDistribution).reduce((a, b) => a + b, 0);
      if (!totalQuantity) { skipped++; continue; }
      // Eski siparişte renk boş olabilir: kalem yine gelir, renk sepette görünmez
      items.push({
        productId: p.id, productCode: p.code || '', productName: p.name, color: String(i?.color ?? '').trim(),
        sizeDistribution, totalQuantity, unit: orderUnit(p.unit), key: cartKey(),
      });
      continue;
    }
    const qty = String(i?.quantity ?? i?.totalQuantity ?? '').replace('.', ',');
    const r = cartItem(p, String(i?.color ?? ''), {}, qty, { level: i?.shoreLevel, value: i?.shoreValue });
    if (typeof r === 'string') { skipped++; continue; }
    items.push({ ...r, key: cartKey() });
  }
  // Sepette tek birim: ilk kalemin biriminden farklı olanlar ayrı siparişe kalır
  const unit = items[0]?.unit;
  const same = items.filter(x => x.unit === unit);
  return { items: same, skipped: skipped + items.length - same.length };
}

/** "TBN-004 Siyah 38–41 · 80 çift" (son sipariş kutusu) */
export function lastOrderText(o: SavedOrder & { totalQuantity: number }, products: CatalogProduct[]) {
  const brief = orderBrief(o, products.map(p => ({ id: p.id, code: p.code, name: p.name, unit: p.unit, sized: p.sized, sizes: p.sizes })));
  return `${brief || 'Sipariş'} · ${formatQty(o.totalQuantity, o.unit ?? 'çift')}`;
}

export type OrderDraft = { items: CartRow[]; date: string; notes: string; at: number };

/** Taslak 14 günden eskiyse atılır */
export const DRAFT_MAX_AGE = 14 * 24 * 60 * 60 * 1000;

export function serializeDraft(d: Omit<OrderDraft, 'at'>, now = Date.now()): string | null {
  if (!d.items.length) return null;
  return JSON.stringify({ items: d.items, date: d.date, notes: d.notes, at: now });
}

/** Bozuk, boş ya da eski taslak null döner */
export function parseDraft(raw: string | null | undefined, now = Date.now()): OrderDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.items) || typeof d.at !== 'number' || now - d.at > DRAFT_MAX_AGE) return null;
    const items: CartRow[] = d.items.filter((i: any) => i && typeof i.productId === 'string' && Number(i.totalQuantity) > 0)
      .map((i: any) => ({ ...i, key: typeof i.key === 'string' ? i.key : cartKey() }));
    if (!items.length) return null;
    return { items, date: typeof d.date === 'string' ? d.date : '', notes: typeof d.notes === 'string' ? d.notes : '', at: d.at };
  } catch { return null; }
}
