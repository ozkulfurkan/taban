'use client';

// Numune detayı: alıcı, kalemler, gönderim bilgisi, durum işlemleri, geri bildirim, siparişe / müşteriye çevirme.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { AlertTriangle, Loader2, Pencil, ShoppingCart, Trash2, UserPlus } from '@/app/components/icons';
import { editableItems, isReturnOverdue, transition, type SampleAction } from '@/lib/sample-rules';
import { formatDate, toDateInputValue } from '@/lib/time';
import SampleForm, { formFromSample } from '../sample-form';
import { StatusBadge, qtyText, sizesText } from '../shared';

const ACTIONS: Array<{ action: SampleAction; label: string; tone: 'primary' | 'secondary' | 'danger' }> = [
  { action: 'prepare', label: 'Hazırlanıyor', tone: 'secondary' },
  { action: 'send', label: 'Gönderildi', tone: 'primary' },
  { action: 'approve', label: 'Beğenildi', tone: 'secondary' },
  { action: 'reject', label: 'Beğenilmedi', tone: 'secondary' },
  { action: 'return', label: 'Geri geldi', tone: 'secondary' },
  { action: 'order', label: 'Siparişe döndü (siparişsiz işaretle)', tone: 'secondary' },
  { action: 'cancel', label: 'İptal et', tone: 'danger' },
  { action: 'reopen', label: 'Yeniden aç', tone: 'secondary' },
];

export default function SampleDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { data: session } = useSession();
  const user = session?.user as any;
  const material = user?.companyType === 'MATERIAL_SUPPLIER';
  const canWrite = user?.role !== 'VIEWER';
  const canDelete = canWrite && user?.role !== 'EDITOR';
  const [s, setS] = useState<any>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [meta, setMeta] = useState({ carrier: '', trackingNo: '', feedback: '', sentAt: '' });

  const load = useCallback(async () => {
    const r = await fetch(`/api/samples/${params.id}`);
    if (!r.ok) { setNotFound(true); return; }
    const d = await r.json();
    setS(d);
    setMeta({ carrier: d.carrier ?? '', trackingNo: d.trackingNo ?? '', feedback: d.feedback ?? '', sentAt: toDateInputValue(new Date()) });
  }, [params.id]);

  useEffect(() => {
    load();
    const e = new URLSearchParams(window.location.search).get('sendError');
    if (e) setError(`Numune kaydedildi ama gönderilemedi: ${e}`);
  }, [load]);

  const post = async (url: string, body: any, method = 'POST') => {
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'İşlem yapılamadı'); return null; }
      return d;
    } finally { setBusy(false); }
  };

  const act = async (action: SampleAction) => {
    if (action === 'cancel' && !confirm('Numune iptal edilsin mi? Stoktan düşüldüyse geri eklenir.')) return;
    const body: any = { action };
    if (action === 'send') Object.assign(body, { sentAt: meta.sentAt, carrier: meta.carrier, trackingNo: meta.trackingNo });
    if (action === 'approve' || action === 'reject') body.feedback = meta.feedback;
    const d = await post(`/api/samples/${params.id}/status`, body);
    if (d) { await load(); setMsg('Kaydedildi'); }
  };

  const saveMeta = async () => {
    const d = await post(`/api/samples/${params.id}`, { carrier: meta.carrier, trackingNo: meta.trackingNo, feedback: meta.feedback }, 'PUT');
    if (d) { await load(); setMsg('Kaydedildi'); }
  };

  const convert = async () => {
    const name = prompt('Müşteri adı', s.prospectName ?? '');
    if (!name?.trim()) return;
    const d = await post(`/api/samples/${params.id}/convert-customer`, { name: name.trim() });
    if (d) { await load(); setMsg('Aday müşteriye çevrildi'); }
  };

  const remove = async () => {
    if (!confirm(`${s.no} silinsin mi?`)) return;
    const d = await post(`/api/samples/${params.id}`, {}, 'DELETE');
    if (d) router.push('/samples');
  };

  const saveEdit = async (body: any) => {
    const d = await post(`/api/samples/${params.id}`, body, 'PUT');
    if (d) { setEditing(false); await load(); setMsg('Kaydedildi'); }
  };

  if (notFound) {
    return <AppShell><div className="space-y-3"><BackLink href="/samples" label="Numuneler" /><p className="text-ink-600" data-testid="sample-not-found">Numune bulunamadı.</p></div></AppShell>;
  }
  if (!s) return <AppShell><div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div></AppShell>;

  const allowed = ACTIONS.filter(a => transition(s, a.action).ok);
  const total = s.items.reduce((a: number, i: any) => a + i.quantity, 0);
  const unit = s.items[0]?.unit ?? (material ? 'kg' : 'çift');
  const overdue = isReturnOverdue(s);
  const btn = { primary: 'btn-primary', secondary: 'btn-secondary', danger: 'btn-danger' };

  if (editing) {
    return (
      <AppShell>
        <div className="space-y-4 max-w-5xl">
          <BackLink href={`/samples/${s.id}`} label={s.no} />
          <h1 className="page-title">{s.no} düzenle</h1>
          <SampleForm initial={formFromSample(s)} material={material} busy={busy} error={error} submitLabel="Kaydet" onSubmit={saveEdit} />
          <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Vazgeç</button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-4 max-w-6xl">
        <BackLink href="/samples" label="Numuneler" />
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="page-title" data-testid="sample-no">{s.no}</h1>
          <StatusBadge status={s.status} />
          {s.charged && <span className="badge-neutral">Ücretli</span>}
          {overdue && <span className="badge-danger"><AlertTriangle className="w-3 h-3" /> İade gecikti</span>}
          <div className="ml-auto flex gap-2">
            {canWrite && editableItems(s.status) && <button type="button" className="btn-secondary" onClick={() => setEditing(true)} data-testid="sample-edit"><Pencil className="w-4 h-4" /> Düzenle</button>}
            {canDelete && !s.stockDeducted && !s.invoiceId && <button type="button" className="btn-danger" onClick={remove} disabled={busy} data-testid="sample-delete"><Trash2 className="w-4 h-4" /> Sil</button>}
          </div>
        </div>

        {error && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700" role="alert" data-testid="sample-error">{error}</p>}
        {msg && <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800" data-testid="sample-msg">{msg}</p>}

        <div className="grid gap-4 lg:grid-cols-3">
          <section className="card p-4 space-y-2">
            <h2 className="section-title">Alıcı</h2>
            {s.customer ? (
              <Link href={`/customers/${s.customer.id}`} className="font-semibold text-brand-700 hover:underline" data-testid="sample-customer">{s.customer.name}</Link>
            ) : (
              <>
                <p className="font-semibold text-ink-900" data-testid="sample-customer">{s.prospectName} <span className="badge-warning ml-1">Aday</span></p>
                {(s.prospectPhone || s.prospectCity) && <p className="text-sm text-ink-600">{[s.prospectPhone, s.prospectCity].filter(Boolean).join(' · ')}</p>}
                {canWrite && <button type="button" className="btn-secondary" onClick={convert} disabled={busy} data-testid="sample-convert"><UserPlus className="w-4 h-4" /> Müşteriye çevir</button>}
              </>
            )}
          </section>
          <section className="card p-4 space-y-1 text-sm">
            <h2 className="section-title mb-1">Tarihler</h2>
            <p>Talep: <b>{formatDate(s.requestedAt)}</b></p>
            <p>Gönderim: <b data-testid="sample-sent-at">{s.sentAt ? formatDate(s.sentAt) : '—'}</b></p>
            {s.returnExpected && <p>İade beklenen: <b>{s.dueBackAt ? formatDate(s.dueBackAt) : '—'}</b>{s.returnedAt && <> · Geri geldi: <b>{formatDate(s.returnedAt)}</b></>}</p>}
            {s.feedbackAt && <p>Geri bildirim: <b>{formatDate(s.feedbackAt)}</b></p>}
          </section>
          <section className="card p-4 space-y-1 text-sm">
            <h2 className="section-title mb-1">Stok ve cari</h2>
            <p data-testid="sample-stock-state">{s.charged ? 'Stok faturayla düşer' : s.stockDeducted ? 'Stoktan düşüldü' : s.deductStock ? 'Gönderilince stoktan düşülecek' : 'Stok etkilenmez'}</p>
            {s.invoice && <p>Fatura: <Link href={`/invoices/${s.invoice.id}`} className="text-brand-700 hover:underline" data-testid="sample-invoice">{s.invoice.invoiceNo}</Link></p>}
            {s.order && <p>Sipariş: <Link href={`/orders/${s.order.id}`} className="text-brand-700 hover:underline" data-testid="sample-order">{s.order.orderNo}</Link></p>}
            {s.notes && <p className="text-ink-600 whitespace-pre-line">{s.notes}</p>}
          </section>
        </div>

        <section className="card overflow-x-auto">
          <table className="table-base" data-testid="sample-items">
            <thead><tr><th>Ürün</th>{!material && <th>Renk</th>}{!material && <th>Numaralar</th>}<th className="text-right">Miktar</th>{s.charged && <th className="text-right">Birim fiyat</th>}<th className="text-right">Birim maliyet</th></tr></thead>
            <tbody>
              {s.items.map((i: any) => (
                <tr key={i.id}>
                  <td>{i.productId ? <Link href={`/products/${i.productId}`} className="text-brand-700 hover:underline">{i.description}</Link> : i.description}</td>
                  {!material && <td>{i.color ?? '—'}</td>}
                  {!material && <td className="text-ink-600">{sizesText(i.sizes) || '—'}</td>}
                  <td className="text-right whitespace-nowrap">{qtyText(i.quantity, i.unit)}</td>
                  {s.charged && <td className="text-right">{i.unitPrice?.toLocaleString('tr-TR') ?? '—'}</td>}
                  <td className="text-right">{i.unitCost?.toLocaleString('tr-TR') ?? '—'}</td>
                </tr>
              ))}
              <tr><td className="font-semibold" colSpan={material ? 1 : 3}>Toplam</td><td className="text-right font-semibold" data-testid="sample-detail-total">{qtyText(Math.round(total * 1000) / 1000, unit)}</td>{s.charged && <td />}<td /></tr>
            </tbody>
          </table>
        </section>

        {canWrite && (
          <section className="card p-4 space-y-3">
            <h2 className="section-title">Gönderim ve geri bildirim</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {transition(s, 'send').ok && (
                <label className="text-xs text-ink-500">Gönderim tarihi
                  <input type="date" className="input mt-1" value={meta.sentAt} onChange={e => setMeta(m => ({ ...m, sentAt: e.target.value }))} data-testid="sample-sent-date" />
                </label>
              )}
              <label className="text-xs text-ink-500">Kargo firması
                <input className="input mt-1" value={meta.carrier} onChange={e => setMeta(m => ({ ...m, carrier: e.target.value }))} data-testid="sample-carrier" />
              </label>
              <label className="text-xs text-ink-500">Takip no
                <input className="input mt-1" value={meta.trackingNo} onChange={e => setMeta(m => ({ ...m, trackingNo: e.target.value }))} data-testid="sample-tracking" />
              </label>
            </div>
            <label className="block text-xs text-ink-500">Müşterinin geri bildirimi
              <textarea className="input mt-1" rows={2} value={meta.feedback} onChange={e => setMeta(m => ({ ...m, feedback: e.target.value }))} data-testid="sample-feedback" />
            </label>
            <div className="flex gap-2 flex-wrap">
              {allowed.map(a => (
                <button key={a.action} type="button" className={btn[a.tone]} disabled={busy} onClick={() => act(a.action)} data-testid={`sample-act-${a.action}`}>{a.label}</button>
              ))}
              {s.customerId && transition(s, 'order').ok && (
                <Link href={`/orders/new?sample=${s.id}`} className="btn-primary" data-testid="sample-to-order"><ShoppingCart className="w-4 h-4" /> Siparişe çevir</Link>
              )}
              <button type="button" className="btn-ghost" disabled={busy} onClick={saveMeta} data-testid="sample-save-meta">Bilgileri kaydet</button>
            </div>
            {!s.customerId && transition(s, 'order').ok && <p className="text-xs text-ink-500">Sipariş açmak için önce adayı müşteriye çevirin.</p>}
          </section>
        )}
      </div>
    </AppShell>
  );
}
