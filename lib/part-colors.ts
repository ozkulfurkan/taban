// Parça bazında renk: ürün birden çok parçadan oluşuyorsa (ürün kartındaki parça listesi) her parçanın rengi ayrı seçilir.
// Kayıtlarda renk tek metin olarak tutulur: "1.RENK: Siyah / 2.RENK: Beyaz". Tek parçalı üründe yalnız renk adı ("Siyah").
// Böylece sipariş, sevk fişi, satış faturası ve yazdırmalar renk metnini değiştirmeden gösterir.

export type PartLike = { name?: string | null; sortOrder?: number | null };
export type ColorProduct = { parts?: PartLike[] | null };

const SEP = ' / ';

/** Renk seçilecek parçalar: iki ve daha çok parça varsa parça adları; tek parçalı ya da parçasız üründe boş liste (tek renk) */
export function colorSlots(p?: ColorProduct | null): string[] {
  const parts = Array.isArray(p?.parts) ? [...p!.parts!] : [];
  if (parts.length < 2) return [];
  parts.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const seen = new Set<string>();
  return parts.map((x, i) => {
    let name = (x.name ?? '').replace(/[:/]/g, ' ').replace(/\s+/g, ' ').trim() || `${i + 1}. parça`;
    // Aynı adlı iki parça: "Taban (2)"
    if (seen.has(name.toLocaleLowerCase('tr'))) name = `${name} (${i + 1})`;
    seen.add(name.toLocaleLowerCase('tr'));
    return name;
  });
}

/** Parça renklerini tek metne çevirir; boş parçalar yazılmaz */
export function joinPartColors(slots: string[], values: string[]): string {
  const clean = (v?: string) => (v ?? '').replace(/\s+/g, ' ').trim();
  if (!slots.length) return clean(values[0]);
  return slots.map((s, i) => (clean(values[i]) ? `${s}: ${clean(values[i])}` : '')).filter(Boolean).join(SEP);
}

/**
 * Kayıtlı renk metnini parçalara ayırır (düzenleme için).
 * "1.RENK: Siyah / 2.RENK: Beyaz" → ["Siyah", "Beyaz"]. Parça adı eşleşmeyen eski kayıtta (ör. yalnız "Siyah") metin ilk parçaya yazılır.
 */
export function splitPartColors(color: string | null | undefined, slots: string[]): string[] {
  const text = (color ?? '').trim();
  if (!slots.length) return [text];
  const out = slots.map(() => '');
  if (!text) return out;
  const key = (s: string) => s.trim().toLocaleLowerCase('tr');
  let matched = false;
  for (const seg of text.split('/')) {
    const i = seg.indexOf(':');
    if (i < 0) continue;
    const at = slots.findIndex(s => key(s) === key(seg.slice(0, i)));
    if (at >= 0) { out[at] = seg.slice(i + 1).trim(); matched = true; }
  }
  if (!matched) out[0] = text;
  return out;
}

/**
 * Fatura kalemi açıklamasındaki renk: açıklama "KOD · Ürün adı · renk" biçimindedir (sevk fişi, sipariş, numune aynı yazar).
 * Ürün adından sonraki kısım renk sayılır; ad bulunamazsa açıklamanın tamamı ön ek, renk boş.
 */
export function splitDescriptionColor(description: string, productName: string | null | undefined): { prefix: string; color: string } {
  const d = description ?? '';
  const name = (productName ?? '').trim();
  const at = name ? d.indexOf(name) : -1;
  if (at < 0) return { prefix: d.trim(), color: '' };
  const end = at + name.length;
  const rest = d.slice(end);
  const m = rest.match(/^\s*[·—-]\s*(.+)$/);
  return m ? { prefix: d.slice(0, end), color: m[1].trim() } : { prefix: d.trim(), color: '' };
}

export const descriptionWithColor = (prefix: string, color: string) => (color.trim() ? `${prefix} · ${color.trim()}` : prefix);
