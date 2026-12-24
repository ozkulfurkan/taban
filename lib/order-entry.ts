// G-27 PR-2: yeni sipariş formunun hesapları (ekrandan bağımsız, birim testli).
import { cleanQuantity, isPairUnit, orderUnit } from './order-units';
import { compareSizes, defaultSizes, hasSizes, isSized, sizeWord } from './sizes';

export const DEFAULT_SIZES = defaultSizes('çift');

export type EntryLine = {
  key: string;
  productId: string;
  color: string;
  /** Numara → yazılan adet (boş = 0) */
  sizes: Record<string, string>;
  /** Bedensiz üründe miktar (kg, metre…) */
  qty: string;
};

export type EntryProduct = { id: string; code?: string | null; name: string; unit?: string | null; sized?: boolean | null; sizes?: string[]; colors?: string[]; renk?: string | null; parts?: { name?: string | null; sortOrder?: number | null }[] | null };

let seq = 0;
export const newLine = (productId = ''): EntryLine => ({ key: `l${Date.now().toString(36)}${seq++}`, productId, color: '', sizes: {}, qty: '' });

const count = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Satır bedenle mi yazılır (ürün seçilmemişse numara) */
export const lineSized = (p?: EntryProduct | null) => !p || isSized(p);

/** Ürünün numaraları / bedenleri; tanımlı değilse çiftte 36–46, diğer birimlerde S–XL */
export const productSizes = (p?: EntryProduct | null) => (p?.sizes?.length ? p.sizes : defaultSizes(p?.unit));

/** Ürünün hazır renkleri (eski tek "renk" alanı da sayılır) */
export function productColors(p?: EntryProduct | null): string[] {
  if (!p) return [];
  if (p.colors?.length) return p.colors;
  return (p.renk ?? '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
}

/** Satırın numara dağılımı: yalnız pozitif tam sayılar */
export function lineDist(l: EntryLine): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(l.sizes)) { const n = count(v); if (n) out[k] = n; }
  return out;
}

export function lineTotal(l: EntryLine, p?: EntryProduct | null): number {
  if (p && !isSized(p)) return cleanQuantity(l.qty, orderUnit(p.unit)) ?? 0;
  return Object.values(lineDist(l)).reduce((a, b) => a + b, 0);
}

/**
 * "38 ile 42 arası her numaradan 20": listede iki numara arasındaki (ikisi dahil) her numaraya n yazar.
 * Numara listede yoksa sıra dışı kalır; from > to ise yer değiştirir.
 */
export function fillRange(sizes: string[], current: Record<string, string>, from: string, to: string, n: number): Record<string, string> {
  let a = sizes.indexOf(from), b = sizes.indexOf(to);
  if (a < 0 || b < 0 || !(n > 0)) return current;
  if (a > b) [a, b] = [b, a];
  const out = { ...current };
  for (let i = a; i <= b; i++) out[sizes[i]] = String(Math.floor(n));
  return out;
}

/** Bir numarayı ±1 değiştirir, 0'ın altına inmez */
export function bump(current: Record<string, string>, size: string, d: number): Record<string, string> {
  const n = Math.max(0, count(current[size]) + d);
  return { ...current, [size]: n ? String(n) : '' };
}

/** Kaydedilmiş bir siparişten form satırları (A-3 "aynısını getir") */
export function linesFromOrder(o: any): EntryLine[] {
  const toSizes = (d: any) => Object.fromEntries(Object.entries(d && typeof d === 'object' ? d : {}).filter(([, v]) => count(v)).map(([k, v]) => [k, String(count(v))]));
  const items: any[] = Array.isArray(o?.orderItems) ? o.orderItems : [];
  if (items.length) {
    return items.filter(i => i?.productId).map(i => ({
      ...newLine(i.productId), color: i.color ?? '',
      sizes: toSizes(i.sizeDistribution),
      qty: hasSizes(i.sizeDistribution) ? '' : String(i.quantity ?? i.totalQuantity ?? '').replace('.', ','),
    }));
  }
  if (!o?.productId) return [];
  return [{ ...newLine(o.productId), color: o.color ?? '', sizes: toSizes(o.sizeDistribution), qty: hasSizes(o.sizeDistribution) ? '' : String(o.totalQuantity ?? '').replace('.', ',') }];
}

/** Kısa özet: "Siyah · 38–40 · 60 çift" gibi; kopyalama kutusunda gösterilir */
export function orderBrief(o: any, products: EntryProduct[]): string {
  const lines = linesFromOrder(o);
  return lines.map(l => {
    const p = products.find(x => x.id === l.productId);
    const name = p ? (p.code || p.name) : 'Ürün';
    const sizes = Object.keys(lineDist(l)).sort(compareSizes);
    const range = sizes.length ? ` ${sizes[0]}${sizes.length > 1 ? `–${sizes[sizes.length - 1]}` : ''}` : '';
    return `${name}${l.color ? ` ${l.color}` : ''}${range}`;
  }).join(', ');
}

export type BuildResult = { body: any } | { error: string };

/**
 * Formu API gövdesine çevirir.
 * Tek numaralı çift satırı → tekli sipariş (hammadde seçimi gider); birden çok satır, bedensiz ürün ya da çift dışı birim →
 * kalemli (orderItems).
 */
export function buildOrderBody(input: {
  customerId: string; lines: EntryLine[]; products: EntryProduct[];
  requestedDeliveryDate?: string; notes?: string; partVariants?: Record<string, string>;
}): BuildResult {
  const { customerId, products } = input;
  if (!customerId) return { error: 'Müşteri seçin' };
  const lines = input.lines.filter(l => l.productId);
  if (!lines.length) return { error: 'Ürün seçin' };
  const prod = (id: string) => products.find(p => p.id === id);
  for (const l of lines) {
    const p = prod(l.productId);
    if (!lineTotal(l, p)) return { error: `${p ? (p.code || p.name) : 'Ürün'}: ${lineSized(p) ? `${sizeWord(p?.unit)} adetlerini yazın` : `miktar yazın (${orderUnit(p?.unit)})`}` };
  }
  const units = Array.from(new Set(lines.map(l => orderUnit(prod(l.productId)?.unit))));
  if (units.length > 1) return { error: `Farklı birimdeki ürünler (${units.join(', ')}) ayrı siparişte verilmeli` };
  const common = {
    customerId,
    requestedDeliveryDate: input.requestedDeliveryDate || null,
    notes: input.notes?.trim() || null,
  };
  const first = lines[0];
  const p0 = prod(first.productId);
  if (lines.length === 1 && (!p0 || (isPairUnit(p0.unit) && isSized(p0)))) {
    const pv = Object.entries(input.partVariants ?? {}).filter(([, m]) => m).map(([partId, materialId]) => ({ partId, materialId }));
    return { body: {
      ...common, productId: first.productId, productCode: p0 ? (p0.code || p0.name) : null,
      color: first.color.trim() || null, sizeDistribution: lineDist(first),
      partVariantsData: pv.length ? pv : null,
    } };
  }
  return { body: {
    ...common,
    orderItems: lines.map(l => {
      const p = prod(l.productId);
      return lineSized(p)
        ? { productId: l.productId, color: l.color.trim(), sizeDistribution: lineDist(l) }
        : { productId: l.productId, quantity: cleanQuantity(l.qty, orderUnit(p!.unit)), ...(l.color.trim() ? { color: l.color.trim() } : {}) };
    }),
  } };
}
