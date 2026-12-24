// Sevk fişi (mobil): web app/sevkiyat/dispatch-form.tsx ile aynı kurallar. Saf yardımcılar; ekranlar ve testler kullanır.
import { compareSizes } from '@shared/sizes';
import { dispatchTotals } from '@shared/dispatch-print-html';
import { formatQty } from '@shared/order-units';
import { sizeAll, sizeSend, sizeTooMuch, sizeTotal } from '@shared/size-entry';

export { sizeAll, sizeSend, sizeTooMuch, sizeTotal };

export type Price = { unitPrice: number; source: 'special' | 'list'; converted: boolean; originalCurrency: string } | null;
export type OpenLine = {
  orderLineIndex: number; productId: string | null; code: string | null; name: string; unit: string;
  ordered: number; remaining: number; color?: string | null; price: Price; sizes: Record<string, number> | null;
};
export type OpenOrder = { orderId: string; orderNo: string; status: string; invoiced: boolean; lines: OpenLine[] };
export type OpenLines = { customer: { id: string; name: string; currency: string }; orders: OpenOrder[]; prices: Record<string, Price>; canPrice: boolean };

/** Fişteki kayıtlı kalem (düzenleme) */
export type SavedLine = {
  productId?: string | null; code?: string | null; name: string; unit?: string | null; qty: number; unitPrice?: number | null;
  priceSource?: string | null; orderId?: string | null; orderLineIndex?: number | null; sizes?: Record<string, number> | null; color?: string | null;
};

export type Row = {
  key: string; on: boolean; productId: string | null; code: string; name: string; unit: string;
  qty: string; price: string; source: string | null; converted?: boolean;
  orderId?: string; orderNo?: string; orderLineIndex?: number; remaining?: number; invoiced?: boolean; status?: string;
  /** Numara başına kalan; varsa miktar numara kutularının toplamıdır (boş kutu = 0) */
  sizes?: Record<string, number> | null; sizeQty?: Record<string, string>;
  color?: string;
};

/** "1.250,5" ve "1250.5" ikisi de 1250,5 */
export const num = (s: string) => { const t = String(s ?? '').trim(); if (!t) return 0; return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
export const fmtInput = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/**
 * Açık sipariş kalemlerinden form satırları. Düzenlemede fişin kalemleri işaretli ve fişteki miktar/fiyatla gelir.
 * `only` (siparişten gelindi): yalnız o siparişin kalemleri işaretli; yoksa "Sevke hazır" siparişler işaretli.
 */
export function buildRows(d: Pick<OpenLines, 'orders'>, opts: { only?: string | null; saved?: SavedLine[] | null } = {}): Row[] {
  const mine = opts.saved ?? [];
  const editing = !!opts.saved;
  const list: Row[] = [];
  for (const o of d.orders ?? []) for (const l of o.lines) {
    const was = mine.find(x => x.orderId === o.orderId && x.orderLineIndex === l.orderLineIndex);
    const sizes = l.sizes && (!was || was.sizes) ? l.sizes : null;
    const sizeQty: Record<string, string> = sizes && was?.sizes ? Object.fromEntries(Object.keys(sizes).map(k => [k, String(was.sizes![k] ?? 0)])) : {};
    const p = l.price;
    list.push({
      key: `${o.orderId}:${l.orderLineIndex}`,
      on: editing ? !!was : opts.only ? opts.only === o.orderId : o.status === 'READY_FOR_SHIPMENT',
      productId: l.productId, code: l.code ?? '', name: l.name, unit: l.unit || 'çift',
      qty: sizes ? String(sizeTotal(sizes, sizeQty)) : fmtInput(was ? was.qty : l.remaining), sizes, sizeQty,
      price: was?.unitPrice != null ? fmtInput(was.unitPrice) : p ? fmtInput(p.unitPrice) : '',
      source: was?.unitPrice != null ? was.priceSource ?? null : p?.source ?? null, converted: was?.unitPrice != null ? false : p?.converted,
      orderId: o.orderId, orderNo: o.orderNo, orderLineIndex: l.orderLineIndex, remaining: l.remaining, invoiced: o.invoiced, status: o.status,
      color: (was ? was.color : l.color) ?? '',
    });
  }
  mine.filter(x => !x.orderId).forEach((x, i) => list.push({
    key: `p:${x.productId ?? 'x'}:${i}`, on: true, productId: x.productId ?? null, code: x.code ?? '', name: x.name, unit: x.unit || 'çift',
    qty: fmtInput(x.qty), price: x.unitPrice != null ? fmtInput(x.unitPrice) : '', source: x.priceSource ?? null, color: x.color ?? '',
  }));
  return list;
}

/** Numara kutusu değişti: miktar = numaraların toplamı, satır işaretlenir */
export function withSizes(r: Row, sizeQty: Record<string, string>): Row {
  return { ...r, sizeQty, qty: String(sizeTotal(r.sizes ?? {}, sizeQty)), on: true };
}

export const chosenRows = (rows: Row[]) => rows.filter(r => r.on && num(r.qty) > 0);
export const tooMuch = (rows: Row[]) => rows.some(r => r.on && r.sizes && sizeTooMuch(r.sizes, r.sizeQty ?? {}));

/** Fiş toplamları (satışa çevrilmiş siparişin kalemi hesaba girmez) */
export function rowTotals(rows: Row[], vatRate: number) {
  return dispatchTotals(chosenRows(rows).filter(r => !r.invoiced).map(r => ({ name: r.name, qty: num(r.qty), unitPrice: r.price.trim() ? num(r.price) : null })), vatRate);
}

/** Bu fişten sonra ilgili siparişlerde kalan (tek birim varsayılır) */
export function leftAfter(rows: Row[]): { qty: number; unit: string } | null {
  const chosen = chosenRows(rows);
  const touched = new Set(chosen.map(r => r.orderId).filter(Boolean));
  if (!touched.size) return null;
  const rel = rows.filter(r => r.orderId && touched.has(r.orderId) && r.remaining != null);
  const qty = rel.reduce((a, r) => a + Math.max(0, (r.remaining ?? 0) - (r.on ? num(r.qty) || 0 : 0)), 0);
  return { qty: Math.round(qty * 1000) / 1000, unit: rel[0]?.unit ?? 'çift' };
}

/** POST/PUT /api/dispatches gövdesi */
export function dispatchBody(input: {
  customerId: string; rows: Row[]; canPrice: boolean; post: boolean;
  form: { date: string; carrier: string; vehiclePlate: string; driverName: string; driverTckn: string; notes: string; vatRate: string };
}) {
  const { form } = input;
  return {
    customerId: input.customerId, date: form.date, carrier: form.carrier, vehiclePlate: form.vehiclePlate, driverName: form.driverName,
    driverTckn: form.driverTckn, notes: form.notes, vatRate: num(form.vatRate) || 0, post: input.canPrice && input.post,
    lines: chosenRows(input.rows).map(r => ({
      productId: r.productId, code: r.code, name: r.name, unit: r.unit, qty: num(r.qty),
      unitPrice: input.canPrice && r.price.trim() ? num(r.price) : undefined, orderId: r.orderId, orderLineIndex: r.orderLineIndex,
      ...(r.sizes ? { sizes: sizeSend(r.sizes, r.sizeQty ?? {}) } : {}),
      color: (r.color ?? '').trim() || undefined,
    })),
  };
}

/** Numara numara yazım: "38: 20, 39: 20" (0 olanlar yazılmaz) */
export const sizesLine = (s: Record<string, number> | null | undefined) =>
  Object.entries(s ?? {}).filter(([, v]) => v > 0).sort(([a], [b]) => compareSizes(a, b)).map(([k, v]) => `${k}: ${v}`).join(', ');

/** Birim başına toplam: "40 çift + 12,5 kg" */
export function qtySummary(rows: Row[]) {
  const by: Record<string, number> = {};
  for (const r of chosenRows(rows)) by[r.unit] = Math.round(((by[r.unit] ?? 0) + num(r.qty)) * 1000) / 1000;
  return Object.entries(by).map(([u, q]) => formatQty(q, u)).join(' + ');
}

export type DispatchListRow = {
  id: string; no: string; date: string; status: 'DRAFT' | 'POSTED' | 'CANCELLED' | string; total: number | null; currency: string;
  carrier: string | null; vehiclePlate: string | null; customer: { id: string; name: string }; invoice: { id: string; invoiceNo: string } | null;
  edocument: { id: string; status: string; documentNo: string } | null; lineCount: number; missingPrice: boolean;
};
export type ReadyGroup = { customer: { id: string; name: string }; orders: { id: string; orderNo: string; totalQuantity: number; unit: string | null }[] };

/** Liste rozeti: durum etiketi ve tonu */
export function dispatchBadge(r: Pick<DispatchListRow, 'status' | 'invoice' | 'missingPrice'>): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (r.status === 'CANCELLED') return { label: 'İptal', tone: 'danger' };
  if (r.invoice) return { label: 'Cariye işlendi', tone: 'success' };
  return { label: r.missingPrice ? 'Fiyat bekliyor' : 'Taslak', tone: 'warning' };
}
