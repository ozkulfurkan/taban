'use client';

// Makbuz listelerinde ortak akışlar: yazdır, paylaş ve sil. Silinen makbuz listelerden kalkar; kayıtları yeniden
// "makbuz bekleyen" listesine düşer. Çek iade makbuzu silinince iade geri alınır (çek ve ödeme geri gelir).
import { useState, type ReactNode } from 'react';
import { AlertTriangle, Loader2 } from '@/app/components/icons';
import { printReceipt } from '@/app/components/receipt-print';
import { ReceiptShareModal } from '@/app/components/receipt-share';

export type ReceiptRowLike = {
  id: string; no: string; type: string; date: string;
  customerId?: string | null; supplierId?: string | null;
  customer?: { id: string; name: string } | null; supplier?: { id: string; name: string } | null;
  party?: any; paymentIds?: string[]; cekIds?: string[]; notes?: string | null; cancelledAt?: string | null;
};

export function useReceiptFlows(onChanged: () => void): {
  print: (r: ReceiptRowLike) => Promise<void>; printing: string | null;
  remove: (r: ReceiptRowLike) => void; share: (r: ReceiptRowLike) => void; node: ReactNode;
} {
  const [printing, setPrinting] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ReceiptRowLike | null>(null);
  const [sharing, setSharing] = useState<ReceiptRowLike | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const print = async (r: ReceiptRowLike) => {
    setPrinting(r.id);
    try { await printReceipt(r as any); } finally { setPrinting(null); }
  };

  const confirm = async () => {
    if (!removing) return;
    setBusy(true); setError('');
    const res = await fetch(`/api/receipts/${removing.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete' }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(d?.error || 'Makbuz silinemedi'); return; }
    setRemoving(null);
    onChanged();
  };

  const close = () => { if (!busy) { setRemoving(null); setError(''); } };
  const removeNode = removing && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={close} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80" role="dialog" aria-label="Makbuzu sil">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <div>
            <h3 className="font-semibold text-ink-800 mb-1">{removing.no} silinsin mi?</h3>
            <p className="text-sm text-ink-600">
              {removing.type === 'CEK_IADE'
                ? 'Çek iadesi geri alınır: çekler ve silinen ödemeler eski haline döner.'
                : 'Makbuz listeden kalkar; kayıtları yeniden makbuz kesilebilir hale gelir.'}
            </p>
          </div>
        </div>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <div className="flex gap-3">
          <button onClick={close} className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">Vazgeç</button>
          <button onClick={confirm} disabled={busy} data-testid="receipt-delete-confirm"
            className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Sil
          </button>
        </div>
      </div>
    </div>
  );
  const node = (
    <>
      {removeNode}
      {sharing && <ReceiptShareModal receipt={sharing} onClose={() => setSharing(null)} />}
    </>
  );
  return { print, printing, remove: setRemoving, share: setSharing, node };
}
