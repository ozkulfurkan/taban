// Ödeme durumu için en eskiden kapatma (saf fonksiyon; birim testli). Ayrıntı: payment-status.ts
export type PaymentState = 'paid' | 'pending' | 'overdue';
type Doc = { id: string; partyId: string; date: Date; dueDate: Date | null; total: number; isReturn: boolean };

/** Belgeleri tarih sırasıyla kredilerle kapatır (saf fonksiyon; birim testli) */
export function allocate(docs: Doc[], creditByParty: Map<string, number>, today = new Date()): Map<string, PaymentState> {
  const out = new Map<string, PaymentState>();
  const credit = new Map(creditByParty);
  // İadeler alacağa eklenir
  for (const d of docs) if (d.isReturn) credit.set(d.partyId, (credit.get(d.partyId) ?? 0) + Math.abs(d.total));
  const sorted = docs.filter(d => !d.isReturn).sort((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
  for (const d of sorted) {
    const c = credit.get(d.partyId) ?? 0;
    const amount = Math.abs(d.total);
    if (c + 0.005 >= amount) { out.set(d.id, 'paid'); credit.set(d.partyId, c - amount); continue; }
    credit.set(d.partyId, 0);
    out.set(d.id, d.dueDate && d.dueDate.getTime() < today.getTime() ? 'overdue' : 'pending');
  }
  for (const d of docs) if (d.isReturn) out.set(d.id, 'paid');
  return out;
}


export type Debit = { id: string; date: Date; dueDate: Date | null; amount: number };

/**
 * Açık borçlar ve kalan tutarları. Ödemeler en eski borcu kapattığı için bakiye, en yeni borçlarda kalır:
 * bakiye en yeniden geriye doğru dağıtılır. Kalanların toplamı her zaman bakiyeye eşittir (kuruşu kuruşuna).
 * Bakiye yoksa ya da müşteri alacaklıysa liste boştur. Sonuç en eskiden yeniye sıralıdır.
 */
export function openDebts<T extends Debit>(debits: T[], balance: number): Array<T & { remaining: number }> {
  let left = Math.round(balance * 100);
  const out: Array<T & { remaining: number }> = [];
  const sorted = debits.filter(d => Math.round(d.amount * 100) > 0)
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.id.localeCompare(a.id));
  for (const d of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, Math.round(d.amount * 100));
    out.push({ ...d, remaining: take / 100 });
    left -= take;
  }
  // Eski kayıtlardaki kuruş altı tutarlardan kalan fark en eski açık borca yazılır
  if (left > 0 && out.length) out[out.length - 1].remaining = Math.round(out[out.length - 1].remaining * 100 + left) / 100;
  return out.reverse();
}
