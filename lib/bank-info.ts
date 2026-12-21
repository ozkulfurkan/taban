// Firma banka bilgileri: Ayarlar'da [{ bankName, iban, accountName }] JSON'u olarak saklanır.
// Faturanın notlarında ve çıktılarda okunur satırlara çevrilir (ham JSON basılmaz).

export type BankAccount = { bankName?: string | null; iban?: string | null; accountName?: string | null };

/** IBAN'ı 4'erli gruplar: TR150020… → TR15 0020 … */
export function formatIban(iban: string) {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  return s.replace(/(.{4})/g, '$1 ').trim();
}

/** Kayıtlı banka bilgisi → hesap listesi (bozuk ya da düz metinse boş) */
export function parseBankInfo(raw: string | null | undefined): BankAccount[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(b => b && typeof b === 'object') : [];
  } catch { return []; }
}

/** Her hesap için bir satır: "Banka: X · IBAN: TR.. · Alıcı: Y". JSON değilse eski düz metin aynen döner. */
export function bankInfoLines(raw: string | null | undefined): string[] {
  const text = (raw || '').trim();
  if (!text) return [];
  if (!text.startsWith('[') && !text.startsWith('{')) return [text];
  let list: BankAccount[];
  try {
    const v = JSON.parse(text);
    list = Array.isArray(v) ? v : [v];
  } catch { return [text]; }
  return list
    .map(b => [
      b?.bankName?.trim() ? `Banka: ${b.bankName.trim()}` : '',
      b?.iban?.trim() ? `IBAN: ${formatIban(b.iban)}` : '',
      b?.accountName?.trim() ? `Alıcı: ${b.accountName.trim()}` : '',
    ].filter(Boolean).join(' · '))
    .filter(Boolean);
}
