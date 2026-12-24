// Birim çevrimi (1 koli = 12 adet). Stok, rapor ve reçete hep ürünün kendi biriminde (quantity, unitPrice) tutulur;
// kalem diğer birimle girildiyse yazıldığı hali `entered` alanında saklanır ve belgelerde o gösterilir.
// Saf modül: web, sunucu ve mobil ortak.
import { cleanUnit } from './units';
import { orderUnit } from './order-units';

export type Entered = { unit: string; qty: number; price: number };
export type Pack = { unit: string; size: number };

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Ürünün diğer birimi; tanımlı değilse null */
export function packOf(p: { unit?: string | null; packUnit?: string | null; packSize?: number | null } | null | undefined): Pack | null {
  return p?.packUnit && p.packUnit !== p.unit && Number(p.packSize) > 0 ? { unit: p.packUnit, size: Number(p.packSize) } : null;
}

/** Diğer birimle yazılan kalem → ürünün kendi biriminde miktar ve fiyat (fiyat yuvarlanmaz, kuruş farkı çıkmasın) */
export function toBase(qty: number, price: number, pack: Pack) {
  return { quantity: round(qty * pack.size, 6), unitPrice: price / pack.size };
}

/** İstekten gelen `entered`: tutarı asıl miktar × fiyatla aynı değilse yok sayılır */
export function cleanEntered(raw: unknown, quantity: number, unitPrice: number): Entered | undefined {
  const r = raw as Partial<Entered> | null;
  if (!r || typeof r !== 'object') return undefined;
  const unit = cleanUnit(r.unit), qty = Number(r.qty), price = Number(r.price);
  if (!unit || !(qty > 0) || !(price >= 0) || !Number.isFinite(qty) || !Number.isFinite(price)) return undefined;
  return Math.abs(qty * price - quantity * unitPrice) < 0.005 ? { unit, qty, price } : undefined;
}

type Line = { quantity: number; unitPrice?: number | null; unit?: string | null; entered?: unknown };
const enteredOf = (l: { entered?: unknown }) => (l.entered && typeof l.entered === 'object' && Number((l.entered as Entered).qty) > 0 ? (l.entered as Entered) : null);

/** Belgede gösterilecek hali: 2 koli × 1.200 (yoksa kalemin kendisi) */
export function shownLine<T extends Line>(l: T): T {
  const e = enteredOf(l);
  return e ? { ...l, quantity: e.qty, unitPrice: e.price, unit: e.unit } : l;
}

/** "= 24 adet": diğer birimle girilmiş kalemin altına; değilse null */
export function baseNote(l: { quantity?: number | null; entered?: unknown }, unit?: string | null) {
  return enteredOf(l) ? `= ${(Number(l.quantity) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 3 })} ${orderUnit(unit)}` : null;
}

/** Ürün formundan gelen çevrim; gönderilmediyse değişmez, boşsa kalkar */
export function packFields(body: any, unit: string): { ok: true; data: { packUnit?: string | null; packSize?: number | null } } | { ok: false; error: string } {
  if (body?.packUnit === undefined && body?.packSize === undefined) return { ok: true, data: {} };
  if (!body.packUnit) return { ok: true, data: { packUnit: null, packSize: null } };
  const packUnit = cleanUnit(body.packUnit);
  const packSize = Number(typeof body.packSize === 'string' ? body.packSize.replace(',', '.') : body.packSize);
  if (!packUnit) return { ok: false, error: 'Geçersiz birim' };
  if (packUnit === cleanUnit(unit)) return { ok: false, error: 'Diğer birim, ürünün biriminden farklı olmalı' };
  if (!(packSize > 0) || packSize > 1_000_000) return { ok: false, error: `1 ${packUnit} kaç ${unit} eder? Sıfırdan büyük bir sayı yazın` };
  return { ok: true, data: { packUnit, packSize } };
}
