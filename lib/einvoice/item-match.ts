// Gelen e-fatura kalemini hammaddeye / ürüne eşleştirmenin saf kuralları (istemci ve sunucu ortak):
// birim kodu → stok birimi, birimler arası çarpan, hafıza anahtarı, ad benzerliği ve öneri.
import type { IncomingLine } from './ubl-lines';

/** UN/ECE birim kodu → SoleCost birimi (hammadde birimleri ve "çift") */
const CODE_UNIT: Record<string, string> = {
  KGM: 'kg', GRM: 'gr', TNE: 'ton', LTR: 'lt', MTR: 'metre', CMT: 'cm', MTK: 'm²',
  C62: 'adet', NIU: 'adet', H87: 'adet', EA: 'adet', PA: 'paket', PK: 'paket', PR: 'çift', CT: 'paket', SET: 'adet',
};
export const unitFromCode = (code: string | null | undefined) => (code ? CODE_UNIT[code.toUpperCase()] ?? null : null);

// Aynı boyuttaki birimler arası çevirme (temel birime göre)
const BASE: Record<string, [string, number]> = {
  kg: ['kütle', 1], gr: ['kütle', 0.001], ton: ['kütle', 1000],
  metre: ['uzunluk', 1], cm: ['uzunluk', 0.01],
};
/** Fatura birimindeki 1 miktar kaç stok birimi eder; çevrilemiyorsa null (aynı birim 1) */
export function unitFactor(from: string | null, to: string | null): number | null {
  if (!from || !to) return null;
  if (from === to) return 1;
  const a = BASE[from], b = BASE[to];
  if (!a || !b || a[0] !== b[0]) return null;
  return a[1] / b[1];
}

export const normalizeName = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** Hafıza anahtarı: satıcı kodu varsa o, yoksa ad */
export const itemKey = (l: Pick<IncomingLine, 'code' | 'name'>) => (l.code?.trim() ? `kod:${l.code.trim().toLocaleLowerCase('tr-TR')}` : `ad:${normalizeName(l.name)}`);

/** Hizmet / masraf görünen kalemler varsayılan olarak stoğa girmez */
const SERVICE_RE = /(nakliye|navlun|kargo|taşıma|tasima|hizmet|işçilik|iscilik|komisyon|masraf|gider|danışman|kira|bakım|onarım|servis|montaj|sigorta)/i;
export const looksLikeService = (name: string) => SERVICE_RE.test(name);

/** Ad benzerliği 0–1: tam eşit 1; biri diğerini içeriyorsa 0.8; ortak kelime oranı */
export function nameScore(a: string, b: string): number {
  const x = normalizeName(a), y = normalizeName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.8;
  const wa = new Set(x.split(' ').filter(w => w.length > 1)), wb = new Set(y.split(' ').filter(w => w.length > 1));
  if (!wa.size || !wb.size) return 0;
  let common = 0;
  wa.forEach(w => { if (wb.has(w)) common++; });
  return common / Math.max(wa.size, wb.size);
}

export type MatchAction = 'material' | 'product' | 'new' | 'skip';
export type Candidate = { id: string; name: string; unit: string | null };
export type ItemMemory = { itemKey: string; materialId: string | null; productId: string | null; skip: boolean; factor: number };
export type Suggestion = {
  action: MatchAction; materialId?: string | null; productId?: string | null; factor: number;
  /** Öneri nereden: hafıza, ad benzerliği, yeni */
  source: 'memory' | 'name' | 'new' | 'service';
};

/** Bir kalem için öneri: önce hafıza, sonra adı benzeyen hammadde/ürün, hizmet görünüyorsa stok dışı, yoksa yeni hammadde */
export function suggest(line: IncomingLine, memory: ItemMemory[], materials: Candidate[], products: Candidate[]): Suggestion {
  const mem = memory.find(m => m.itemKey === itemKey(line));
  if (mem) {
    if (mem.skip) return { action: 'skip', factor: 1, source: 'memory' };
    if (mem.materialId && materials.some(m => m.id === mem.materialId)) return { action: 'material', materialId: mem.materialId, factor: mem.factor, source: 'memory' };
    if (mem.productId && products.some(p => p.id === mem.productId)) return { action: 'product', productId: mem.productId, factor: mem.factor, source: 'memory' };
  }
  if (looksLikeService(line.name)) return { action: 'skip', factor: 1, source: 'service' };
  const best = <T extends Candidate>(list: T[]) => list.map(c => ({ c, s: nameScore(line.name, c.name) })).sort((a, b) => b.s - a.s)[0];
  const m = best(materials), p = best(products);
  const unit = unitFromCode(line.unitCode);
  if (m && m.s >= 0.6 && (!p || m.s >= p.s)) return { action: 'material', materialId: m.c.id, factor: unitFactor(unit, m.c.unit) ?? 1, source: 'name' };
  if (p && p.s >= 0.6) return { action: 'product', productId: p.c.id, factor: unitFactor(unit, p.c.unit) ?? 1, source: 'name' };
  return { action: 'new', factor: 1, source: 'new' };
}

/** Fatura ve irsaliye kalemlerinin miktar farkları (kod ya da ad, aynı birim). Hizmet kalemleri sayılmaz. Saf: istemci ve testler kullanır. */
export function quantityDiffs(
  invoiceLines: Array<Pick<IncomingLine, 'name' | 'code' | 'qty' | 'unitCode'>>,
  despatchLines: Array<Pick<IncomingLine, 'name' | 'code' | 'qty' | 'unitCode'>>,
) {
  const sum = (list: typeof invoiceLines) => {
    const m = new Map<string, { name: string; unit: string | null; qty: number }>();
    for (const l of list) {
      const k = `${itemKey(l)}|${l.unitCode ?? ''}`;
      const e = m.get(k) ?? { name: l.name, unit: unitFromCode(l.unitCode) ?? l.unitCode, qty: 0 };
      e.qty = Math.round((e.qty + l.qty) * 1e4) / 1e4;
      m.set(k, e);
    }
    return m;
  };
  const a = sum(invoiceLines.filter(l => !looksLikeService(l.name))), b = sum(despatchLines);
  const keys = Array.from(new Set([...Array.from(a.keys()), ...Array.from(b.keys())]));
  return keys
    .map(k => ({ name: (a.get(k) ?? b.get(k))!.name, unit: (a.get(k) ?? b.get(k))!.unit, invoice: a.get(k)?.qty ?? 0, despatch: b.get(k)?.qty ?? 0 }))
    .filter(x => Math.abs(x.invoice - x.despatch) > 1e-6);
}
