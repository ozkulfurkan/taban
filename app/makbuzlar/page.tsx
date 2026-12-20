'use client';

// Makbuzlar: kesilen tahsilat, tediye ve çek iade makbuzları. Makbuz düzenlenmez; yeniden yazdırılır ya da silinir.
// Silinen makbuz listede görünmez, kayıtları yeniden makbuz kesilebilir hale gelir; çek iade makbuzu silinince iade geri alınır.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import { Pager } from '@/app/components/pager';
import { FileCheck, Loader2, Printer, Search, Share2, Trash2 } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { RECEIPT_TITLE, type ReceiptLine, type ReceiptTypeKey, receiptTotals } from '@/lib/receipt-doc';
import { useReceiptFlows } from '@/app/components/receipt-flows';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPE_LABEL: Record<ReceiptTypeKey, string> = { TAHSILAT: 'Tahsilat', TEDIYE: 'Tediye', CEK_IADE: 'Çek iade' };
const TYPE_COLOR: Record<ReceiptTypeKey, string> = {
  TAHSILAT: 'bg-emerald-100 text-emerald-800', TEDIYE: 'bg-amber-100 text-amber-800', CEK_IADE: 'bg-violet-100 text-violet-800',
};
const input = 'px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';

export default function ReceiptsPage() {
  // Cari sayfasından "Tüm makbuzlar": yalnız o müşterinin / tedarikçinin makbuzları
  const sp = useSearchParams();
  const customerId = sp?.get('customerId') || '';
  const supplierId = customerId ? '' : sp?.get('supplierId') || '';
  const [partyName, setPartyName] = useState('');
  const [data, setData] = useState<{ receipts: any[]; total: number; pages: number } | null>(null);
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [qLive, setQLive] = useState('');

  useEffect(() => { const h = setTimeout(() => { setQ(qLive); setPage(1); }, 300); return () => clearTimeout(h); }, [qLive]);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (type) qs.set('type', type);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    if (q) qs.set('q', q);
    if (customerId) qs.set('customerId', customerId);
    if (supplierId) qs.set('supplierId', supplierId);
    fetch(`/api/receipts?${qs}`).then(r => r.json()).then(setData).catch(() => setData({ receipts: [], total: 0, pages: 1 }));
  }, [page, type, from, to, q, customerId, supplierId]);
  useEffect(() => { load(); }, [load]);
  // Cari adı: makbuzdaki cari bilgisinden, makbuz yoksa cari kaydından
  useEffect(() => {
    if (!customerId && !supplierId) { setPartyName(''); return; }
    const url = customerId ? `/api/customers/${customerId}` : `/api/suppliers/${supplierId}`;
    fetch(url).then(r => r.json()).then(d => setPartyName(d?.name || '')).catch(() => {});
  }, [customerId, supplierId]);

  const flows = useReceiptFlows(load);

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="page-title flex items-center gap-2"><FileCheck className="w-6 h-6" /> Makbuzlar</h1>
          <p className="text-ink-500 text-sm">Tahsilat, tediye ve çek iade makbuzları. Makbuzlar müşteri, tedarikçi ve Çek Portföyü ekranlarından kesilir.</p>
        </div>

        {(customerId || supplierId) && (
          <div className="flex flex-wrap items-center gap-3 bg-brand-50 border border-brand-200 rounded-xl px-4 py-2.5" data-testid="party-filter">
            <Link href={customerId ? `/customers/${customerId}` : `/suppliers/${supplierId}`} data-testid="back-to-party"
              className="flex items-center gap-1 px-3 py-1 bg-white border border-brand-200 hover:bg-brand-100 text-brand-800 rounded-lg text-xs font-medium transition-colors">
              ← {customerId ? 'Müşteri' : 'Tedarikçi'} sayfasına dön
            </Link>
            <span className="text-sm text-brand-900 font-medium">{customerId ? 'Müşteri' : 'Tedarikçi'}: {partyName}</span>
            <Link href="/makbuzlar" className="ml-auto flex items-center gap-1 px-3 py-1 bg-brand-100 hover:bg-brand-200 text-brand-800 rounded-lg text-xs font-medium transition-colors">
              ✕ Tüm makbuzlar
            </Link>
          </div>
        )}

        <div className="flex flex-wrap gap-2 items-end">
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={qLive} onChange={e => setQLive(e.target.value)} placeholder="Makbuz no ya da cari ara" aria-label="Ara" className={`${input} w-full pl-9`} />
          </div>
          <select value={type} onChange={e => { setType(e.target.value); setPage(1); }} aria-label="Tür" className={input}>
            <option value="">Tüm türler</option>
            {(Object.keys(TYPE_LABEL) as ReceiptTypeKey[]).map(k => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}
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
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.receipts.map(r => {
                    const party = r.customer ?? r.supplier;
                    const href = r.customer ? `/customers/${r.customer.id}` : r.supplier ? `/suppliers/${r.supplier.id}` : null;
                    return (
                      <tr key={r.id} data-testid="receipt-row">
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{r.no}</td>
                        <td className="px-3 py-2"><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${TYPE_COLOR[r.type as ReceiptTypeKey]}`}>{TYPE_LABEL[r.type as ReceiptTypeKey]}</span></td>
                        <td className="px-3 py-2 max-w-[16rem] truncate">{href ? <Link href={href} className="hover:underline">{party?.name ?? r.party?.name}</Link> : r.party?.name}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.date)}</td>
                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                          {receiptTotals(r.lines as ReceiptLine[]).map(t => `${fmt(t.amount)} ${t.currency}`).join(' + ')}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-right">
                          <button onClick={() => flows.print(r)} disabled={flows.printing === r.id} title={`${RECEIPT_TITLE[r.type as ReceiptTypeKey]} yazdır`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-ink-200 rounded-lg text-xs hover:bg-ink-50" data-testid="receipt-print">
                            {flows.printing === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />} Yazdır
                          </button>
                          <button onClick={() => flows.share(r)} className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 border border-ink-200 rounded-lg text-xs hover:bg-ink-50" data-testid="receipt-share">
                            <Share2 className="w-3.5 h-3.5" /> Paylaş
                          </button>
                          <button onClick={() => flows.remove(r)} className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 rounded-lg text-xs hover:bg-red-50" data-testid="receipt-delete">
                            <Trash2 className="w-3.5 h-3.5" /> Sil
                          </button>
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
      {flows.node}
    </AppShell>
  );
}
