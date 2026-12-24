// Toplu fiyat değişikliğinin saf hesabı (önizleme ve uygulama aynı fonksiyonu kullanır). Veri: lib/bulk-price-data.ts
import { parseLargeAmount } from './money';

export const ROUNDINGS = [0.01, 0.1, 0.5, 1] as const;
export type PriceRule = { mode: 'percent' | 'amount'; direction: 'up' | 'down'; value: number; rounding: (typeof ROUNDINGS)[number] };
export type PriceRow = {
  kind: 'product' | 'customer'; id: string; productId: string; code: string | null; name: string; customerName: string | null;
  currency: string; old: number; new: number;
  /** Doluysa satır değiştirilmez; nedeni ekranda yazar */
  skip: string | null;
};
export const MAX_ROWS = 5000;

/** İstekten gelen kural; geçersizse hata metni */
export function parseRule(input: any): PriceRule | string {
  if (!input || typeof input !== 'object') return 'Değişikliği girin';
  const { mode, direction } = input;
  if (mode !== 'percent' && mode !== 'amount') return 'Yüzde ya da tutar seçin';
  if (direction !== 'up' && direction !== 'down') return 'Artır ya da indir seçin';
  const value = mode === 'amount' ? parseLargeAmount(input.value) : parseLargeAmount(typeof input.value === 'string' ? input.value.replace('%', '') : input.value);
  if (!Number.isFinite(value) || value <= 0) return mode === 'percent' ? 'Yüzde girin' : 'Tutar girin';
  if (mode === 'percent' && value > (direction === 'down' ? 99 : 1000)) return direction === 'down' ? 'İndirim en çok %99 olabilir' : 'Artış en çok %1000 olabilir';
  if (mode === 'amount' && value > 1e9) return 'Tutar çok büyük';
  const rounding = ROUNDINGS.find(r => r === Number(input.rounding));
  if (!rounding) return 'Yuvarlamayı seçin';
  return { mode, direction, value, rounding };
}

/** Yeni fiyat: yuvarlama en yakın adıma, yarım yukarı (1e-9 kayan nokta payı) */
export function changedPrice(old: number, rule: PriceRule): number {
  const sign = rule.direction === 'up' ? 1 : -1;
  const raw = rule.mode === 'percent' ? old * (100 + sign * rule.value) / 100 : old + sign * rule.value;
  const steps = Math.floor(raw / rule.rounding + 0.5 + 1e-9);
  return Math.round(steps * rule.rounding * 100) / 100;
}

/** Satırın yeni fiyatı ve atlanma nedeni */
export function priceRow(row: Omit<PriceRow, 'new' | 'skip'>, rule: PriceRule, amountCurrency: string | null): PriceRow {
  if (!(row.old > 0)) return { ...row, new: row.old, skip: 'Fiyatı girilmemiş' };
  if (rule.mode === 'amount' && row.currency !== amountCurrency) return { ...row, new: row.old, skip: `Para birimi ${row.currency}` };
  const next = changedPrice(row.old, rule);
  if (!(next > 0)) return { ...row, new: row.old, skip: 'Sonuç 0 ya da altı' };
  if (next === row.old) return { ...row, new: next, skip: 'Fiyat aynı kalıyor' };
  return { ...row, new: next, skip: null };
}

const num = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
export function ruleText(rule: PriceRule, currency?: string | null) {
  const what = rule.mode === 'percent' ? `%${num(rule.value)}` : `${num(rule.value)} ${currency ?? ''}`.trim();
  const round = rule.rounding === 0.01 ? '' : `, ${rule.rounding.toLocaleString('tr-TR', { minimumFractionDigits: rule.rounding === 1 ? 0 : 2 })} katına yuvarlama`;
  return `${what} ${rule.direction === 'up' ? 'artış' : 'indirim'}${round}`;
}
