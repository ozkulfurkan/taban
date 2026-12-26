'use client';

import { shownLine } from '@/lib/pack';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import SavedStrip, { useJustSaved } from '@/app/components/saved-strip';
import { docText, pdfName } from '@/lib/doc-share-text';
import BackLink from '@/app/components/back-link';
import DocMailButton from '@/app/components/doc-mail-button';
import Modal from '@/app/components/modal';
import { ArrowRight, FileDown, Loader2, Pencil, Plus, Trash2 } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { formatQty } from '@/lib/order-units';
import { proformaSizes, type ProformaItem } from '@/lib/proforma';
import ProformaBadge from '../state-badge';
import { ProformaNote } from '../fields';

const money = (n: number, max = 2) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: max });

export default function ProformaDetailPage() {
  const id = String(useParams()?.id ?? '');
  const router = useRouter();
  const [p, setP] = useState<any>(null);
  const [justSaved, closeSaved] = useJustSaved();
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/proformas/${id}`).then(r => r.json()).then(d => (d?.id ? setP(d) : setError(d?.error || 'Proforma bulunamadı'))).catch(() => setError('Proforma yüklenemedi'));
  }, [id]);

  const remove = async () => {
    setBusy(true);
    const r = await fetch(`/api/proformas/${id}`, { method: 'DELETE' }).catch(() => null);
    if (r?.ok) { router.replace('/invoices/proforma'); return; }
    const d = await r?.json().catch(() => null);
    setBusy(false); setAsking(false); setError(d?.error || 'Proforma silinemedi');
  };

  if (!p) return <AppShell>{error ? <p className="text-center py-16 text-ink-500">{error}</p> : <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>}</AppShell>;

  const items = (p.items as ProformaItem[]).map(shownLine);
  const hasDisc = items.some(i => i.discount > 0);
  const btn = 'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium';
  const soft = `${btn} bg-ink-100 hover:bg-ink-200 text-ink-700`;
  return (
    <AppShell>
      <div className="space-y-4">
        {justSaved && (
          <SavedStrip testId="proforma-saved" onClose={closeSaved} title="Proforma kaydedildi." detail={`${p.no} · ${money(p.total)} ${p.currency}`}
            onPrint={() => window.open(`/api/proformas/${p.id}/pdf?lang=${p.language}`, '_blank', 'noopener')}
            share={{ pdfUrl: `/api/proformas/${p.id}/pdf?lang=${p.language}`, fileName: pdfName(p.no), phone: p.customer?.phone, text: docText({ name: p.customer?.name, what: 'proforma faturanız', no: p.no, total: p.total, currency: p.currency, lang: p.language }) }}
            actions={[{ label: 'Yeni proforma', icon: <Plus className="w-4 h-4" />, testId: 'proforma-saved-new', href: `/invoices/new?customerId=${p.customerId}&proforma=1`, primary: true }]} />
        )}
        <BackLink href={`/customers/${p.customerId}`} prefix="Müşteri" label={p.customer?.name ?? ''} />
        {error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title">{p.no}</h1><ProformaBadge p={p} />
        </div>
        <div className="flex flex-wrap gap-2">
          {p.invoice ? (
            <Link href={`/invoices/${p.invoice.id}`} className={`${btn} bg-emerald-600 hover:bg-emerald-700 text-white`} data-testid="proforma-sale">{p.invoice.invoiceNo} satışını aç <ArrowRight className="w-4 h-4" /></Link>
          ) : (
            <Link href={`/invoices/new?proformaId=${p.id}`} className={`${btn} bg-brand-700 hover:bg-brand-800 text-white`} data-testid="proforma-convert">Satışa çevir <ArrowRight className="w-4 h-4" /></Link>
          )}
          {(p.language === 'en' ? ['en', 'tr'] : ['tr', 'en']).map(l => (
            <a key={l} href={`/api/proformas/${p.id}/pdf?lang=${l}`} target="_blank" rel="noopener noreferrer" className={soft} data-testid={`proforma-pdf-${l}`}><FileDown className="w-4 h-4" /> {l === 'en' ? 'İngilizce PDF' : 'Türkçe PDF'}</a>
          ))}
          <DocMailButton endpoint={`/api/proformas/${p.id}/mail`} testId="proforma-email" label="E-postala" email={p.customer?.email} editHref={`/customers/${p.customerId}`}
            what={`${p.no} numaralı proforma (${p.language === 'en' ? 'İngilizce' : 'Türkçe'})`} className={soft} />
          {!p.invoice && (<>
            <Link href={`/invoices/proforma/${p.id}/edit`} className={soft} data-testid="proforma-edit"><Pencil className="w-4 h-4" /> Düzenle</Link>
            <button onClick={() => setAsking(true)} className={`${btn} bg-white hover:bg-red-50 text-red-600 border border-red-200`} data-testid="proforma-delete"><Trash2 className="w-4 h-4" /> Sil</button>
          </>)}
        </div>
        {!p.invoice && <ProformaNote />}

        <div className="bg-white rounded-xl shadow-card border border-ink-200 overflow-hidden">
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-4 text-sm border-b border-ink-100">
            {([['Tarih', formatDate(p.date)], ['Geçerlilik', p.validUntil ? formatDate(p.validUntil) : '—'], ['Ödeme şekli', p.paymentTerms || '—'], ['Teslim şartı', p.deliveryTerms || '—']] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-ink-500">{k}</dt><dd className="font-medium text-ink-800">{v}</dd></div>
            ))}
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-ink-500 border-b border-ink-100">
                <th className="text-left font-medium px-4 py-2">Ürün</th><th className="text-right font-medium px-2 py-2">Miktar</th><th className="text-right font-medium px-2 py-2">Birim fiyat</th>{hasDisc && <th className="text-right font-medium px-2 py-2">İskonto</th>}<th className="text-right font-medium px-4 py-2">Tutar</th>
              </tr></thead>
              <tbody className="divide-y divide-ink-100">
                {items.map((i, k) => (
                  <tr key={k}>
                    <td className="px-4 py-2.5"><p className="font-medium text-ink-800">{i.description}</p><p className="text-xs text-ink-500">{[i.code, proformaSizes(i.sizes), i.notes].filter(Boolean).join(' · ')}</p></td>
                    <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{formatQty(i.quantity, i.unit)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{money(i.unitPrice, 4)}</td>
                    {hasDisc && <td className="px-2 py-2.5 text-right tabular-nums">{i.discount > 0 ? `%${i.discount.toLocaleString('tr-TR')}` : '—'}</td>}
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(i.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap justify-between gap-4 p-4 border-t border-ink-100">
            <p className="text-sm text-ink-600 whitespace-pre-line max-w-lg">{p.notes}</p>
            <div className="ml-auto w-full sm:w-72 space-y-1.5 text-sm">
              {p.vatRate > 0 && (<>
                <div className="flex justify-between text-ink-600"><span>Ara toplam</span><span className="tabular-nums">{money(p.subtotal)} {p.currency}</span></div>
                <div className="flex justify-between text-ink-600"><span>KDV %{p.vatRate.toLocaleString('tr-TR')}</span><span className="tabular-nums">{money(p.vatAmount)} {p.currency}</span></div>
              </>)}
              <div className="flex justify-between items-baseline bg-brand-700 text-white rounded-lg px-3 py-2 font-bold"><span className="text-xs">Genel toplam</span><span className="tabular-nums text-base" data-testid="proforma-total">{money(p.total)} {p.currency}</span></div>
            </div>
          </div>
        </div>
      </div>
      <Modal isOpen={asking} onClose={() => { if (!busy) setAsking(false); }} title="Proforma silinsin mi?">
          <div className="space-y-4">
            <p className="text-sm text-ink-600">{p.no} kalıcı olarak silinir. Bakiye ve stok etkilenmez.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setAsking(false)} disabled={busy} className={soft}>Vazgeç</button>
              <button onClick={remove} disabled={busy} className={`${btn} bg-red-600 hover:bg-red-700 text-white disabled:opacity-60`} data-testid="proforma-delete-yes">Sil</button>
            </div>
          </div>
      </Modal>
    </AppShell>
  );
}
