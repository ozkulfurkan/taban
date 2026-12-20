// Müşterinin son aldığı ürünler (saf modül, testli): satış kalemleri ve sipariş satırlarından
// ürün başına son tarih ve kaç kez alındığı çıkarılır; ürün arama listelerinde bunlar öne alınır.

export type RecentRow = { productId: string | null | undefined; date: Date | string };
export type RecentProduct = { productId: string; lastDate: string; count: number };

/** Satırları ürüne göre toplar: en yeni tarih önce, eşitlikte çok alınan önce; en fazla `max` kayıt */
export function rankRecent(rows: RecentRow[], max = 30): RecentProduct[] {
  const map = new Map<string, { last: number; count: number }>();
  for (const r of rows) {
    if (!r.productId) continue;
    const t = new Date(r.date).getTime();
    if (Number.isNaN(t)) continue;
    const cur = map.get(r.productId);
    if (cur) { cur.count++; if (t > cur.last) cur.last = t; }
    else map.set(r.productId, { last: t, count: 1 });
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1].last - a[1].last || b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([productId, v]) => ({ productId, lastDate: new Date(v.last).toISOString(), count: v.count }));
}

/** Listeyi son alınanlar önce gelecek şekilde sıralar (kendi aralarında son alınma sırasıyla); diğerlerinin sırası korunur */
export function recentFirst<T>(items: T[], recent: RecentProduct[] | undefined, idOf: (item: T) => string): T[] {
  if (!recent?.length) return items;
  const rank = new Map(recent.map((r, i) => [r.productId, i]));
  const top: T[] = [];
  const rest: T[] = [];
  for (const it of items) (rank.has(idOf(it)) ? top : rest).push(it);
  top.sort((a, b) => rank.get(idOf(a))! - rank.get(idOf(b))!);
  return [...top, ...rest];
}

/** Sipariş satırı JSON'undan ürün kimlikleri (orderItems: [{ productId, ... }]) */
export function orderItemProductIds(orderItems: unknown): string[] {
  if (!Array.isArray(orderItems)) return [];
  const ids: string[] = [];
  for (const it of orderItems) {
    const id = it && typeof it === 'object' ? (it as { productId?: unknown }).productId : null;
    if (typeof id === 'string' && id) ids.push(id);
  }
  return ids;
}
