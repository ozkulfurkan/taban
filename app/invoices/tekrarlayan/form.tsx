'use client';

// Tekrarlayan satışın yeni kayıt ve düzenleme ekranı: kalemler ortak belge ekranında girilir.
import { useState } from 'react';
import DocumentEditor, { type DocHeader } from '@/app/components/document-editor';
import { type DocLine, invoiceItemsPayload, lineFromInvoiceItem } from '@/lib/document-lines';
import { saveProforma } from '@/lib/document-submit';
import { EVERY_OPTIONS } from '@/lib/recurring';

export default function RecurringForm({ r, id }: { r: any; id?: string }) {
  const [name, setName] = useState<string>(r?.name ?? '');
  const [every, setEvery] = useState<number>(r?.everyMonths ?? 1);
  const [end, setEnd] = useState<string>(r?.endDate ?? '');
  const [auto, setAuto] = useState<boolean>(!!r?.autoCreate);
  const [lines] = useState(() => (r?.items ?? []).map(lineFromInvoiceItem));
  const onSubmit = async (h: DocHeader, l: DocLine[]) => {
    const res = await saveProforma(id ? 'PUT' : 'POST', `/api/recurring-sales${id ? `/${id}` : ''}`, h, invoiceItemsPayload(l),
      { name, everyMonths: every, nextDate: h.date, endDate: end || null, autoCreate: auto, ...(id ? { loadedDate: r.nextDate } : {}) });
    return res.ok ? { ok: true as const, redirect: '/invoices/tekrarlayan' } : res;
  };
  const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500 bg-white';
  const label = 'block text-xs font-medium text-ink-500 mb-1';
  return (
    <DocumentEditor kind="sale" mode={id ? 'edit' : 'new'} proforma dateLabel={id ? 'Sıradaki satış' : 'İlk satış'} title={id ? 'Tekrarlayan Satışı Düzenle' : 'Yeni Tekrarlayan Satış'} saveLabel="Kaydet"
      initialHeader={r ? { partyId: r.customerId ?? '', currency: r.currency, vatRate: String(r.vatRate ?? 0), notes: r.notes ?? '', ...(r.nextDate ? { date: r.nextDate } : {}) } : undefined}
      initialLines={lines} onSubmit={onSubmit}
      extra={
        <div className="space-y-3 border-t border-ink-100 pt-3">
          <div>
            <label className={label} htmlFor="rec-name">Ad *</label>
            <input id="rec-name" value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder="Aylık bakım, kira…" className={input} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label} htmlFor="rec-every">Tekrar</label>
              <select id="rec-every" value={every} onChange={e => setEvery(Number(e.target.value))} className={input}>
                {EVERY_OPTIONS.map(o => <option key={o.months} value={o.months}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="rec-end">Bitiş (isteğe bağlı)</label>
              <input id="rec-end" type="date" value={end} onChange={e => setEnd(e.target.value)} className={input} />
            </div>
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} data-testid="rec-auto" className="w-4 h-4 mt-0.5 rounded border-ink-300" />
            <span className="text-sm text-ink-800">Günü gelince kendiliğinden oluştur
              <span className="block text-xs text-ink-500">Kapalıyken satışı siz onaylarsınız. e-Fatura her iki durumda da kendiliğinden gönderilmez.</span></span>
          </label>
        </div>
      } />
  );
}
