// Rapor birimleri: farklı birimler asla toplanmaz; ton ve gram kg'a çevrilir, adlar küçük harf ve boşluksuz.
export const UNIT_FACTORS: Record<string, { unit: string; factor: number }> = {
  ton: { unit: 'kg', factor: 1000 },
  gr: { unit: 'kg', factor: 0.001 },
  gram: { unit: 'kg', factor: 0.001 },
};

export function normalizeUnit(raw: string | null | undefined): { unit: string | null; factor: number } {
  const u = (raw ?? '').trim().toLocaleLowerCase('tr');
  if (!u) return { unit: null, factor: 1 };
  return UNIT_FACTORS[u] ?? { unit: u, factor: 1 };
}

/** SQL ifadesi: ham birim kolonundan normalleştirilmiş birim ve çarpan (lib/reports/sales-purchases.ts) */
export const SQL_UNIT_CASE = `CASE WHEN raw_unit IN ('ton') THEN 'kg' WHEN raw_unit IN ('gr','gram') THEN 'kg' WHEN raw_unit = '' THEN NULL ELSE raw_unit END`;
export const SQL_UNIT_FACTOR = `CASE WHEN raw_unit IN ('ton') THEN 1000 WHEN raw_unit IN ('gr','gram') THEN 0.001 ELSE 1 END`;
