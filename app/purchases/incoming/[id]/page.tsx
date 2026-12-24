'use client';

// Gelen e-irsaliye detayı: irsaliye bilgileri ve kalemler. "Kaydet" mal kabul yapar: kalemler hammaddeye /
// ürüne eşlenir, stok artar. "İptal" hiçbir şey kaydetmeden İrsaliyeler sekmesine döner.
// Kaydedilmiş irsaliyede giren stok ve bağlı fatura görünür; faturaya bağlı değilse kayıt geri alınabilir.
import DepotSelect, { useDepots } from '@/app/components/depot-select';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import StickySaveBar from '@/app/components/sticky-save-bar';
import { formatDate } from '@/lib/time';
import { unitFromCode } from '@/lib/einvoice/item-match';
import { AlertTriangle, Loader2, X } from '@/app/components/icons';
import { LineMatchList, initialChoices, matchPayload, useChoices } from '../line-match';

const LIST = '/purchases/incoming?tur=irsaliye';
const fmtQty = (n: number) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

export default function IncomingDespatchPage() {
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id ?? '');
  const [view, setView] = useState<any>(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useChoices();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/einvoice/incoming/${id}/receive`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d?.error || 'İrsaliye alınamadı'); return; }
    setView(d);
    setChoices(initialChoices(d.lines ?? []));
  }, [id, setChoices]);
  useEffect(() => { if (id) void load(); }, [id, load]);

  const call = async (key: string, method: string, path: string, body?: unknown) => {
    setBusy(key); setError('');
    try {
      const r = await fetch(`/api/einvoice/incoming/${id}/${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d?.error || 'İşlem yapılamadı'); return null; }
      return d;
    } finally { setBusy(null); }
  };

  const depots = useDepots();
  const [depotId, setDepotId] = useState('');
  const save = async () => {
    const out = await call('save', 'POST', 'receive', { lines: matchPayload(view, choices), createSupplier: !view.supplier, warehouseId: depotId || null });
    if (out) router.push(LIST);
  };
  const undo = async () => {
    setConfirmUndo(false);
    if (await call('undo', 'DELETE', 'receive')) await load();
  };
  const respond = async (accept: boolean) => {
    if (await call(accept ? 'accept' : 'reject', 'POST', 'respond', accept ? { accept } : { accept, note: note.trim() })) { setRejecting(false); await load(); }
  };

  if (!view) {
    return (
      <AppShell>
        <div className="space-y-4">
          <BackLink href={LIST} label="Gelen İrsaliyeler" />
          {error
            ? <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-sm">{error}</div>
            : <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div>}
        </div>
      </AppShell>
    );
  }

  const received = !!view.stockAppliedAt;
  const canEdit = view.canManage && !received && !view.invoice && view.response !== 'REJECTED' && view.status !== 'IGNORED';
  const stockCount = view.lines.filter((l: any) => choices[l.i]?.action !== 'skip').length;
  const nameOf = (m: any) => (m?.materialId ? view.materials.find((x: any) => x.id === m.materialId)?.name : m?.productId ? view.products.find((x: any) => x.id === m.productId)?.name : null);

  return (
    <AppShell>
      <div className="space-y-4">
        <BackLink href={LIST} label="Gelen İrsaliyeler" />

        <div className="bg-white rounded-xl shadow-card border border-ink-200/80 p-4 space-y-2" data-testid="despatch-head">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="page-title font-mono">{view.documentNo}</h1>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-ink-100 text-ink-600">e-İrsaliye</span>
            {received && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800" data-testid="despatch-received">Stoğa girdi</span>}
            {view.response === 'ACCEPTED' && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Kabul edildi</span>}
            {view.response === 'REJECTED' && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">Reddedildi</span>}
            {view.status === 'IGNORED' && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-ink-100 text-ink-600">Yok sayıldı</span>}
            <a href={`/api/einvoice/incoming/${view.id}/pdf`} target="_blank" rel="noopener noreferrer" data-testid="despatch-pdf"
              className="ml-auto px-3 py-1.5 border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-sm font-medium">PDF</a>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-1 text-sm">
            <div><dt className="text-xs text-ink-400">Tarih</dt><dd className="text-ink-800">{formatDate(view.issueDate)}</dd></div>
            <div><dt className="text-xs text-ink-400">Gönderen</dt><dd className="text-ink-800">{view.senderName || '—'}{view.senderTaxId ? <span className="text-ink-400 text-xs"> · VKN/TCKN {view.senderTaxId}</span> : null}</dd></div>
            <div>
              <dt className="text-xs text-ink-400">Tedarikçi</dt>
              <dd data-testid="despatch-supplier">
                {view.supplier
                  ? <Link href={`/suppliers/${view.supplier.id}`} className="text-brand-700 font-medium underline">{view.supplier.name}</Link>
                  : <span className="text-amber-700">Kayıtlı değil — kaydedince tedarikçi açılır</span>}
              </dd>
            </div>
          </dl>
          {view.invoice && (
            <p className="text-sm bg-sky-50 border border-sky-200 text-sky-900 rounded-lg px-3 py-2" data-testid="despatch-invoice">
              <span className="font-mono">{view.invoice.documentNo}</span> faturasına bağlı
              {view.invoice.purchaseId && <> · <Link href={`/purchases/${view.invoice.purchaseId}`} className="font-medium underline">Alışa git</Link></>}
            </p>
          )}
          {received && !view.invoice && (
            <p className="text-sm text-ink-500">Fatura bekleniyor: tedarikçinin faturası gelince &quot;Alış olarak kaydet&quot; penceresinde bu irsaliyeyi seçin.</p>
          )}
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg px-3 py-2 text-sm border bg-red-50 border-red-200 text-red-700" data-testid="despatch-error">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span className="flex-1">{error}</span>
            <button onClick={() => setError('')} aria-label="Kapat"><X className="w-4 h-4" /></button>
          </div>
        )}
        {view.linesError && <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-sm">Kalemler okunamadı: {view.linesError}</div>}

        {canEdit ? (
          <div className="space-y-3" data-testid="despatch-lines-edit">
            <h2 className="section-title">Kalemler — stoğa giriş</h2>
            <DepotSelect depots={depots} value={depotId} onChange={setDepotId} label="Ürünler hangi depoya girsin?" testId="despatch-depot" className="max-w-xs" />
            <LineMatchList view={view} choices={choices} setChoices={setChoices} priceless />
            <StickySaveBar summaryLabel="Stoğa girecek" summaryValue={`${stockCount} / ${view.lines.length} kalem`}
              onSave={save} saving={busy === 'save'} disabled={!!busy || !view.lines.length}
              saveLabel={view.supplier ? 'Kaydet' : 'Tedarikçi oluştur ve kaydet'}>
              <Link href={LIST} data-testid="despatch-cancel"
                className="px-4 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">İptal</Link>
            </StickySaveBar>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" data-testid="despatch-lines">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs font-semibold text-ink-500 bg-ink-50 border-b">
                  <th className="px-4 py-2 text-center w-8">#</th>
                  <th className="px-4 py-2 text-left">Kalem</th>
                  <th className="px-4 py-2 text-right">Miktar</th>
                  {received && <th className="px-4 py-2 text-left">Stok</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {view.lines.map((l: any) => (
                  <tr key={l.i} data-testid="despatch-line">
                    <td className="px-4 py-2 text-center text-xs text-ink-400">{l.i}</td>
                    <td className="px-4 py-2"><p className="font-medium text-ink-700">{l.name}</p>{l.code && <p className="text-xs font-mono text-ink-400">{l.code}</p>}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtQty(l.qty)} {unitFromCode(l.unitCode) ?? l.unitCode ?? ''}</td>
                    {received && (
                      <td className="px-4 py-2 text-xs">
                        {!l.match || l.match.action === 'skip' ? <span className="text-ink-400">Stok dışı</span>
                          : <span className="text-emerald-800 font-medium">+{fmtQty(l.match.qtyIn ?? l.qty)} → {nameOf(l.match) ?? 'Hammadde'}</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {view.canManage && !view.response && !received && !view.invoice && (
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <span className="text-ink-500">Gönderene yanıt:</span>
            <button onClick={() => respond(true)} disabled={!!busy} data-testid="despatch-accept"
              className="px-3 py-1.5 border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-lg font-medium">Kabul</button>
            <button onClick={() => setRejecting(r => !r)} data-testid="despatch-reject"
              className="px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-lg font-medium">Reddet</button>
          </div>
        )}
        {view.canManage && !view.response && received && (
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <span className="text-ink-500">Gönderene yanıt:</span>
            <button onClick={() => respond(true)} disabled={!!busy} data-testid="despatch-accept"
              className="px-3 py-1.5 border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-lg font-medium">Kabul</button>
          </div>
        )}
        {rejecting && (
          <div className="bg-white border border-ink-200 rounded-xl p-3 space-y-2">
            <label htmlFor="despatch-reject-note" className="text-sm text-ink-600 block">Red gerekçesi (gönderene iletilir) — ör. mal teslim alınmadı, eksik geldi</label>
            <textarea id="despatch-reject-note" value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} data-testid="despatch-reject-note"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setRejecting(false)} className="px-3 py-1.5 text-sm border border-ink-200 rounded-lg">Vazgeç</button>
              <button onClick={() => respond(false)} disabled={!note.trim() || !!busy} data-testid="despatch-reject-yes"
                className="px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium disabled:opacity-50">Reddet</button>
            </div>
          </div>
        )}

        {view.canManage && received && !view.invoice && (
          <div className="flex justify-end">
            <button onClick={() => setConfirmUndo(true)} disabled={!!busy} data-testid="despatch-undo"
              className="px-3 py-1.5 text-sm border border-red-200 text-red-700 hover:bg-red-50 rounded-lg font-medium">Kaydı geri al</button>
          </div>
        )}
      </div>

      {confirmUndo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmUndo(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <h3 className="font-semibold text-ink-800">Kayıt geri alınsın mı?</h3>
            <p className="text-sm text-ink-600">Bu irsaliyeyle giren stok düşülür ve irsaliye yeniden bekleyenlere döner.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmUndo(false)} className="px-4 py-2 text-sm border border-ink-200 rounded-lg">Vazgeç</button>
              <button onClick={undo} data-testid="despatch-undo-yes" className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium">Geri al</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
