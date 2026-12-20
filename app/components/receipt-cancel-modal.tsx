'use client';

// Makbuz iptali. Makbuz silinmez; "İPTAL" olarak işaretlenir, numara boşa düşmez.
// Tahsilat / tediye: "İptal et ve yeniden kes" aynı kayıtlarla yeni numaralı makbuz penceresini açar.
// Çek iade: iade geri alınır (borç fişleri silinir, çekler iade öncesi yerine döner).
import { useState } from 'react';
import { Loader2 } from '@/app/components/icons';

const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';

export type CancelledReceipt = { id: string; no: string; type: string; restoredCekIds?: string[]; removedFis?: number };

export default function ReceiptCancelModal({ receipt, onClose, onDone }: {
  receipt: { id: string; no: string; type: string; customerId?: string | null; supplierId?: string | null };
  onClose: () => void;
  /** reissue: kullanıcı "İptal et ve yeniden kes" dedi */
  onDone: (res: CancelledReceipt, reissue: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState<null | 'cancel' | 'reissue'>(null);
  const [error, setError] = useState('');
  const isReturn = receipt.type === 'CEK_IADE';
  const canReissue = !isReturn && !!(receipt.customerId || receipt.supplierId);

  const save = async (reissue: boolean) => {
    setSaving(reissue ? 'reissue' : 'cancel'); setError('');
    const res = await fetch(`/api/receipts/${receipt.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', reason }) });
    const d = await res.json().catch(() => ({}));
    setSaving(null);
    if (!res.ok) { setError(d?.error || 'İptal edilemedi'); return; }
    onDone(d, reissue);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Makbuzu iptal et">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3 border border-ink-200/80">
        <h2 className="font-semibold text-ink-900">{receipt.no} makbuzunu iptal et</h2>
        <p className="text-sm text-ink-600">
          Makbuz silinmez; &ldquo;İPTAL&rdquo; olarak işaretlenir ve numara boşa düşmez.
          {isReturn
            ? ' Çek iadesi de geri alınır: cariye yazılan borç fişleri silinir, çekler iade öncesi yerine (portföy / tedarikçi) döner. Yeniden iade için Çek Portföyü\'nü kullanın.'
            : ' Makbuzdaki tahsilat / ödeme ve çekler yerinde kalır; düzeltip aynı kayıtlarla yeniden makbuz kesebilirsiniz.'}
        </p>
        <label className="block text-xs font-medium text-ink-500" htmlFor="rc-reason">İptal nedeni *</label>
        <input id="rc-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} autoFocus className={input} data-testid="receipt-cancel-reason" />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2.5 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          <button onClick={() => save(false)} disabled={!!saving || !reason.trim()} data-submit data-testid="receipt-cancel-confirm"
            className="flex-1 py-2.5 px-3 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
            {saving === 'cancel' && <Loader2 className="w-4 h-4 animate-spin" />} İptal et
          </button>
          {canReissue && (
            <button onClick={() => save(true)} disabled={!!saving || !reason.trim()} data-submit data-testid="receipt-cancel-reissue"
              className="w-full py-2.5 px-3 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
              {saving === 'reissue' && <Loader2 className="w-4 h-4 animate-spin" />} İptal et ve yeniden kes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
