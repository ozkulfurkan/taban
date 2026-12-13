// Tutar alanı: yazarken Türkçe biçime çevrilir (binlik nokta, ondalık virgül), böylece
// "3.500" hep üç bin beş yüz demektir. Klavyenin ondalık tuşu nokta ise virgüle çevrilir.

const group = (digits: string) => digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function formatAmountInput(raw: string, maxDecimals = 2): string {
  let s = (raw || '').replace(/[^\d.,]/g, '');
  if (!s) return '';
  if (!s.includes(',')) {
    const dots = s.split('.').length - 1;
    // Sonda tek nokta (ondalık tuşu) ya da "3500.25" gibi yapıştırılmış ondalık → virgül
    if (s.endsWith('.') && dots === 1) s = s.slice(0, -1) + ',';
    else if (dots === 1 && /^\d+\.\d{1,2}$/.test(s)) s = s.replace('.', ',');
  }
  const comma = s.indexOf(',');
  const intPart = (comma === -1 ? s : s.slice(0, comma)).replace(/\./g, '');
  if (comma === -1) return group(intPart);
  const dec = s.slice(comma + 1).replace(/[.,]/g, '').slice(0, maxDecimals);
  return `${group(intPart) || '0'},${dec}`;
}

/**
 * Kayıtlı sayıyı alan biçimine çevirir: 0.1234 → "0,1234", 1250.5 → "1.250,5".
 * formatAmountInput(String(n)) kullanılmaz: "0.1234" içindeki nokta binlik sayılıp 1234 olur.
 */
export function amountToInput(n: number | null | undefined, maxDecimals = 2): string {
  if (n == null || !Number.isFinite(n)) return '';
  const f = 10 ** maxDecimals;
  return formatAmountInput(String(Math.round(n * f) / f).replace('.', ','), maxDecimals);
}

/** formatAmountInput çıktısını sayıya çevirir: "3.500,25" → 3500.25 */
export function parseAmountInput(s: string): number {
  if (!s) return 0;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Farklı dövizde tahsilat/ödeme (G-18): kasa tutarı, kur ve cariye kaydedilecek tutar birbirine bağlıdır.
 * Cari tutarı elle girildiyse kur ondan hesaplanır (kur = kasa / cari); girilmediyse cari = kasa / kur.
 * Web'deki tahsilat penceresiyle aynı kural.
 */
export function crossAmounts(amount: number, rate: number, recordedInput: string | null): { recorded: number; rate: number } {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (recordedInput !== null) {
    const rec = r2(parseAmountInput(recordedInput));
    return { recorded: rec, rate: amount > 0 && rec > 0 ? Math.round((amount / rec) * 10000) / 10000 : rate };
  }
  return { recorded: rate > 0 ? r2(amount / rate) : 0, rate };
}
