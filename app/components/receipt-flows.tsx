'use client';

// Makbuz listelerinde ortak akışlar: yazdır, iptal et, (iptal edilmiş tahsilat / tediye makbuzunu) yeniden kes.
// Yeniden kesmede iptal edilen makbuzun kayıtları, tarihi ve açıklaması hazır gelir; yeni numara alınır.
import { useState, type ReactNode } from 'react';
import ReceiptModal from '@/app/components/receipt-modal';
import ReceiptCancelModal from '@/app/components/receipt-cancel-modal';
import { printReceipt } from '@/app/components/receipt-print';
import { toDateInputValue } from '@/lib/time';

export type ReceiptRowLike = {
  id: string; no: string; type: string; date: string;
  customerId?: string | null; supplierId?: string | null;
  customer?: { id: string; name: string } | null; supplier?: { id: string; name: string } | null;
  party?: any; paymentIds?: string[]; cekIds?: string[]; notes?: string | null; cancelledAt?: string | null;
};

export const canReissue = (r: ReceiptRowLike) => (r.type === 'TAHSILAT' || r.type === 'TEDIYE') && !!(r.customerId || r.supplierId);

export function useReceiptFlows(onChanged: () => void): {
  print: (r: ReceiptRowLike) => Promise<void>; printing: string | null;
  cancel: (r: ReceiptRowLike) => void; reissue: (r: ReceiptRowLike) => void; node: ReactNode;
} {
  const [printing, setPrinting] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<ReceiptRowLike | null>(null);
  const [reissuing, setReissuing] = useState<ReceiptRowLike | null>(null);

  const print = async (r: ReceiptRowLike) => {
    setPrinting(r.id);
    try { await printReceipt(r as any); } finally { setPrinting(null); }
  };

  const node = (
    <>
      {cancelling && (
        <ReceiptCancelModal receipt={cancelling} onClose={() => setCancelling(null)}
          onDone={(_, again) => {
            const r = cancelling; setCancelling(null);
            // Yeniden kesmede sayfa yenilemesi pencere kapanınca yapılır (cari sayfası yüklenirken liste kapanmasın)
            if (again) setReissuing(r); else onChanged();
          }} />
      )}
      {reissuing && (
        <ReceiptModal
          type={reissuing.type as 'TAHSILAT' | 'TEDIYE'}
          customerId={reissuing.customerId ?? undefined} supplierId={reissuing.supplierId ?? undefined}
          partyName={reissuing.customer?.name ?? reissuing.supplier?.name ?? reissuing.party?.name ?? ''}
          preselectPaymentIds={reissuing.paymentIds} preselectCekIds={reissuing.cekIds}
          initialDate={toDateInputValue(new Date(reissuing.date))} initialNotes={reissuing.notes}
          replaces={reissuing.no}
          onClose={() => { setReissuing(null); onChanged(); }} />
      )}
    </>
  );
  return { print, printing, cancel: setCancelling, reissue: setReissuing, node };
}
