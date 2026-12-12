// e-Belge alan doğrulamaları (istemci ve sunucu ortak; bağımlılıksız)

/** Plaka: büyük harf, boşluksuz (34ABC123) */
export function normalizePlate(v: string) {
  return v.toLocaleUpperCase('en-US').replace(/[\s-]/g, '');
}
export const isPlate = (v: string) => /^(0[1-9]|[1-7]\d|8[01])[A-Z]{1,3}\d{2,5}$/.test(v);

/** TC Kimlik No algoritma kontrolü */
export function isTckn(v: string) {
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if (((odd * 7 - even) % 10 + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}
