// Taban (ürün) maliyeti: çift başına hammadde + işçilik + koli + ek maliyetler. Web, mobil ve API aynı hesabı kullanır.
// Reçete miktarı lib/material-needs.ts'ten gelir (gramlı satır kg, miktarlı satır hammaddenin biriminde). Kâr marjı satış fiyatı üzerindendir: fiyat = maliyet / (1 − marj).
import { convertCurrency } from './currency-convert';
import { isQuantityPart, partNeed } from './material-needs';

export type Rates = { usdToTry: number; eurToTry: number };
/** price: hammaddenin kendi biriminin fiyatı (gramlı satırda kg fiyatı) */
export type CostPart = { name: string; gramsPerPiece: number; wasteRate: number; quantity?: number | null; price: number; priceCurrency: string };
export type CostExtra = { name: string; amount: number; currency: string };
export type CostInput = {
  currency: string; parts: CostPart[];
  labor: number; laborCurrency: string;
  ciftPerKoli: number; koliFiyati: number; koliCurrency: string;
  extras: CostExtra[];
};
export const COST_CURRENCIES = ['TRY', 'USD', 'EUR'] as const;

const num = (n: unknown) => (Number.isFinite(Number(n)) ? Number(n) : 0);
/** Kur girilmemişse (varsayılan 1) dövizler arası çevrim anlamsızdır */
const rateOf = (c: string, r: Rates) => (c === 'USD' ? r.usdToTry : c === 'EUR' ? r.eurToTry : 1);

export function calcProductCost(i: CostInput, rates: Rates) {
  const missing = new Set<string>();
  const conv = (amount: number, from: string) => {
    if (!amount) return 0;
    if (from !== i.currency) for (const c of [from, i.currency]) if (c !== 'TRY' && !(rateOf(c, rates) > 1)) missing.add(c);
    const v = convertCurrency(amount, from, i.currency, rates);
    return Number.isFinite(v) ? v : amount;
  };
  const parts = i.parts.map(p => {
    const need = partNeed(p, 1);
    return { ...p, need, brutGrams: isQuantityPart(p) ? 0 : num(p.gramsPerPiece) * (1 + num(p.wasteRate) / 100), cost: conv(need * num(p.price), p.priceCurrency) };
  });
  const extras = i.extras.map(e => ({ ...e, cost: conv(num(e.amount), e.currency) }));
  const material = parts.reduce((s, p) => s + p.cost, 0);
  const labor = conv(num(i.labor), i.laborCurrency);
  const packaging = num(i.ciftPerKoli) > 0 ? conv(num(i.koliFiyati), i.koliCurrency) / num(i.ciftPerKoli) : 0;
  const extra = extras.reduce((s, e) => s + e.cost, 0);
  return {
    parts, extras, material, labor, packaging, extra, total: material + labor + packaging + extra,
    grams: parts.reduce((s, p) => s + p.brutGrams, 0),
    /** Çevrim için gereken ama firmada girilmemiş kurlar */
    missingRates: Array.from(missing),
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Marjdan satış fiyatı (kuruşa yuvarlanır). Marj 0–99 dışındaysa 0 */
export function priceFromMargin(cost: number, margin: number): number {
  if (!(cost > 0) || !(margin >= 0 && margin < 100)) return 0;
  return r2(cost / (1 - margin / 100));
}

/** Fiyattan kâr marjı (%); fiyat yoksa null. Zararda eksi döner */
export function marginFromPrice(cost: number, price: number): number | null {
  if (!(price > 0)) return null;
  return Math.round((1 - cost / price) * 1000) / 10;
}

/** Kayıtlı ürün (parçalar hammadde fiyatıyla) → hesap girdisi */
export function costInputOf(p: any): CostInput {
  return {
    currency: p.currency || 'USD',
    parts: (p.parts || []).map((x: any) => ({
      name: x.name, gramsPerPiece: num(x.gramsPerPiece), wasteRate: num(x.wasteRate), quantity: x.quantity ?? null,
      price: num(x.material?.pricePerKg), priceCurrency: x.material?.currency || 'USD',
    })),
    labor: num(p.laborCostPerPair), laborCurrency: p.laborCurrency || 'USD',
    ciftPerKoli: num(p.ciftPerKoli), koliFiyati: num(p.koliFiyati), koliCurrency: p.koliCurrency || 'USD',
    extras: (p.extraCosts || []).map((e: any) => ({ name: e.name, amount: num(e.amount), currency: e.currency || 'USD' })),
  };
}

export type ProductCostData = {
  name: string; currency: string; unitPrice: number;
  laborCostPerPair: number; laborCurrency: string;
  ciftPerKoli: number; koliFiyati: number; koliCurrency: string;
  parts: { materialId: string | null; name: string; gramsPerPiece: number; wasteRate: number; quantity: number | null }[];
  extraCosts: { name: string; amount: number; currency: string }[];
};

/** API girdisi: maliyet alanlarını doğrular (yalnız bu alanlar yazılır; stok, renk, numara gibi alanlara dokunulmaz) */
export function parseProductCost(body: any): { ok: true; data: ProductCostData } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  const n = (v: unknown) => (v === undefined || v === null || v === '' ? 0 : typeof v === 'number' ? v : NaN);
  const bad = (v: number) => !Number.isFinite(v) || v < 0;
  const cur = (v: unknown) => (COST_CURRENCIES as readonly unknown[]).includes(v);
  const name = String(body?.name ?? '').trim();
  if (!name) return fail('Ürün adı girin');
  if (!cur(body.currency)) return fail('Para birimi geçersiz');
  const unitPrice = n(body.unitPrice), labor = n(body.laborCostPerPair), cift = n(body.ciftPerKoli), koli = n(body.koliFiyati);
  if (bad(unitPrice)) return fail('Satış fiyatı geçersiz');
  if (bad(labor)) return fail('İşçilik geçersiz');
  if (bad(cift) || bad(koli)) return fail('Koli bilgisi geçersiz');
  if (!cur(body.laborCurrency ?? body.currency) || !cur(body.koliCurrency ?? body.currency)) return fail('Para birimi geçersiz');
  if (!Array.isArray(body.parts) || !Array.isArray(body.extraCosts)) return fail('Parça listesi geçersiz');
  if (body.parts.length > 50 || body.extraCosts.length > 50) return fail('En fazla 50 satır eklenebilir');
  const parts: ProductCostData['parts'] = [];
  for (const [k, p] of body.parts.entries()) {
    const g = n(p?.gramsPerPiece), w = n(p?.wasteRate);
    const quantity = p?.quantity === undefined || p?.quantity === null ? null : n(p.quantity);
    if (bad(g)) return fail(`${k + 1}. parça: gram geçersiz`);
    if (quantity !== null && bad(quantity)) return fail(`${k + 1}. parça: miktar geçersiz`);
    if (bad(w) || w > 100) return fail(`${k + 1}. parça: fire 0 ile 100 arasında olmalı`);
    parts.push({ materialId: typeof p?.materialId === 'string' && p.materialId ? p.materialId : null, name: String(p?.name ?? '').trim() || `Parça ${k + 1}`, gramsPerPiece: quantity === null ? g : 0, wasteRate: w, quantity });
  }
  const extraCosts: ProductCostData['extraCosts'] = [];
  for (const [k, e] of body.extraCosts.entries()) {
    const a = n(e?.amount);
    if (bad(a)) return fail(`${k + 1}. ek maliyet: tutar geçersiz`);
    if (!cur(e?.currency)) return fail('Para birimi geçersiz');
    extraCosts.push({ name: String(e?.name ?? '').trim() || `Ek maliyet ${k + 1}`, amount: a, currency: e.currency });
  }
  return { ok: true, data: {
    name, currency: body.currency, unitPrice, laborCostPerPair: labor, laborCurrency: body.laborCurrency ?? body.currency,
    ciftPerKoli: cift, koliFiyati: koli, koliCurrency: body.koliCurrency ?? body.currency, parts, extraCosts,
  } };
}

export const OLD_CLIENT_RECIPE = 'Bu ürünün reçetesinde metre, adet gibi miktarla girilmiş malzeme var. Uygulamayı güncelleyin ya da webden düzenleyin.';
/** Miktarlı reçeteyi bilmeyen eski uygulama satırları gramsız kaydedip reçeteyi bozar: `quantity` göndermeyen istek reddedilir */
export const dropsQuantities = (existing: Array<{ quantity?: number | null }>, incoming: unknown) =>
  Array.isArray(incoming) && existing.some(isQuantityPart) && incoming.some(p => !p || !('quantity' in p));
