'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import DocumentEditor, { type DocHeader } from '@/app/components/document-editor';
import { Loader2 } from '@/app/components/icons';
import { type DocLine, invoiceItemsPayload, lineFromInvoiceItem } from '@/lib/document-lines';
import { saveProforma } from '@/lib/document-submit';
import { toDateInputValue } from '@/lib/time';
import { ProformaFields, ProformaNote, useProformaForm } from '../../fields';

export default function EditProformaPage() {
  const id = String(useParams()?.id ?? '');
  const [p, setP] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch(`/api/proformas/${id}`).then(r => r.json()).then(d => {
      if (!d?.id) setError(d?.error || 'Proforma bulunamadı');
      else if (d.invoiceId) setError('Bu proforma satışa çevrildi; değiştirilemez.');
      else setP(d);
    }).catch(() => setError('Proforma yüklenemedi'));
  }, [id]);
  return <AppShell>{p ? <EditForm p={p} /> : error ? <p className="text-center py-16 text-ink-500">{error}</p> : <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>}</AppShell>;
}

function EditForm({ p }: { p: any }) {
  const form = useProformaForm(p);
  const [initialLines] = useState(() => (p.items ?? []).map(lineFromInvoiceItem));
  const onSubmit = async (h: DocHeader, lines: DocLine[]) => {
    const r = await saveProforma('PUT', `/api/proformas/${p.id}`, h, invoiceItemsPayload(lines), form.payload());
    return r.ok ? { ok: true as const, redirect: `/invoices/proforma/${p.id}` } : r;
  };
  return (
    <DocumentEditor kind="sale" mode="edit" proforma title={`Proformayı Düzenle — ${p.no}`} saveLabel="Değişiklikleri Kaydet"
      initialHeader={{ partyId: p.customerId, date: toDateInputValue(p.date), currency: p.currency, vatRate: String(p.vatRate ?? 0), notes: p.notes ?? '' }}
      initialLines={initialLines} top={<ProformaNote />} extra={<ProformaFields form={form} />} onSubmit={onSubmit} />
  );
}
