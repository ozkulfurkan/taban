'use client';

// Cari sayfasında makbuzlar: bu müşteri / tedarikçi için kesilen tahsilat, tediye ve çek iade makbuzları.
// Yeniden yazdırma, iptal ve (iptal edilmiş makbuzu) yeniden kesme buradan yapılır.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FileCheck, Loader2, Printer, Ban, RotateCcw } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { receiptTotals, type ReceiptLine } from '@/lib/receipt-doc';
import { useReceiptFlows, canReissue } from '@/app/components/receipt-flows';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPE_LABEL: Record<string, string> = { TAHSILAT: 'Tahsilat', TEDIYE: 'Tediye', CEK_IADE: 'Çek iade' };
const TYPE_COLOR: Record<string, string> = {
  TAHSILAT: 'bg-emerald-100 text-emerald-800', TEDIYE: 'bg-amber-100 text-amber-800', CEK_IADE: 'bg-violet-100 text-violet-800',
};
const SHOWN = 5;

export default function PartyReceipts({ customerId, supplierId, refreshKey, onChanged, showAll, emptyText }: {
  customerId?: string; supplierId?: string; refreshKey?: unknown; onChanged?: () => void;
  /** Tüm ödemeler sayfası: ilk 5 değil, tamamı */
  showAll?: boolean;
  /** Verilirse makbuz yokken kart bu metinle görünür (verilmezse gizlenir) */
  emptyText?: string;
}) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [total, setTotal] = useState(0);
  const [all, setAll] = useState(!!showAll);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ limit: all ? '200' : String(SHOWN), ...(customerId ? { customerId } : {}), ...(supplierId ? { supplierId } : {}) });
    fetch(`/api/receipts?${qs}`).then(r => r.json()).then(d => { setRows(d?.receipts ?? []); setTotal(d?.total ?? 0); })
      .catch(() => setRows([]));
  }, [customerId, supplierId, all]);
  useEffect(() => { load(); }, [load, refreshKey]);
  // İptal (çek iadesi geri alınır) ve yeniden kesme cari hareketlerini de değiştirir
  const flows = useReceiptFlows(() => { load(); onChanged?.(); });

  if (!rows || (rows.length === 0 && !emptyText)) return null;
  const listHref = `/makbuzlar?${customerId ? `customerId=${customerId}` : `supplierId=${supplierId}`}`;
  return (
    <div className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden" data-testid="party-receipts">
      <div className="px-4 py-3 border-b border-ink-100 flex items-center justify-between gap-2">
        <h3 className="font-semibold text-ink-900 text-sm flex items-center gap-2"><FileCheck className="w-4 h-4 text-brand-700" /> Makbuzlar</h3>
        <Link href={listHref} className="text-xs text-brand-700 hover:underline" data-testid="party-receipts-all">Tüm makbuzlar</Link>
      </div>
      {rows.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-400">{emptyText}</p>}
      <ul className="divide-y divide-ink-100">
        {rows.map(r => (
          <li key={r.id} className={`px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm ${r.cancelledAt ? 'text-ink-400' : ''}`} data-testid="party-receipt-row">
            <span className="font-mono text-xs">{r.no}</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TYPE_COLOR[r.type]}`}>{TYPE_LABEL[r.type]}</span>
            <span className="text-xs text-ink-500">{formatDate(r.date)}</span>
            <span className="tabular-nums font-medium">{receiptTotals(r.lines as ReceiptLine[]).map(t => `${fmt(t.amount)} ${t.currency}`).join(' + ')}</span>
            {r.cancelledAt && <span className="text-xs font-semibold text-red-600" title={r.cancelReason || ''}>İptal</span>}
            <span className="ml-auto flex flex-wrap gap-1">
              <button onClick={() => flows.print(r)} disabled={flows.printing === r.id} data-testid="party-receipt-print"
                className="inline-flex items-center gap-1 px-2 py-1 border border-ink-200 rounded-lg text-xs hover:bg-ink-50">
                {flows.printing === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />} Yazdır
              </button>
              {r.cancelledAt ? canReissue(r) && (
                <button onClick={() => flows.reissue(r)} data-testid="party-receipt-reissue"
                  className="inline-flex items-center gap-1 px-2 py-1 border border-brand-200 text-brand-700 rounded-lg text-xs hover:bg-brand-50">
                  <RotateCcw className="w-3.5 h-3.5" /> Yeniden kes
                </button>
              ) : (
                <button onClick={() => flows.cancel(r)} data-testid="party-receipt-cancel"
                  className="inline-flex items-center gap-1 px-2 py-1 border border-red-200 text-red-700 rounded-lg text-xs hover:bg-red-50">
                  <Ban className="w-3.5 h-3.5" /> İptal
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {total > rows.length && !all && (
        <button onClick={() => setAll(true)} className="w-full px-4 py-2.5 border-t border-ink-100 text-sm text-brand-700 hover:bg-ink-50 font-medium">
          Tümünü göster ({total})
        </button>
      )}
      {flows.node}
    </div>
  );
}
