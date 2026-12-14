'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from '@/app/components/icons';
import AppShell from '@/app/components/app-shell';
import DocumentEditor, { type DocHeader } from '@/app/components/document-editor';
import { type DocLine, invoiceItemsPayload, lineFromInvoiceItem } from '@/lib/document-lines';
import { saveInvoice, localDateParts } from '@/lib/document-submit';
import EInvoiceTypeFields, { useEInvoiceTax } from '@/app/invoices/einvoice-type';
import type { EInvoiceTax } from '@/lib/einvoice/codes';

// Satış ve iade faturası düzenleme: yeni kayıtla aynı ekran.
export default function EditInvoicePage() {
  const params = useParams();
  const id = String(params?.id ?? '');
  const [invoice, setInvoice] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/invoices/${id}`).then(r => r.json()).then(d => {
      if (d?.id) setInvoice(d); else setError(d?.error || 'Fatura bulunamadı');
    }).catch(() => setError('Fatura yüklenemedi'));
  }, [id]);

  if (!invoice) {
    return (
      <AppShell>
        {error ? <p className="text-center py-16 text-ink-500">{error}</p>
          : <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>}
      </AppShell>
    );
  }

  const isReturn = !!invoice.isReturn;
  const at = localDateParts(invoice.date);
  const header: Partial<DocHeader> = {
    partyId: invoice.customerId,
    invoiceNo: invoice.invoiceNo ?? '',
    date: at.date,
    time: at.time,
    dueDate: localDateParts(invoice.dueDate).date,
    irsaliyeNo: invoice.irsaliyeNo ?? '',
    sevkTarihi: localDateParts(invoice.sevkTarihi).date,
    currency: invoice.currency,
    vatRate: String(invoice.vatRate ?? 0),
    notes: invoice.notes ?? '',
  };

  return <AppShell><EditForm id={id} invoice={invoice} isReturn={isReturn} header={header} /></AppShell>;
}

function EditForm({ id, invoice, isReturn, header }: { id: string; invoice: any; isReturn: boolean; header: Partial<DocHeader> }) {
  const et = useEInvoiceTax(invoice as Partial<EInvoiceTax>);
  // Tür alanları: e-Fatura kullanan firmada (ya da tür zaten seçilmişse) satışta gösterilir
  const [einvoice, setEinvoice] = useState(invoice.einvoiceType && invoice.einvoiceType !== 'SATIS' || invoice.einvoiceScenario === 'TICARI');
  useEffect(() => {
    fetch('/api/einvoice/status').then(r => (r.ok ? r.json() : null)).then(d => { if (d?.configured) setEinvoice(true); }).catch(() => {});
  }, []);
  const showTax = einvoice && !isReturn;

  const onSubmit = async (h: DocHeader, lines: DocLine[]) => {
    const r = await saveInvoice('PUT', `/api/invoices/${id}`, h, invoiceItemsPayload(lines), showTax ? et.payload() : {});
    return r.ok ? { ok: true as const, redirect: `/invoices/${id}` } : r;
  };

  return (
    <DocumentEditor
      kind={isReturn ? 'return' : 'sale'} mode="edit"
      title={`${isReturn ? 'İadeyi Düzenle' : 'Satışı Düzenle'} — ${invoice.invoiceNo}`}
      saveLabel="Değişiklikleri Kaydet"
      initialHeader={header}
      initialLines={(invoice.items ?? []).map(lineFromInvoiceItem)}
      extra={showTax ? (
        <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3 space-y-2">
          <p className="text-sm font-medium text-ink-800">e-Fatura türü</p>
          <EInvoiceTypeFields tax={et.tax} setTax={et.setTax} firmNotes={et.firmNotes} />
        </div>
      ) : undefined}
      taxAdjust={showTax ? et.adjust : { zeroVat: false, withholdingRate: invoice.withholdingRate ?? null }}
      onSubmit={onSubmit}
    />
  );
}
