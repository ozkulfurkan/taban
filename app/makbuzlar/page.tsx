'use client';

// Makbuzlar: kesilen tahsilat, tediye ve çek iade makbuzları. Makbuz silinmez ve düzenlenmez;
// yeniden yazdırılır ya da nedeni yazılarak iptal edilir (iptal edilen makbuz "İPTAL" damgasıyla basılır).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import { Pager } from '@/app/components/pager';
import { FileCheck, Loader2, Printer, Ban, Search } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { RECEIPT_TITLE, type ReceiptLine, type ReceiptTypeKey, receiptTotals } from '@/lib/receipt-doc';
import { printReceipt } from '@/app/components/receipt-print';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPE_LABEL: Record<ReceiptTypeKey, string> = { TAHSILAT: 'Tahsilat', TEDIYE: 'Tediye', CEK_IADE: 'Çek iade' };
const TYPE_COLOR: Record<ReceiptTypeKey, string> = {
  TAHSILAT: 'bg-emerald-100 text-emerald-800', TEDIYE: 'bg-amber-100 text-amber-800', CEK_IADE: 'bg-violet-100 text-violet-800',
};
const input = 'px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';

export default function ReceiptsPage() {
  const [data, setData] = useState<{ receipts: any[]; total: number; pages: number } | null>(null);
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [cancel, setCancel] = useState<any | null>(null);

  useEffect(() => { const h = setTimeout(() => { setQ(qLive); setPage(1); }, 300); return () => clearTimeout(h); }, [qLive]);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (type) qs.set('type', type);
    if (status) qs.set('status', status);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    if (q) qs.set('q', q);
    fetch(`/api/receipts?${qs}`).then(r => r.json()).then(setData).catch(() => setData({ receipts: [], total: 0, pages: 1 }));
  }, [page, type, status, from, to, q]);
  useEffect(() => { load(); }, [load]);

  const print = async (r: any) => {
    setBusy(r.id);
    try { await printReceipt(r); } finally { setBusy(null); }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="page-title flex items-center gap-2"><FileCheck className="w-6 h-6" /> Makbuzlar</h1>
          <p className="text-ink-500 text-sm">Tahsilat, tediye ve çek iade makbuzları. Makbuzlar müşteri, tedarikçi ve Çek Portföyü ekranlarından kesilir.</p>
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={qLive} onChange={e => setQLive(e.target.value)} placeholder="Makbuz no ya da cari ara" aria-label="Ara" className={`${input} w-full pl-9`} />
          </div>
          <select value={type} onChange={e => { setType(e.target.value); setPage(1); }} aria-label="Tür" className={input}>
            <option value="">Tüm türler</option>
            {(Object.keys(TYPE_LABEL) as ReceiptTypeKey[]).map(k => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}
          </select>
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} aria-label="Durum" className={input}>
            <option value="">Tümü</option>
            <option value="active">Geçerli</option>
            <option value="cancelled">İptal</option>
          </select>
          <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} aria-label="Başlangıç" className={input} />
          <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} aria-label="Bitiş" className={input} />
        </div>

        <div className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden">
          {!data ? (
            <p className="p-6 text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor…</p>
          ) : data.receipts.length === 0 ? (
            <p className="p-6 text-sm text-ink-500">Makbuz yok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="receipts-table">
                <thead className="bg-ink-50 text-ink-500 text-xs">
                  <tr>
                    <th className="px-3 py-2 text-left">No</th>
                    <th className="px-3 py-2 text-left">Tür</th>
                    <th className="px-3 py-2 text-left">Cari</th>
                    <th className="px-3 py-2 text-left">Tarih</th>
                    <th className="px-3 py-2 text-right">Tutar</th>
                    <th className="px-3 py-2 text-left">Durum</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.receipts.map(r => {
                    const party = r.customer ?? r.supplier;
                    const href = r.customer ? `/customers/${r.customer.id}` : r.supplier ? `/suppliers/${r.supplier.id}` : null;
                    return (
                      <tr key={r.id} className={r.cancelledAt ? 'text-ink-400' : ''} data-testid="receipt-row">
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{r.no}</td>
                        <td className="px-3 py-2"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TYPE_COLOR[r.type as ReceiptTypeKey]}`}>{TYPE_LABEL[r.type as ReceiptTypeKey]}</span></td>
                        <td className="px-3 py-2 max-w-[16rem] truncate">{href ? <Link href={href} className="hover:underline">{party?.name ?? r.party?.name}</Link> : r.party?.name}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.date)}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                          {receiptTotals(r.lines as ReceiptLine[]).map(t => `${fmt(t.amount)} ${t.currency}`).join(' + ')}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {r.cancelledAt
                            ? <span className="text-xs font-semibold text-red-600" title={r.cancelReason || ''}>İptal ({formatDate(r.cancelledAt)})</span>
                            : <span className="text-xs text-emerald-700">Geçerli</span>}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-right">
                          <button onClick={() => print(r)} disabled={busy === r.id} title={`${RECEIPT_TITLE[r.type as ReceiptTypeKey]} yazdır`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-ink-200 rounded-lg text-xs hover:bg-ink-50" data-testid="receipt-print">
                            {busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />} Yazdır
                          </button>
                          {!r.cancelledAt && (
                            <button onClick={() => setCancel(r)} className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg text-xs hover:bg-red-50" data-testid="receipt-cancel">
                              <Ban className="w-3.5 h-3.5" /> İptal
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {data && data.pages > 1 && <Pager page={page} totalPages={data.pages} total={data.total} onChange={setPage} />}
      </div>
      {cancel && <CancelModal receipt={cancel} onClose={() => setCancel(null)} onDone={load} />}
    </AppShell>
  );
}

function CancelModal({ receipt, onClose, onDone }: { receipt: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setSaving(true); setError('');
    const res = await fetch(`/api/receipts/${receipt.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', reason }) });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setError(d?.error || 'İptal edilemedi'); return; }
    onDone(); onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Makbuzu iptal et">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3 border border-ink-200/80">
        <h2 className="font-semibold text-ink-900">{receipt.no} makbuzunu iptal et</h2>
        <p className="text-sm text-ink-600">
          Makbuz silinmez; &ldquo;İPTAL&rdquo; olarak işaretlenir ve numara boşa düşmez. Makbuza bağlı ödeme ve çekler yeniden düzenlenebilir hale gelir.
          {receipt.type === 'CEK_IADE' && ' Çek iadesi kendiliğinden geri alınmaz; gerekirse çekin durumunu ve borç fişini ayrıca düzeltin.'}
        </p>
        <label className="block text-xs font-medium text-ink-500" htmlFor="rc-reason">İptal nedeni *</label>
        <input id="rc-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} autoFocus className={`${input} w-full`} />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="px-4 py-2.5 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          <button onClick={save} disabled={saving || !reason.trim()} data-submit
            className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} İptal et
          </button>
        </div>
      </div>
    </div>
  );
}
