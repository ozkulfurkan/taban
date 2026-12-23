// Beden / numara kuralları: hangi ürün bedenle sipariş edilir, bedenler nasıl sıralanır, hangi söz kullanılır.
// Saf modül: web, sunucu ve mobil (@shared/sizes) ortak.
import { isPairUnit, unitDecimals } from './order-units';

/** Beden yalnız sayılan birimlerde olur (adet, çift, takım…); kg, metre, litre gibi birimlerde olmaz */
export const canBeSized = (unit?: string | null) => unitDecimals(unit) === 0;

/** Bedenli ürün: seçim yapılmamışsa çift bedenli, diğer birimler bedensiz (Product.sized) */
export const isSized = (p: { unit?: string | null; sized?: boolean | null }) => canBeSized(p.unit) && (p.sized ?? isPairUnit(p.unit));

const SHOE_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];
const LETTER_SIZES = ['S', 'M', 'L', 'XL'];

/** Üründe beden tanımlı değilse sunulan bedenler: çiftte 36–46, diğer birimlerde S–XL */
export const defaultSizes = (unit?: string | null) => (isPairUnit(unit) ? SHOE_SIZES : LETTER_SIZES);

/** "S", "2XL", "XXL" gibi harfli bedenin sırası; harfli beden değilse null */
function letterRank(s: string): number | null {
  const m = /^(\d*)(X*)(S|M|L)$/.exec(s.trim().toUpperCase());
  if (!m) return null;
  const x = m[1] ? Number(m[1]) : m[2].length;
  if (m[3] === 'M') return m[1] || m[2] ? null : 0;
  // "2XL" = "XXL"; X'siz rakam ("2L") harfli beden sayılmaz
  if (m[1] && m[2].length !== 1) return null;
  return m[3] === 'S' ? -1 - x : 1 + x;
}

/** Beden sırası: sayılar küçükten büyüğe, harfliler S < M < L < XL; karışıksa sayılar önce */
export function compareSizes(a: string, b: string) {
  const x = letterRank(a), y = letterRank(b);
  if (x !== null && y !== null) return x - y || a.localeCompare(b, 'tr');
  if (x !== null || y !== null) return x === null ? -1 : 1;
  return a.localeCompare(b, 'tr', { numeric: true });
}

/** Çiftte "numara", diğer birimlerde "beden" */
export const sizeWord = (unit?: string | null) => (isPairUnit(unit) ? 'numara' : 'beden');
/** "Gönderdiğiniz numaraya / bedene adet yazın" */
export const sizeWordTo = (unit?: string | null) => (isPairUnit(unit) ? 'numaraya' : 'bedene');

/** Formdan gelen beden listesi: boşluk temizlenir, tekrarlar atılır, en fazla 40 beden (her biri 10 karakter) */
export function cleanSizeList(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,;\n]/) : [];
  return Array.from(new Set(list.map(x => String(x ?? '').trim().slice(0, 10)).filter(Boolean))).slice(0, 40);
}

/** Numara / beden dağılımının toplamı */
export const sumSizes = (d: unknown) =>
  Object.values(d && typeof d === 'object' ? (d as Record<string, unknown>) : {}).reduce<number>((a, v) => a + (Number(v) > 0 ? Number(v) : 0), 0);

export const hasSizes = (d: unknown) => sumSizes(d) > 0;
