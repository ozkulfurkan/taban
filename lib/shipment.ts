// Sevkiyat miktarları: sipariş edilen ile sevk edilen arasındaki fark (ör. 500 kg → 490 / 520 kg).
// Saf modül: web, sunucu ve mobil (@shared/shipment) aynı hesabı kullanır.
import { formatQty, orderUnit, unitDecimals } from './order-units';
import { canBeSized, compareSizes, sizeWord } from './sizes';

export type ShipLine = {
  index: number; productId: string | null; productCode: string; productName: string; unit: string; ordered: number;
  /** Bedenli kalemde sipariş edilen numara / beden dağılımı (G-21) */
  sizes?: Record<string, number>;
};
/** sizes: bu sevkiyatta numara başına gönderilen çift (numarasız eski sevkiyatlarda yok) */
export type ShippedLine = ShipLine & { shipped: number; sentSizes?: Record<string, number> };

/** Numara dağılımını temizler: yalnız pozitif tam sayılar */
export function cleanSizes(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Math.round(Number(v));
      if (k.trim() && Number.isFinite(n) && n > 0) out[k.trim()] = n;
    }
  }
  return out;
}

type OrderLike = {
  orderItems?: unknown; unit?: string | null; totalQuantity: number; sizeDistribution?: unknown;
  productId?: string | null; productCode?: string | null; product?: { name?: string | null; code?: string | null } | null;
};

/** Siparişin sevk edilecek satırları (paket siparişte her kalem, tekli siparişte tek satır) */
export function shipLines(o: OrderLike): ShipLine[] {
  const items = Array.isArray(o.orderItems) ? (o.orderItems as any[]) : [];
  if (items.length) {
    return items.map((i, index) => {
      const unit = orderUnit(i?.unit ?? o.unit);
      const sizes = canBeSized(i?.unit ?? o.unit) ? cleanSizes(i?.sizeDistribution) : {};
      return {
        index,
        productId: i?.productId ?? null,
        productCode: String(i?.productCode ?? ''),
        productName: String(i?.productName ?? ''),
        unit,
        ordered: Number(i?.totalQuantity) || 0,
        ...(Object.keys(sizes).length ? { sizes } : {}),
      };
    });
  }
  const unit = orderUnit(o.unit);
  const sizes = canBeSized(o.unit) ? cleanSizes(o.sizeDistribution) : {};
  return [{
    index: 0, productId: o.productId ?? null, productCode: o.productCode || o.product?.code || '',
    productName: o.product?.name || '', unit, ordered: Number(o.totalQuantity) || 0,
    ...(Object.keys(sizes).length ? { sizes } : {}),
  }];
}

const round = (n: number, unit: string) => {
  const f = 10 ** unitDecimals(unit);
  return Math.round(n * f) / f;
};

/**
 * Girilen sevk miktarlarını doğrular. Boş bırakılan satır sipariş miktarı kadar sayılır;
 * 0 girilebilir (o kalem sevk edilmedi). Hata varsa mesaj döner.
 */
export function buildShipped(lines: ShipLine[], input: Record<number, unknown> | undefined): { items: ShippedLine[]; total: number } | { error: string } {
  const items: ShippedLine[] = [];
  for (const l of lines) {
    const raw = input?.[l.index];
    let shipped: number;
    // Numara numara sevk (G-21): { sizes: { "36": 25, … } } — yalnız siparişteki numaralar, tam sayı
    if (raw && typeof raw === 'object' && 'sizes' in (raw as any)) {
      const rs = (raw as any).sizes;
      if (!rs || typeof rs !== 'object') return { error: `${l.productCode || l.productName || 'Kalem'}: ${sizeWord(l.unit)} dağılımı geçersiz` };
      const sent: Record<string, number> = {};
      for (const [k, v] of Object.entries(rs as Record<string, unknown>)) {
        if (v === '' || v === null || v === undefined) continue;
        const n = Number(String(v).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return { error: `${l.productCode || l.productName || 'Kalem'} ${k} ${sizeWord(l.unit)}: geçerli bir ${l.unit} sayısı girin` };
        if (l.sizes && !(k in l.sizes)) return { error: `${l.productCode || l.productName || 'Kalem'}: ${k} ${sizeWord(l.unit)} siparişte yok` };
        if (n > 0) sent[k] = n;
      }
      shipped = Object.values(sent).reduce((a, b) => a + b, 0);
      items.push({ ...l, shipped, sentSizes: sent });
      continue;
    }
    if (raw === undefined || raw === null || raw === '') shipped = l.ordered;
    else {
      const n = typeof raw === 'string' ? Number(raw.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : Number(raw);
      if (!Number.isFinite(n) || n < 0) return { error: `${l.productCode || l.productName || 'Kalem'}: geçerli bir sevk miktarı girin` };
      if (unitDecimals(l.unit) === 0 && !Number.isInteger(n)) return { error: `${l.productCode || l.productName || 'Kalem'}: ${l.unit} tam sayı olmalı` };
      shipped = round(n, l.unit);
    }
    items.push({ ...l, shipped });
  }
  if (items.every(i => i.shipped === 0)) return { error: 'En az bir kalemde sevk miktarı girin' };
  const total = items.reduce((s, i) => s + i.shipped, 0);
  return { items, total: Math.round(total * 1000) / 1000 };
}

/** Fark ve yüzde (sipariş 0 ise yüzde yok) */
export function shipDiff(ordered: number, shipped: number) {
  const diff = Math.round((shipped - ordered) * 1000) / 1000;
  const pct = ordered > 0 ? Math.round((diff / ordered) * 1000) / 10 : null;
  return { diff, pct };
}

/** "+20 kg (%4)" · "−10 kg (%2)" · "" (fark yoksa) */
export function formatDiff(ordered: number, shipped: number, unit?: string | null) {
  const { diff, pct } = shipDiff(ordered, shipped);
  if (diff === 0) return '';
  const sign = diff > 0 ? '+' : '−';
  const qty = formatQty(Math.abs(diff), unit);
  // Yüzde %0,1'in altındaysa gösterilmez ("%0" yanıltıcı)
  return pct === null || Math.abs(pct) < 0.1 ? `${sign}${qty}` : `${sign}${qty} (%${Math.abs(pct).toLocaleString('tr-TR')})`;
}

/** Önceki sevkiyatlarda her kalemden sevk edilen toplam (kalem index'ine göre) */
export function shippedSoFar(shipments: Array<{ items?: unknown }>): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of shipments) {
    for (const i of (Array.isArray(s.items) ? s.items : []) as any[]) {
      const idx = Number(i?.index); const q = Number(i?.shipped);
      if (Number.isInteger(idx) && Number.isFinite(q)) out[idx] = Math.round(((out[idx] ?? 0) + q) * 1000) / 1000;
    }
  }
  return out;
}

/** Kalem başına kalan miktar (eksiye inmez) */
export function remainingLines(lines: ShipLine[], prior: Record<number, number>): Array<ShipLine & { remaining: number }> {
  return lines.map(l => ({ ...l, remaining: Math.max(0, Math.round((l.ordered - (prior[l.index] ?? 0)) * 1000) / 1000) }));
}

/** Sevk edilen miktar kalanın bu katını aşamaz (fazla sevk payı) */
export const OVER_SHIP_FACTOR = 1.5;

/**
 * Önceki sevkiyatlarda kalem ve numara başına sevk edilen (G-21). Kalemin numarasız (eski / toplam girilmiş) bir
 * sevkiyatı varsa o kalem için numara bazında kalan bilinemez: known = false.
 */
export function shippedSizesSoFar(shipments: Array<{ items?: unknown }>): Record<number, { known: boolean; sizes: Record<string, number> }> {
  const out: Record<number, { known: boolean; sizes: Record<string, number> }> = {};
  for (const s of shipments) {
    for (const i of (Array.isArray(s.items) ? s.items : []) as any[]) {
      const idx = Number(i?.index); const q = Number(i?.shipped);
      if (!Number.isInteger(idx) || !(q > 0)) continue;
      const cur = out[idx] ?? { known: true, sizes: {} };
      const sent = cleanSizes(i?.sentSizes);
      if (!Object.keys(sent).length) cur.known = false;
      for (const [k, v] of Object.entries(sent)) cur.sizes[k] = (cur.sizes[k] ?? 0) + v;
      out[idx] = cur;
    }
  }
  return out;
}

/** Kalemin numara başına kalanı; numara dağılımı yoksa ya da eski numarasız sevkiyat varsa null */
export function remainingSizes(line: ShipLine, prior: Record<number, { known: boolean; sizes: Record<string, number> }>): Record<string, number> | null {
  if (!line.sizes || !Object.keys(line.sizes).length) return null;
  const p = prior[line.index];
  if (p && !p.known) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(line.sizes)) out[k] = Math.max(0, v - (p?.sizes[k] ?? 0));
  return out;
}

/** "36×25 37×25" (sıfırlar yazılmaz) */
export function sizesText(sizes: Record<string, number> | null | undefined) {
  return Object.entries(sizes ?? {}).filter(([, v]) => v > 0).sort(([a], [b]) => compareSizes(a, b)).map(([k, v]) => `${k}×${v}`).join(' ');
}
