'use client';

// Makbuzu bekleyen kayıtlar: carinin henüz makbuz kesilmemiş tahsilat / ödemeleri ve (müşteride) çekleri.
// Satırdan "Makbuz kes" o kayıt seçili açılır; "Makbuz kes" (başlıkta) tüm bekleyenler seçili açılır.
import { useCallback, useEffect, useState } from 'react';
import { Clock, Printer } from '@/app/components/icons';
import ReceiptModal from '@/app/components/receipt-modal';
import { formatDate } from '@/lib/time';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Row = { kind: 'cek' | 'payment'; id: string; date: string; amount: number; currency: string; title: string; sub: string };

export default function ReceiptPending({ customerId, supplierId, partyName, from, to, refreshKey, onIssued }: {
  customerId?: string; supplierId?: string; partyName: string;
  from?: string; to?: string; refreshKey?: unknown; onIssued: () => void;
}) {
  const type = customerId ? 'TAHSILAT' : 'TEDIYE';
  const [rows, setRows] = useState<Row[] | null>(null);
  const [issuing, setIssuing] = useState<{ cekIds: string[]; paymentIds: string[] } | null>(null);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ type, ...(customerId ? { customerId } : {}), ...(supplierId ? { supplierId } : {}) });
    fetch(`/api/receipts/candidates?${qs}`).then(r => r.json()).then(d => {
      const list: Row[] = [
        ...(d.cekler ?? []).map((c: any) => ({
          kind: 'cek' as const, id: c.id, date: c.islemTarihi, amount: c.tutar, currency: c.currency,
          title: `Çek${c.seriNo ? ` No ${c.seriNo}` : ''}`, sub: `vade ${formatDate(c.vadesi)}`,
        })),
        ...(d.payments ?? []).map((p: any) => {
          const fx = p.originalAmount != null && p.originalCurrency && p.originalCurrency !== p.currency;
          return {
            kind: 'payment' as const, id: p.id, date: p.date, amount: fx ? p.originalAmount : p.amount, currency: fx ? p.originalCurrency : p.currency,
            title: p.method, sub: (p.notes || '').split('|').map((x: string) => x.trim()).filter(Boolean).join(' · '),
          };
        }),
      ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
      setRows(list);
    }).catch(() => setRows([]));
  }, [type, customerId, supplierId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  // Tarih süzgeci gün bazında (yyyy-mm-dd karşılaştırması)
  const day = (d: string) => new Date(d).toLocaleDateString('sv-SE');
  const shown = (rows ?? []).filter(r => (!from || day(r.date) >= from) && (!to || day(r.date) <= to));
  const pick = (list: Row[]) => setIssuing({ cekIds: list.filter(r => r.kind === 'cek').map(r => r.id), paymentIds: list.filter(r => r.kind === 'payment').map(r => r.id) });

  return (
    <div className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden" data-testid="receipt-pending">
      <div className="px-4 py-3 border-b border-ink-100 flex items-center justify-between gap-2">
        <h3 className="font-semibold text-ink-900 text-sm flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-600" /> Makbuzu bekleyenler {rows && <span className="text-ink-400 font-normal">({shown.length})</span>}
        </h3>
        {shown.length > 1 && (
          <button onClick={() => pick(shown)} data-testid="pending-issue-all"
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-medium">
            <Printer className="w-3.5 h-3.5" /> Tümü için makbuz kes
          </button>
        )}
      </div>
      {!rows ? (
        <p className="px-4 py-6 text-center text-sm text-ink-400">Yükleniyor…</p>
      ) : shown.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-ink-400">Makbuzu bekleyen kayıt yok</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {shown.map(r => (
            <li key={`${r.kind}:${r.id}`} className="px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm" data-testid="pending-row">
              <span className="text-xs text-ink-500 whitespace-nowrap">{formatDate(r.date)}</span>
              <span className="font-medium">{r.title}</span>
              {r.sub && <span className="text-xs text-ink-400 min-w-0 break-words">{r.sub}</span>}
              <span className="tabular-nums font-semibold ml-auto whitespace-nowrap">{fmt(r.amount)} {r.currency}</span>
              <button onClick={() => pick([r])} data-testid="pending-issue"
                className="inline-flex items-center gap-1 px-2 py-1 border border-brand-200 text-brand-700 rounded-lg text-xs hover:bg-brand-50">
                <Printer className="w-3.5 h-3.5" /> Makbuz kes
              </button>
            </li>
          ))}
        </ul>
      )}
      {issuing && (
        <ReceiptModal type={type} customerId={customerId} supplierId={supplierId} partyName={partyName}
          preselectCekIds={issuing.cekIds} preselectPaymentIds={issuing.paymentIds}
          onClose={() => setIssuing(null)} onDone={() => { load(); onIssued(); }} />
      )}
    </div>
  );
}
