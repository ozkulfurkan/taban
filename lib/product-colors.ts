// G-27 A-1: ürün kartındaki hazır renkler. Siparişte tek dokunuşla seçilir.

/** Boşları ve tekrarları atar (büyük/küçük harf farkı tekrar sayılır), en çok 30 renk, her biri en çok 40 harf. */
export function normColors(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of x) {
    if (typeof v !== 'string') continue;
    const c = v.trim().replace(/\s+/g, ' ').slice(0, 40);
    const k = c.toLocaleLowerCase('tr');
    if (!c || seen.has(k)) continue;
    seen.add(k); out.push(c);
    if (out.length >= 30) break;
  }
  return out;
}

/** "Siyah, Beyaz / Taba" gibi tek satırı listeye çevirir */
export function splitColors(s: string): string[] {
  return normColors(s.split(/[,;\n]/));
}
