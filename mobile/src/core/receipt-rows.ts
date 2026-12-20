// Mobil makbuz ekranı için saf yardımcılar (test edilebilir; expo modülü içermez).
// Web'deki app/components/receipt-pending.tsx ile aynı satır kuralı.

export type ReceiptKind = 'TAHSILAT' | 'TEDIYE' | 'CEK_IADE';
export type PendingRow = { kind: 'cek' | 'payment'; id: string; date: string; amount: number; currency: string; title: string; sub: string };

type CandidateCek = { id: string; islemTarihi: string; vadesi: string; tutar: number; currency: string; seriNo?: string | null };
type CandidatePayment = {
  id: string; date: string; amount: number; currency: string; method: string; notes?: string | null;
  originalAmount?: number | null; originalCurrency?: string | null;
};

const shortDate = (d: string) => {
  const x = new Date(d);
  return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`;
};

/** /api/receipts/candidates yanıtından, en yeni üstte, makbuzu bekleyen satırlar */
export function pendingRows(d: { cekler?: CandidateCek[]; payments?: CandidatePayment[] } | null | undefined): PendingRow[] {
  if (!d) return [];
  return [
    ...(d.cekler ?? []).map(c => ({
      kind: 'cek' as const, id: c.id, date: c.islemTarihi, amount: c.tutar, currency: c.currency,
      title: `Çek${c.seriNo ? ` No ${c.seriNo}` : ''}`, sub: `vade ${shortDate(c.vadesi)}`,
    })),
    ...(d.payments ?? []).map(p => {
      const fx = p.originalAmount != null && !!p.originalCurrency && p.originalCurrency !== p.currency;
      return {
        kind: 'payment' as const, id: p.id, date: p.date,
        amount: fx ? p.originalAmount! : p.amount, currency: fx ? p.originalCurrency! : p.currency,
        title: p.method, sub: (p.notes || '').split('|').map(x => x.trim()).filter(Boolean).join(' · '),
      };
    }),
  ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
}

/** Seçilen satırlardan makbuz isteği gövdesi */
export function issueBody(kind: 'customer' | 'supplier', partyId: string, rows: PendingRow[]) {
  return {
    type: kind === 'customer' ? 'TAHSILAT' : 'TEDIYE',
    [kind === 'customer' ? 'customerId' : 'supplierId']: partyId,
    cekIds: rows.filter(r => r.kind === 'cek').map(r => r.id),
    paymentIds: rows.filter(r => r.kind === 'payment').map(r => r.id),
  };
}

/** Paylaşım mesajı (WhatsApp / e-posta) */
export function shareMessage(r: { no: string; type: string }, partyName: string, total: string, url: string) {
  const name = r.type === 'TEDIYE' ? 'tediye makbuzu' : r.type === 'CEK_IADE' ? 'çek iade makbuzu' : 'tahsilat makbuzu';
  return `Sayın ${partyName}, ${r.no} numaralı ${name}${total ? ` (${total})` : ''} bu linkte: ${url}`;
}
