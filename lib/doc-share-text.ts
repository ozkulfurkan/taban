// Kaydedilen belgenin WhatsApp metni ve PDF dosya adı
const money = (n: number, lang: string) => Math.abs(n).toLocaleString(lang === 'en' ? 'en-US' : 'tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TR: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };
export const pdfName = (no: string | null | undefined, fallback = 'belge') =>
  `${(no || fallback).replace(/[çğıöşüÇĞİÖŞÜ]/g, c => TR[c]).replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`;

/** what: "satış belgeniz" gibi, cümle içinde geçen ad */
export function docText(d: { name?: string | null; what: string; no?: string | null; total?: number; currency?: string; lang?: string; lines?: string[] }) {
  if (d.lang === 'en') {
    return `Dear ${d.name ?? 'Customer'}, please find our proforma invoice ${d.no ?? ''}${d.total != null ? ` (${money(d.total, 'en')} ${d.currency})` : ''}.`;
  }
  const head = `${d.name ? `Sayın ${d.name}, ` : ''}${d.no ? `${d.no} numaralı ` : ''}${d.what}${d.total != null ? `: ${money(d.total, 'tr')} ${d.currency}` : ''}`;
  return d.lines?.length ? `${head}\n${d.lines.map(l => `- ${l}`).join('\n')}` : head;
}
