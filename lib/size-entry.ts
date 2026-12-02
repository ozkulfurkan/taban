// G-27 B-1/B-6: sevkiyatta numara kutuları. Boş kutu = o numara gönderilmez (eskiden "kalanın tamamı" sayılırdı
// ve yalnız birkaç numara yazan kullanıcı farkında olmadan hepsini gönderiyordu).

/** Kutudaki değer: pozitif tam sayı, aksi halde 0 */
export const sizeCount = (v: string | undefined) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

/** Numara kutularının toplamı: boş kutu 0 sayılır */
export function sizeTotal(rs: Record<string, number>, sv: Record<string, string>) {
  return Object.keys(rs).reduce((a, k) => a + sizeCount(sv[k]), 0);
}
/** Gönderilecek dağılım: boş kutu = 0 */
export function sizeSend(rs: Record<string, number>, sv: Record<string, string>) {
  return Object.fromEntries(Object.keys(rs).map(k => [k, sizeCount(sv[k])]));
}
/** "Kalanın hepsi": her numaraya kalanı yazar */
export function sizeAll(rs: Record<string, number>) {
  return Object.fromEntries(Object.entries(rs).filter(([, r]) => r > 0).map(([k, r]) => [k, String(r)]));
}
/** Bir numarada kalanın çok üstü (iki katı ve en az 10 fazlası): büyük olasılıkla yazım hatası */
export const sizeBig = (rem: number, v: number) => v > Math.max(2 * rem, rem + 10);
export const sizeTooMuch = (rs: Record<string, number>, sv: Record<string, string>) => Object.keys(rs).some(k => sizeBig(rs[k], sizeCount(sv[k])));
