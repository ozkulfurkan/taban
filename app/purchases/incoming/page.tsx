'use client';

// Gelen e-Belgeler: firmaya kesilen e-faturalar ve e-irsaliyeler entegratörden (n11faturam ya da Uyumsoft) çekilir.
// Faturalar alış olarak kaydedilir (cari); irsaliyeler kendi sayfasında kaydedilir (mal kabul: stok girer).
// Faturayı kaydederken o tedarikçinin bağlanmamış irsaliyesi varsa irsaliye seçme penceresi açılır.
// Gönderen VKN kayıtlı değilse "Tedarikçi oluştur" faturanın dövizinde tedarikçi açıp alışı oraya kaydeder.
// Ticari faturaya kabul/red yanıtı verilebilir.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { formatDate } from '@/lib/time';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCw, X, AlertTriangle } from '@/app/components/icons';
import { DespatchLinkModal } from './despatch-link';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Kind = 'EFATURA' | 'EIRSALIYE';
type Doc = {
  id: string; kind: Kind; uuid: string; documentNo: string; issueDate: string; senderTaxId: string | null; senderName: string | null;
  currency: string; payable: number; taxTotal: number; profile: string | null; typeCode: string | null;
  status: 'NEW' | 'LINKED' | 'IGNORED'; response: string | null; matchedAt: string | null;
  purchase: { id: string; invoiceNo: string | null; total: number; currency: string; supplier: { id: string; name: string } | null } | null;
  /** Bekleyende gönderen VKN ile kayıtlı tedarikçi */
  supplier: { id: string; name: string; currency: string } | null;
  /** Bekleyen faturada: aynı gönderenin faturaya bağlanmamış irsaliye sayısı */
  openDespatches?: number;
  /** İrsaliye: mal kabul anı ve bağlandığı fatura */
  stockAppliedAt?: string | null;
  invoiceDoc?: { id: string; documentNo: string; purchaseId: string | null } | null;
};

const DESPATCH_TABS: Array<{ key: Doc['status']; label: string }> = [
  { key: 'NEW', label: 'Bekleyen' },
  { key: 'LINKED', label: 'Kaydedilen' },
  { key: 'IGNORED', label: 'Yok sayılan' },
];
const TABS: Array<{ key: Doc['status']; label: string }> = [
  { key: 'NEW', label: 'Bekleyen' },
  { key: 'LINKED', label: 'Alışa bağlı' },
  { key: 'IGNORED', label: 'Yok sayılan' },
];

export default function IncomingInvoicesPage() {
  const [kind, setKind] = useState<Kind>('EFATURA');
  // ?tur=irsaliye ile doğrudan irsaliye sekmesi
  useEffect(() => { if (new URLSearchParams(window.location.search).get('tur') === 'irsaliye') setKind('EIRSALIYE'); }, []);
  const [tab, setTab] = useState<Doc['status']>('NEW');
  const despatch = kind === 'EIRSALIYE';
  const [data, setData] = useState<{ docs: Doc[]; counts: Record<string, number>; newByKind?: Record<string, number>; configured: boolean; canManage: boolean; syncedAt: string | null; syncError: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Yalnız hata gösterilir; başarılı işlem listeden anlaşılır
  const [err, setErr] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<Doc | null>(null);
  const [linkFor, setLinkFor] = useState<Doc | null>(null);
  const router = useRouter();
  const openDespatch = (d: Doc) => router.push(`/purchases/incoming/${d.id}`);

  // Sekme hızlı değişince (ör. ?tur=irsaliye) geç gelen eski yanıt yenisinin üstüne yazmasın
  const seq = useRef(0);
  const load = useCallback(async (auto = false) => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: tab, kind });
      if (auto) qs.set('sync', 'auto');
      const d = await (await fetch(`/api/einvoice/incoming?${qs}`)).json();
      if (my !== seq.current) return;
      if (d?.error) { setErr(d.error); return; }
      setData(d);
      if (d.syncError) setErr(`Entegratör: ${d.syncError}`);
    } finally { if (my === seq.current) setLoading(false); }
  }, [tab, kind]);
  const [first, setFirst] = useState(true);
  useEffect(() => { load(first); setFirst(false); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const sync = async () => {
    setSyncing(true); setErr(null);
    try {
      const r = await fetch('/api/einvoice/incoming/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error || 'Gelen belgeler alınamadı');
      else if (despatch && d.despatchError) setErr(`e-İrsaliye: ${d.despatchError}`);
      await load();
    } finally { setSyncing(false); }
  };

  const act = async (doc: Doc, path: string, body: unknown) => {
    setBusy(doc.id); setErr(null);
    try {
      const r = await fetch(`/api/einvoice/incoming/${doc.id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'İşlem yapılamadı'); await load(); return false; }
      await load();
      return true;
    } finally { setBusy(null); }
  };

  const docs = data?.docs ?? [];
  const canManage = !!data?.canManage;

  const actions = (d: Doc) => (
    <div className="flex flex-wrap gap-1.5 justify-end">
      <a href={`/api/einvoice/incoming/${d.id}/pdf`} target="_blank" rel="noopener noreferrer"
        className="px-2.5 py-1.5 border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-xs font-medium" data-testid="incoming-pdf">PDF</a>
      {canManage && d.kind !== 'EIRSALIYE' && d.status === 'NEW' && d.response !== 'REJECTED' && (<>
        {d.supplier ? (
          <button onClick={() => (d.openDespatches ? setLinkFor(d) : act(d, 'link', {}))} disabled={busy === d.id}
            className="px-2.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60" data-testid="incoming-create">
            {busy === d.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Alış olarak kaydet'}
          </button>
        ) : (
          <button onClick={() => (d.openDespatches ? setLinkFor(d) : act(d, 'link', { createSupplier: true }))} disabled={busy === d.id}
            title={`${d.senderName ?? 'Gönderen'} ${d.currency} tedarikçi olarak açılır ve fatura alış olarak kaydedilir`}
            className="px-2.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60" data-testid="incoming-create-supplier">
            {busy === d.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Tedarikçi oluştur'}
          </button>
        )}
      </>)}
      {canManage && d.kind === 'EIRSALIYE' && d.status === 'NEW' && d.response !== 'REJECTED' && !d.invoiceDoc && (
        <Link href={`/purchases/incoming/${d.id}`} onClick={e => e.stopPropagation()}
          className="px-2.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-semibold" data-testid="incoming-despatch-save">Kaydet</Link>
      )}
      {canManage && (d.kind === 'EIRSALIYE' || d.profile === 'TICARIFATURA') && !d.response && (d.kind === 'EIRSALIYE' || d.status !== 'LINKED') && (<>
        <button onClick={() => act(d, 'respond', { accept: true })} disabled={busy === d.id}
          className="px-2.5 py-1.5 border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-lg text-xs font-medium" data-testid="incoming-accept">Kabul</button>
        {!(d.kind === 'EIRSALIYE' && (d.stockAppliedAt || d.invoiceDoc)) && (
          <button onClick={() => setRejectFor(d)} className="px-2.5 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-lg text-xs font-medium" data-testid="incoming-reject">Reddet</button>
        )}
      </>)}
      {canManage && d.status === 'NEW' && (
        <button onClick={() => act(d, 'ignore', { ignore: true })} disabled={busy === d.id}
          className="px-2.5 py-1.5 text-ink-500 hover:bg-ink-100 rounded-lg text-xs font-medium" data-testid="incoming-ignore">Yok say</button>
      )}
      {canManage && d.status === 'IGNORED' && (
        <button onClick={() => act(d, 'ignore', { ignore: false })} disabled={busy === d.id}
          className="px-2.5 py-1.5 text-brand-700 hover:bg-brand-50 rounded-lg text-xs font-medium">Geri al</button>
      )}
    </div>
  );

  const badges = (d: Doc) => (
    <span className="inline-flex flex-wrap gap-1">
      {d.profile === 'TICARIFATURA' && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-ink-100 text-ink-600">Ticari</span>}
      {d.typeCode === 'IADE' && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">İade</span>}
      {d.response === 'ACCEPTED' && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">Kabul edildi</span>}
      {d.response === 'REJECTED' && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-100 text-red-700">Reddedildi</span>}
      {d.kind === 'EIRSALIYE' && d.stockAppliedAt && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800" data-testid="incoming-received">Stoğa girdi</span>}
    </span>
  );

  // İrsaliye: bağlandığı fatura ve alış
  const invoiceLink = (d: Doc) => d.kind === 'EIRSALIYE' && d.invoiceDoc && (
    d.invoiceDoc.purchaseId
      ? <Link href={`/purchases/${d.invoiceDoc.purchaseId}`} onClick={e => e.stopPropagation()} className="text-xs text-brand-700 font-medium underline" data-testid="incoming-invoice-link">
          {d.invoiceDoc.documentNo} faturasına bağlı
        </Link>
      : <span className="text-xs text-ink-600" data-testid="incoming-invoice-link">{d.invoiceDoc.documentNo} faturasına bağlı</span>
  );

  const supplierNote = (d: Doc) => d.kind !== 'EIRSALIYE' && d.status === 'NEW' && (
    d.supplier
      ? (() => {
          // Dövizli fatura TL çalışan tedarikçiye "Ödenecek Tutar (TL)" ile kaydedilir; diğer uyumsuzluklar uyarıdır
          const toTry = d.supplier.currency === 'TRY' && d.currency !== 'TRY';
          const mismatch = !toTry && d.supplier.currency !== d.currency;
          return (
            <p className={`text-xs ${mismatch ? 'text-amber-700' : 'text-emerald-700'}`} data-testid="incoming-supplier">
              Tedarikçi: {d.supplier.name}{toTry ? ' · TL\'ye çevrilerek kaydedilir' : mismatch ? ` (${d.supplier.currency} çalışıyor)` : ''}
            </p>
          );
        })()
      : <p className="text-xs text-amber-700" data-testid="incoming-no-supplier">Kayıtlı tedarikçi yok</p>
  );

  // Bildirim: bu tedarikçinin faturaya bağlanmamış irsaliyeleri
  const despatchNote = (d: Doc) => d.kind !== 'EIRSALIYE' && d.status === 'NEW' && !!d.openDespatches && (
    <p className="text-xs text-sky-800 font-medium" data-testid="incoming-open-despatches">
      Bu tedarikçinin bağlanmamış {d.openDespatches} irsaliyesi var
    </p>
  );

  const linked = (d: Doc) => d.purchase && (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link href={`/purchases/${d.purchase.id}`} className="text-xs text-brand-700 font-medium underline" data-testid="incoming-purchase-link">
        Alış {d.purchase.invoiceNo ?? ''}{d.purchase.supplier ? ` · ${d.purchase.supplier.name}` : ''}
      </Link>
      {!d.matchedAt && (
        <Link href={`/purchases/${d.purchase.id}`} className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium" data-testid="incoming-unmatched">
          Kalemler eşleşmedi
        </Link>
      )}
    </span>
  );

  return (
    <AppShell>
      <div className="space-y-4">
        <BackLink href="/purchases" label="Alışlar" />
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h1 className="page-title">Gelen e-Belgeler</h1>
            <p className="text-ink-500 text-sm">
              Firmanıza kesilen e-faturalar ve e-irsaliyeler{data?.syncedAt ? ` · son güncelleme ${new Date(data.syncedAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          </div>
          {data?.configured && (
            <button onClick={sync} disabled={syncing} data-testid="incoming-sync"
              className="flex items-center gap-2 px-4 py-2 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-sm font-medium shadow-sm disabled:opacity-60">
              {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Entegratörden yenile
            </button>
          )}
        </div>

        {data && !data.configured && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
            Gelen belgeleri görmek için önce <Link href="/settings/efatura" className="font-semibold underline">Ayarlar → E-Fatura Ayarları</Link> sayfasında entegratör bilgilerini girin.
          </div>
        )}

        {err && (
          <div role="alert" className="flex items-start gap-2 rounded-lg px-3 py-2 text-sm border bg-red-50 border-red-200 text-red-700" data-testid="incoming-msg">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span className="flex-1">{err}</span>
            <button onClick={() => setErr(null)} aria-label="Kapat"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5" role="tablist" aria-label="Belge türü">
          {([['EFATURA', 'Faturalar'], ['EIRSALIYE', 'İrsaliyeler']] as Array<[Kind, string]>).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={kind === k} data-testid={`incoming-kind-${k === 'EFATURA' ? 'fatura' : 'irsaliye'}`}
              onClick={() => { setKind(k); setTab('NEW'); setData(null); window.history.replaceState(null, '', k === 'EIRSALIYE' ? '?tur=irsaliye' : window.location.pathname); }}
              className={`px-4 py-1.5 rounded-md text-sm font-medium ${kind === k ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`}>
              {label}{data?.newByKind?.[k] ? <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${kind === k ? 'bg-white/20' : 'bg-ink-100 text-ink-600'}`}>{data.newByKind[k]}</span> : null}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-xl shadow-card overflow-x-auto border border-ink-200/80">
          <div className="flex border-b border-ink-100 min-w-max">
            {(despatch ? DESPATCH_TABS : TABS).map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} aria-pressed={tab === t.key}
                className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 ${tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-700'}`}>
                {t.label}{data?.counts?.[t.key] ? <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-full bg-ink-100 text-ink-600">{data.counts[t.key]}</span> : null}
              </button>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div>
        ) : docs.length === 0 ? (
          <div className="bg-white rounded-xl shadow-card py-14 text-center text-ink-400 border border-ink-200/80 text-sm">
            {tab === 'NEW' ? (despatch ? 'Bekleyen gelen irsaliye yok' : 'Bekleyen gelen fatura yok') : 'Kayıt yok'}
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden">
            {/* Masaüstü */}
            <table className="hidden md:table w-full text-sm">
              <thead>
                <tr className="text-xs font-semibold text-ink-500 border-b bg-ink-50">
                  <th className="px-3 py-2.5 text-left">Tarih</th>
                  <th className="px-3 py-2.5 text-left">Gönderen</th>
                  <th className="px-3 py-2.5 text-left">Belge No</th>
                  {!despatch && <th className="px-3 py-2.5 text-right">Tutar</th>}
                  <th className="px-3 py-2.5 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {docs.map(d => (
                  <tr key={d.id} data-testid="incoming-row"
                    className={`border-b border-ink-100 align-top ${despatch ? 'cursor-pointer hover:bg-ink-50/60' : ''}`}
                    onClick={despatch ? e => { if (!(e.target as HTMLElement).closest('a,button')) openDespatch(d); } : undefined}>
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-600">{formatDate(d.issueDate)}</td>
                    <td className="px-3 py-2.5 max-w-[280px]">
                      <p className="font-medium text-ink-800 truncate" title={d.senderName ?? ''}>{d.senderName || '—'}</p>
                      <p className="text-xs text-ink-400">{d.senderTaxId ? `VKN/TCKN ${d.senderTaxId}` : ''}</p>
                      {supplierNote(d)}
                      {despatchNote(d)}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-mono text-ink-700">{d.documentNo}</p>
                      <div className="mt-0.5">{badges(d)} {linked(d)} {invoiceLink(d)}</div>
                    </td>
                    {!despatch && <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <p className="font-semibold text-ink-800 tabular-nums">{fmt(d.payable)} {d.currency}</p>
                      <p className="text-xs text-ink-400">KDV {fmt(d.taxTotal)}</p>
                    </td>}
                    <td className="px-3 py-2.5">{actions(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Telefon */}
            <ul className="md:hidden divide-y divide-ink-100">
              {docs.map(d => (
                <li key={d.id} className={`px-4 py-3 space-y-1.5 ${despatch ? 'cursor-pointer' : ''}`} data-testid="incoming-card"
                  onClick={despatch ? e => { if (!(e.target as HTMLElement).closest('a,button')) openDespatch(d); } : undefined}>
                  <div className="flex justify-between gap-2">
                    <p className="font-medium text-ink-800 truncate">{d.senderName || '—'}</p>
                    {!despatch && <p className="font-semibold text-ink-800 whitespace-nowrap tabular-nums">{fmt(d.payable)} {d.currency}</p>}
                  </div>
                  <p className="text-xs text-ink-500">{formatDate(d.issueDate)} · <span className="font-mono">{d.documentNo}</span></p>
                  {supplierNote(d)}
                  {despatchNote(d)}
                  <div className="flex flex-wrap gap-1 items-center">{badges(d)} {linked(d)} {invoiceLink(d)}</div>
                  {actions(d)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {linkFor && <DespatchLinkModal doc={linkFor} mode="save" createSupplier={!linkFor.supplier}
        onClose={() => setLinkFor(null)} onDone={() => { setLinkFor(null); void load(); }} />}
      {rejectFor && <RejectModal doc={rejectFor} onClose={() => setRejectFor(null)}
        onSubmit={async note => { if (await act(rejectFor, 'respond', { accept: false, note })) setRejectFor(null); }} />}
    </AppShell>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col border border-ink-200/80">
        <div className="flex items-center justify-between px-5 py-3 border-b border-ink-100">
          <h3 className="font-semibold text-ink-800">{title}</h3>
          <button onClick={onClose} aria-label="Kapat" className="text-ink-400 hover:text-ink-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function RejectModal({ doc, onClose, onSubmit }: { doc: Doc; onClose: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal title={`${doc.documentNo} — reddet`} onClose={onClose}>
      <label htmlFor="reject-note" className="text-sm text-ink-600 block mb-1">Red gerekçesi (gönderen firmaya iletilir){doc.kind === 'EIRSALIYE' ? ' — ör. mal teslim alınmadı, eksik geldi' : ''}</label>
      <textarea id="reject-note" value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500} data-testid="incoming-reject-note"
        className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
      <div className="flex justify-end gap-2 mt-3">
        <button onClick={onClose} className="px-4 py-2 text-sm text-ink-600 border border-ink-200 rounded-lg hover:bg-ink-50">Vazgeç</button>
        <button onClick={() => onSubmit(note.trim())} disabled={!note.trim()} data-testid="incoming-reject-yes"
          className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium disabled:opacity-50">Reddet</button>
      </div>
    </Modal>
  );
}
