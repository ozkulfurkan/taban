// Çeviri kuralları (saf modül, testli)
import { orderUnit } from '@shared/order-units';
import { PORTAL_EN } from '@shared/i18n/portal-en';
import { APP_EN } from './i18n-en';

export type Lang = 'tr' | 'en';
export const EN: Record<string, string> = { ...PORTAL_EN, ...APP_EN };

/** Türkçe metnin karşılığı; {n} gibi yer tutucular doldurulur. Sözlükte yoksa Türkçesi yazılır. */
export function translate(lang: Lang, text: string, vars?: Record<string, string | number>) {
  const out = lang === 'en' ? EN[text] ?? text : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}

const UNITS: Record<string, [string, string]> = {
  çift: ['pair', 'pairs'], adet: ['pc', 'pcs'], koli: ['box', 'boxes'], kutu: ['box', 'boxes'], paket: ['pack', 'packs'],
  metre: ['m', 'm'], litre: ['L', 'L'], ton: ['t', 't'], saat: ['hour', 'hours'], gün: ['day', 'days'], takım: ['set', 'sets'], çuval: ['sack', 'sacks'],
};
export const unitIn = (lang: Lang, unit?: string | null, n = 2) => {
  const u = orderUnit(unit);
  return lang === 'en' ? UNITS[u]?.[n === 1 ? 0 : 1] ?? u : u;
};
export const localeOf = (lang: Lang) => (lang === 'en' ? 'en-US' : 'tr-TR');
export const qtyIn = (lang: Lang, n?: number | null, unit?: string | null) => {
  const v = Number(n) || 0;
  return `${v.toLocaleString(localeOf(lang), { maximumFractionDigits: 3 })} ${unitIn(lang, unit, v)}`;
};

/** "−24 çift (%66,7)" → "−24 pairs (66.7%)" */
export const diffIn = (lang: Lang, text: string, unit?: string | null) => (lang === 'en'
  ? text.replace(orderUnit(unit), unitIn(lang, unit)).replace(/^([+−])([\d.,]+)/, (_, s: string, n: string) => s + swap(n)).replace(/%([\d.,]+)/, (_, n: string) => `${swap(n)}%`) : text);
const swap = (n: string) => n.replace(/[.,]/g, ch => (ch === '.' ? ',' : '.'));

/** "5 dk" → "5 min" (bildirim zamanı) */
export const agoIn = (lang: Lang, text: string) => (lang === 'en'
  ? text.replace('az önce', 'just now').replace(/ dk$/, ' min').replace(/ sa$/, ' h').replace(/ gün$/, ' d') : text);
