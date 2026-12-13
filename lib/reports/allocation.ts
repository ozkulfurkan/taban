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

