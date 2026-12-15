// Tutarı yazıyla yazar (e-belge açıklamasının ilk satırı): "YALNIZ DörtYüzSeksenDörtBinOnSekizTL,DoksanSekizKr."
// Kelimeler bitişik, her biri büyük harfle başlar. "BirYüz" / "BirBin" yazılmaz; "BirMilyon" yazılır.
import { round2 } from '@/lib/money';

const ONES = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'];
const TENS = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'];
const SCALES = ['', 'Bin', 'Milyon', 'Milyar', 'Trilyon', 'Katrilyon'];

/** 0–999 */
function hundreds(n: number): string {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), o = n % 10;
  return (h ? (h > 1 ? ONES[h] : '') + 'Yüz' : '') + TENS[t] + ONES[o];
}

/** Tam sayıyı yazıya çevirir (0 → "Sıfır") */
export function numberToTurkishWords(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (n === 0) return 'Sıfır';
  const parts: string[] = [];
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) {
    const g = n % 1000;
    if (!g) continue;
    // "BirBin" değil "Bin"
    parts.unshift((i === 1 && g === 1 ? '' : hundreds(g)) + SCALES[i]);
  }
  return parts.join('');
}

/** "YALNIZ <lira>TL,<kuruş>Kr." — kuruş yoksa "YALNIZ <lira>TL."; dövizde para kodu ve Cent */
export function amountInWords(amount: number, currency = 'TRY'): string {
  const cents = Math.round(round2(Math.abs(amount)) * 100);
  const whole = Math.floor(cents / 100), frac = cents % 100;
  const [unit, sub] = !currency || currency === 'TRY' ? ['TL', 'Kr'] : [currency, 'Cent'];
  return `YALNIZ ${numberToTurkishWords(whole)}${unit}${frac ? `,${numberToTurkishWords(frac)}${sub}` : ''}.`;
}
