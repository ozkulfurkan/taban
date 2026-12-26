'use client';

// Sevk fişi detayı: yeniden yazdır, hesaba işlenmediyse (eksik fiyatları girip) cari hesaba işle
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import SavedStrip from '@/app/components/saved-strip';
import { docText } from '@/lib/doc-share-text';
import BackLink from '@/app/components/back-link';
import { CheckCircle, Loader2, Truck, AlertTriangle, Edit2, Trash2, Send } from '@/app/components/icons';
import { DispatchPreview } from '@/app/components/dispatch-preview';
import { formatQty } from '@/lib/order-units';
import PrintMenu from '@/app/components/print-menu';
import DocMailButton from '@/app/components/doc-mail-button';
import EDespatchCard, { GIB_DESPATCH_DELETE_CONFIRM, despatchLocked } from '@/app/sevkiyat/edespatch-card';
import { leftTexts, qtyTotalText } from '@/lib/dispatch-print-html';

const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Detail() {
  const params = useParams();
  const sp = useSearchParams();
  const router = useRouter();
  const id = String(params?.id ?? '');
  const [d, setD] = useState<any>(null);
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(sp.get('uyari') ? { ok: false, text: `Fiş kaydedildi ama hesaba işlenemedi: ${sp.get('uyari')}` } : sp.get('duzenlendi') ? { ok: true, text: 'Sevk fişi güncellendi.' } : null);
  const [justSaved, setJustSaved] = useState(sp.get('yeni') === '1');
  // C-2: yeni kaydedilen fişte önizleme kendiliğinden açılır
  const [preview, setPreview] = useState(sp.get('yazdir') === '1');
  const load = useCallback(() => { fetch(`/api/dispatches/${id}`).then(r => r.json()).then(setD).catch(() => setD({ error: true })); }, [id]);
  useEffect(() => { load(); }, [load]);

  const post = async (thenInvoice = false) => {
    setBusy(true); setMsg(null);
    const body = { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v.replace(',', '.'))])) };
    const r = await fetch(`/api/dispatches/${id}/post`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    // G-37: e-İrsaliyesi gönderilmiş fiş tek adımda cariye işlenip satışın e-Fatura gönderimine geçer
    if (r.ok && thenInvoice && j.invoice?.id) { router.push(`/invoices/${j.invoice.id}?ebelge=1`); return; }
    setMsg(r.ok ? { ok: true, text: `Cari hesaba işlendi: ${j.invoice?.invoiceNo}` } : { ok: false, text: j.error || 'Hesaba işlenemedi' });
    load();
  };

  const remove = async () => {
    const warn = d.invoice
      ? `${d.no} silinecek. Bağlı satış (${d.invoice.invoiceNo}) cari hesaptan silinir, stok geri eklenir ve sipariş sevkiyatı geri alınır. Emin misiniz?`
      : `${d.no} silinecek ve sipariş sevkiyatı geri alınacak. Emin misiniz?`;
    const gib = despatchLocked(d.edocument);
    if (!window.confirm(gib ? `${GIB_DESPATCH_DELETE_CONFIRM}\n\n${warn}` : warn)) return;
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/dispatches/${id}${gib ? '?gibDeleted=1' : ''}`, { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) router.replace('/sevkiyat'); else setMsg({ ok: false, text: j.error || 'Fiş silinemedi' });
  };

  if (!d) return <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div>;
  if (d.error) return <p className="text-ink-500">Sevk fişi bulunamadı.</p>;
  const locked = despatchLocked(d.edocument);
  const ePdf = d.edocument && !['QUEUED', 'ERROR', 'PORTAL_DELETED'].includes(d.edocument.status) ? `/api/einvoice/${d.edocument.id}/pdf` : null;
  const orders = Array.from(new Map((d.shipments ?? []).map((s: any) => [s.orderId, s.order?.orderNo])).entries()) as Array<[string, string]>;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <BackLink href="/sevkiyat" label="Sevkiyat" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="page-title flex items-center gap-2"><Truck className="w-6 h-6 text-brand-700" /> {d.no}</h1>
          <div className="flex flex-wrap gap-2">
            {(d.canPrice || !d.invoice) && <>
              {!locked && !d.fromInvoice && <Link href={`/sevkiyat/${id}/duzenle`} data-testid="sv-edit" className="inline-flex items-center gap-2 px-4 py-2 border border-ink-200 bg-white hover:bg-ink-50 rounded-lg text-sm font-medium"><Edit2 className="w-4 h-4" /> Düzenle</Link>}
              <button type="button" onClick={() => void remove()} disabled={busy} data-testid="sv-delete" className="inline-flex items-center gap-2 px-4 py-2 border border-red-200 bg-white hover:bg-red-50 text-red-700 rounded-lg text-sm font-medium disabled:opacity-60"><Trash2 className="w-4 h-4" /> Sil</button>
            </>}
            <PrintMenu onPrint={() => setPreview(true)} eLabel="e-İrsaliye yazdır" eHref={ePdf} testId="sv-print" align="right"
              className="inline-flex items-center gap-2 px-4 py-2 border border-ink-200 bg-white hover:bg-ink-50 rounded-lg text-sm font-medium" />
            {ePdf && <DocMailButton endpoint={`/api/dispatches/${id}/mail`} testId="despatch-email" email={d.customer?.email}
              editHref={d.customerId ? `/customers/${d.customerId}` : undefined} what={`${d.edocument?.documentNo ?? d.no} numaralı e-İrsaliye`}
              className="inline-flex items-center gap-2 px-4 py-2 border border-ink-200 bg-white hover:bg-ink-50 rounded-lg text-sm font-medium" />}
          </div>
        </div>
      </div>
      {justSaved && (
        <SavedStrip testId="dispatch-saved" title="Sevk fişi kaydedildi." detail={`${d.no} · ${qtyTotalText(d.lines ?? [])}`} onClose={() => setJustSaved(false)} onPrint={() => setPreview(true)}
          share={{ phone: d.customer?.phone, text: docText({ name: d.customer?.name, what: 'sevkiyatınız', no: d.no, lines: (d.lines ?? []).map((l: any) => `${[l.code, l.name, l.color].filter(Boolean).join(' ')}: ${formatQty(l.qty, l.unit)}`) }) }}
          actions={[{ label: 'Yeni sevk fişi', icon: <Truck className="w-4 h-4" />, testId: 'dispatch-saved-new', href: '/sevkiyat/yeni', primary: true }]} />
      )}
      {msg && <div role="status" className={`rounded-lg px-3 py-2.5 text-sm flex items-start gap-2 ${msg.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
        {msg.ok ? <CheckCircle className="w-4 h-4 mt-0.5" /> : <AlertTriangle className="w-4 h-4 mt-0.5" />}{msg.text}</div>}

      <section className="bg-white rounded-xl border border-ink-200/80 shadow-card p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        <div><p className="text-xs text-ink-400">Müşteri</p><p className="font-semibold">{d.customer?.name}</p></div>
        <div><p className="text-xs text-ink-400">Tarih</p><p>{new Date(d.date).toLocaleDateString('tr-TR')}</p></div>
        <div><p className="text-xs text-ink-400">Taşıyıcı / plaka / şoför</p><p>{[d.carrier, d.vehiclePlate, d.driverName].filter(Boolean).join(' · ') || '—'}</p></div>
        <div><p className="text-xs text-ink-400">Durum</p>
          {d.invoice ? <Link href={`/invoices/${d.invoice.id}`} className="font-semibold text-emerald-700 hover:underline" data-testid="sv-invoice">Hesaba işlendi · {d.invoice.invoiceNo}</Link>
            : <p className="font-semibold text-amber-700" data-testid="sv-draft">Hesaba işlenmedi</p>}</div>
        {orders.length > 0 && <div className="col-span-2 md:col-span-4"><p className="text-xs text-ink-400">Siparişler</p>
          <p>{orders.map(([oid, no]) => <Link key={oid} href={`/orders/${oid}`} className="mr-3 text-brand-700 hover:underline">{no}</Link>)}</p></div>}
        {d.notes && <div className="col-span-2 md:col-span-4"><p className="text-xs text-ink-400">Not</p><p>{d.notes}</p></div>}
      </section>

      <section className="bg-white rounded-xl border border-ink-200/80 shadow-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-xs text-ink-500"><tr><th className="px-2 sm:px-4 py-2 text-left">Ürün</th><th className="px-2 sm:px-4 py-2 text-right">Miktar</th>
            {d.canPrice && <><th className="px-2 sm:px-4 py-2 text-right">Birim fiyat</th><th className="px-2 sm:px-4 py-2 text-right">Tutar</th></>}</tr></thead>
          <tbody className="divide-y divide-ink-100">
            {d.lines.map((l: any, i: number) => (
              <tr key={i}>
                <td className="px-2 sm:px-4 py-2"><b className="text-brand-700 mr-1">{l.code}</b>{l.name}{l.color && <span className="text-ink-500" data-testid="sv-line-color"> · {l.color}</span>}{l.invoiced && <span className="block text-[11px] text-ink-400">Sipariş daha önce satışa çevrildi</span>}</td>
                <td className="px-2 sm:px-4 py-2 text-right whitespace-nowrap">{formatQty(l.qty, l.unit)}</td>
                {d.canPrice && <>
                  <td className="px-2 sm:px-4 py-2 text-right">{l.unitPrice != null ? money(l.unitPrice)
                    : !d.invoice ? <input value={prices[i] ?? ''} onChange={e => setPrices(p => ({ ...p, [i]: e.target.value }))} inputMode="decimal" placeholder="Fiyat girin" data-testid="sv-missing-price"
                      className="w-20 sm:w-28 px-2 py-1 border border-red-400 bg-red-50 rounded text-right" /> : '—'}</td>
                  <td className="px-2 sm:px-4 py-2 text-right">{l.unitPrice != null ? money(l.unitPrice * l.qty) : '—'}</td>
                </>}
              </tr>
            ))}
          </tbody>
          {d.canPrice && d.total != null && <tfoot><tr className="font-semibold"><td className="px-2 sm:px-4 py-2" colSpan={2}>Genel toplam (KDV %{d.vatRate} dahil)</td><td className="px-2 sm:px-4 py-2 text-right whitespace-nowrap" colSpan={2}>{money(d.total)} {d.currency}</td></tr></tfoot>}
        </table>
      </section>

      {/* C-1: fişin toplamı ve siparişlerde kalan (fişe de basılır) */}
      <section className="bg-white rounded-xl border border-ink-200/80 shadow-card p-4 space-y-1" data-testid="sv-summary">
        <p className="text-2xl font-bold text-ink-900" data-testid="sv-total-qty">Toplam {qtyTotalText(d.lines ?? [])}</p>
        {leftTexts(d.left).length > 0 && <p className="text-sm text-ink-700" data-testid="sv-left">Siparişte kalan: {leftTexts(d.left).join(' · ')}</p>}
      </section>

      <EDespatchCard dispatchId={id} onChange={load}
        onSendInvoice={d.invoice
          ? (d.invoice.edocument ? undefined : () => router.push(`/invoices/${d.invoice.id}?ebelge=1`))
          : (d.canPrice && d.status !== 'CANCELLED' ? () => void post(true) : undefined)} />

      {!d.invoice && d.status !== 'CANCELLED' && (d.canPrice ? (
        <div className="flex flex-wrap gap-2">
          {locked && (
            <button type="button" onClick={() => void post(true)} disabled={busy} data-testid="sv-post-einvoice"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Cari hesaba işle ve e-Fatura gönder
            </button>
          )}
          <button type="button" data-submit onClick={() => void post()} disabled={busy} data-testid="sv-post-now"
            className={`inline-flex items-center gap-2 px-5 py-2.5 disabled:opacity-60 rounded-lg text-sm font-semibold ${locked ? 'border border-emerald-300 text-emerald-700 hover:bg-emerald-50' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Cari hesaba işle
          </button>
        </div>
      ) : <p className="text-sm text-ink-500">Bu fiş hesaba işlenmedi. Fiyat yetkisi olan bir yönetici fişi açıp &quot;Cari hesaba işle&quot; diyebilir.</p>)}
      {d.invoice && locked && !d.fromInvoice && !d.invoice.edocument && (
        <Link href={`/invoices/${d.invoice.id}?ebelge=1`} data-testid="sv-send-einvoice"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-semibold">
          <Send className="w-4 h-4" /> Satışın e-Faturasını gönder
        </Link>
      )}
      {preview && <DispatchPreview id={id} onClose={() => { setPreview(false); if (sp.get('yazdir')) router.replace(`/sevkiyat/${id}`); }} />}
    </div>
  );
}

export default function Page() {
  return <AppShell><Suspense fallback={null}><Detail /></Suspense></AppShell>;
}
