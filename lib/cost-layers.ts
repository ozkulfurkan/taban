// Animasyonlu maliyet görselinin katmanları (web ve mobil ortak). Renk satırın kendisine bağlıdır, büyüklüğüne değil:
// oranlar değişince renkler yer değiştirmez. Sıra, renk körlüğü denetiminden geçmiş sabit paletten gelir.
export const LAYER_COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
} as const;
const SLOTS = LAYER_COLORS.light.length;

export type CostLayer = { key: string; label: string; value: number; share: number; slot: number };

function withShares(rows: Omit<CostLayer, 'share'>[]): CostLayer[] {
  const pos = rows.filter(r => r.value > 0);
  const total = pos.reduce((s, r) => s + r.value, 0);
  return pos.map(r => ({ ...r, share: r.value / total }));
}

/** slot'lar: önce sabitler, sonra kalemler; sığmayan kalemler tek "Diğer" katmanında toplanır */
function itemRows(items: { label: string; value: number }[], first: number, otherLabel: string) {
  const room = SLOTS - first;
  const over = items.length > room;
  const head = over ? items.slice(0, room - 1) : items;
  const rows = head.map((x, i) => ({ key: `i${i}`, label: x.label, value: x.value, slot: first + i }));
  if (over) rows.push({ key: 'other', label: otherLabel, value: items.slice(room - 1).reduce((s, x) => s + Math.max(0, x.value), 0), slot: SLOTS - 1 });
  return rows;
}

/** Taban: işçilik, koli, ek maliyetler ve parçalar (tutara göre) */
export function soleLayers(c: { labor: number; packaging: number; extra: number; parts: { name: string; cost: number }[] }): CostLayer[] {
  return withShares([
    { key: 'labor', label: 'İşçilik', value: c.labor, slot: 0 },
    { key: 'koli', label: 'Koli', value: c.packaging, slot: 1 },
    { key: 'extra', label: 'Ek maliyetler', value: c.extra, slot: 2 },
    ...itemRows(c.parts.map((p, i) => ({ label: p.name || `Parça ${i + 1}`, value: p.cost })), 3, 'Diğer parçalar'),
  ]);
}

/** Hammadde karışımı: bileşenler (kg'a göre) */
export function mixLayers(items: { name: string; qty: number }[]): CostLayer[] {
  return withShares(itemRows(items.map((x, i) => ({ label: x.name || `Bileşen ${i + 1}`, value: x.qty })), 0, 'Diğer bileşenler'));
}
