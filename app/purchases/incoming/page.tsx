'use client';

// Gelen e-Faturalar: firmaya kesilen e-faturalar entegratörden (n11faturam) çekilir; alış olarak kaydedilir ya da
// mevcut bir alışa bağlanır. Ticari faturaya kabul/red yanıtı verilebilir.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { formatDate } from '@/lib/time';
import { Loader2, RefreshCw, X, AlertTriangle, CheckCircle2 } from '@/app/components/icons';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Doc = {
  id: string; uuid: string; documentNo: string; issueDate: string; senderTaxId: string | null; senderName: string | null;
  currency: string; payable: number; taxTotal: number; profile: string | null; typeCode: string | null;
  status: 'NEW' | 'LINKED' | 'IGNORED'; response: string | null;
  purchase: { id: string; invoiceNo: string | null; total: number; currency: string; supplier: { id: string; name: string } | null } | null;
};
type Candidate = { id: string; invoiceNo: string | null; date: string; total: number; currency: string; isReturn: boolean; supplier: { name: string } | null };

const TABS: Array<{ key: Doc['status']; label: string }> = [
  { key: 'NEW', label: 'Bekleyen' },
  { key: 'LINKED', label: 'Alışa bağlı' },
  { key: 'IGNORED', label: 'Yok sayılan' },
];

export default function IncomingInvoicesPage() {
  const [tab, setTab] = useState<Doc['status']>('NEW');
  const [data, setData] = useState<{ docs: Doc[]; counts: Record<string, number>; configured: boolean; canManage: boolean; syncedAt: string | null; syncError: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [linkFor, setLinkFor] = useState<Doc | null>(null);
  const [rejectFor, setRejectFor] = useState<Doc | null>(null);

  const load = useCallback(async (auto = false) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: tab });
      if (auto) qs.set('sync', 'auto');
      const d = await (await fetch(`/api/einvoice/incoming?${qs}`)).json();
      if (d?.error) { setMsg({ tone: 'err', text: d.error }); return; }
      setData(d);
      if (d.syncError) setMsg({ tone: 'err', text: `n11faturam: ${d.syncError}` });
    } finally { setLoading(false); }
  }, [tab]);
  const [first, setFirst] = useState(true);
  useEffect(() => { load(first); setFirst(false); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const sync = async () => {
    setSyncing(true); setMsg(null);
    try {
      const r = await fetch('/api/einvoice/incoming/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg({ tone: 'err', text: d.error || 'Gelen faturalar alınamadı' });
      else setMsg({ tone: 'ok', text: d.created ? `${d.created} yeni fatura geldi` : 'Yeni fatura yok' });
      await load();
    } finally { setSyncing(false); }
  };

  const act = async (doc: Doc, path: string, body: unknown, okText: string) => {
    setBusy(doc.id); setMsg(null);
    try {
      const r = await fetch(`/api/einvoice/incoming/${doc.id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ tone: 'err', text: d.error || 'İşlem yapılamadı' }); return false; }
      setMsg({ tone: 'ok', text: okText });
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
      {canManage && d.status === 'NEW' && d.response !== 'REJECTED' && (<>
        <button onClick={() => act(d, 'link', { create: true }, `${d.documentNo} alış olarak kaydedildi`)} disabled={busy === d.id}
          className="px-2.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-semibold disabled:opacity-60" data-testid="incoming-create">
          {busy === d.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Alış olarak kaydet'}
        </button>
        <button onClick={() => setLinkFor(d)} className="px-2.5 py-1.5 border border-brand-300 text-brand-800 hover:bg-brand-50 rounded-lg text-xs font-medium" data-testid="incoming-link-existing">Mevcut alışa bağla</button>
      </>)}
      {canManage && d.profile === 'TICARIFATURA' && !d.response && d.status !== 'LINKED' && (<>
        <button onClick={() => act(d, 'respond', { accept: true }, `${d.documentNo} kabul edildi`)} disabled={busy === d.id}
          className="px-2.5 py-1.5 border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-lg text-xs font-medium" data-testid="incoming-accept">Kabul</button>
        <button onClick={() => setRejectFor(d)} className="px-2.5 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-lg text-xs font-medium" data-testid="incoming-reject">Reddet</button>
      </>)}
      {canManage && d.status === 'NEW' && (
        <button onClick={() => act(d, 'ignore', { ignore: true }, `${d.documentNo} yok sayıldı`)} disabled={busy === d.id}
          className="px-2.5 py-1.5 text-ink-500 hover:bg-ink-100 rounded-lg text-xs font-medium" data-testid="incoming-ignore">Yok say</button>
      )}
      {canManage && d.status === 'IGNORED' && (
        <button onClick={() => act(d, 'ignore', { ignore: false }, `${d.documentNo} bekleyenlere alındı`)} disabled={busy === d.id}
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
    </span>
  );

  const linked = (d: Doc) => d.purchase && (
    <Link href={`/purchases/${d.purchase.id}`} className="text-xs text-brand-700 font-medium underline" data-testid="incoming-purchase-link">
      Alış {d.purchase.invoiceNo ?? ''}{d.purchase.supplier ? ` · ${d.purchase.supplier.name}` : ''}
    </Link>
  );

  return (
    <AppShell>
      <div className="space-y-4">
        <BackLink href="/purchases" label="Alışlar" />
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h1 className="page-title">Gelen e-Faturalar</h1>
            <p className="text-ink-500 text-sm">
              Firmanıza kesilen e-faturalar{data?.syncedAt ? ` · son güncelleme ${new Date(data.syncedAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          </div>
          {data?.configured && (
            <button onClick={sync} disabled={syncing} data-testid="incoming-sync"
              className="flex items-center gap-2 px-4 py-2 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-sm font-medium shadow-sm disabled:opacity-60">
              {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} n11faturam&apos;dan yenile
            </button>
          )}
        </div>

        {data && !data.configured && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
            Gelen faturaları görmek için önce <Link href="/settings/efatura" className="font-semibold underline">Ayarlar → E-Fatura Ayarları</Link> sayfasında entegratör bilgilerini girin.
          </div>
        )}

        {msg && (
          <div role="status" className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm border ${msg.tone === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`} data-testid="incoming-msg">
            {msg.tone === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
            <span className="flex-1">{msg.text}</span>
            <button onClick={() => setMsg(null)} aria-label="Kapat"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="bg-white rounded-xl shadow-card overflow-x-auto border border-ink-200/80">
          <div className="flex border-b border-ink-100 min-w-max">
            {TABS.map(t => (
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
            {tab === 'NEW' ? 'Bekleyen gelen fatura yok' : 'Kayıt yok'}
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
                  <th className="px-3 py-2.5 text-right">Tutar</th>
                  <th className="px-3 py-2.5 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {docs.map(d => (
                  <tr key={d.id} className="border-b border-ink-100 align-top" data-testid="incoming-row">
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink-600">{formatDate(d.issueDate)}</td>
                    <td className="px-3 py-2.5 max-w-[280px]">
                      <p className="font-medium text-ink-800 truncate" title={d.senderName ?? ''}>{d.senderName || '—'}</p>
                      <p className="text-xs text-ink-400">{d.senderTaxId ? `VKN/TCKN ${d.senderTaxId}` : ''}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-mono text-ink-700">{d.documentNo}</p>
                      <div className="mt-0.5">{badges(d)} {linked(d)}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <p className="font-semibold text-ink-800 tabular-nums">{fmt(d.payable)} {d.currency}</p>
                      <p className="text-xs text-ink-400">KDV {fmt(d.taxTotal)}</p>
                    </td>
                    <td className="px-3 py-2.5">{actions(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Telefon */}
            <ul className="md:hidden divide-y divide-ink-100">
              {docs.map(d => (
                <li key={d.id} className="px-4 py-3 space-y-1.5" data-testid="incoming-card">
                  <div className="flex justify-between gap-2">
                    <p className="font-medium text-ink-800 truncate">{d.senderName || '—'}</p>
                    <p className="font-semibold text-ink-800 whitespace-nowrap tabular-nums">{fmt(d.payable)} {d.currency}</p>
                  </div>
                  <p className="text-xs text-ink-500">{formatDate(d.issueDate)} · <span className="font-mono">{d.documentNo}</span></p>
                  <div className="flex flex-wrap gap-1 items-center">{badges(d)} {linked(d)}</div>
                  {actions(d)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {linkFor && <LinkModal doc={linkFor} onClose={() => setLinkFor(null)}
        onPick={async id => { if (await act(linkFor, 'link', { purchaseId: id }, `${linkFor.documentNo} alışa bağlandı`)) setLinkFor(null); }} />}
      {rejectFor && <RejectModal doc={rejectFor} onClose={() => setRejectFor(null)}
        onSubmit={async note => { if (await act(rejectFor, 'respond', { accept: false, note }, `${rejectFor.documentNo} reddedildi`)) setRejectFor(null); }} />}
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

function LinkModal({ doc, onClose, onPick }: { doc: Doc; onClose: () => void; onPick: (purchaseId: string) => void }) {
  const [list, setList] = useState<{ purchases: Candidate[]; matchedSupplier: boolean } | null>(null);
  useEffect(() => {
    fetch(`/api/einvoice/incoming/${doc.id}/candidates`).then(r => r.json()).then(setList).catch(() => setList({ purchases: [], matchedSupplier: false }));
  }, [doc.id]);
  return (
    <Modal title={`${doc.documentNo} — mevcut alışa bağla`} onClose={onClose}>
      <p className="text-sm text-ink-600 mb-3">
        {doc.senderName} · {fmt(doc.payable)} {doc.currency}. {list && !list.matchedSupplier ? 'Bu VKN ile kayıtlı tedarikçi bulunamadı; son alışlar listeleniyor.' : 'Aynı tedarikçinin bağlanmamış alışları:'}
      </p>
      {!list ? <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-brand-600" /></div>
        : list.purchases.length === 0 ? <p className="text-sm text-ink-400 py-4 text-center">Bağlanabilecek alış yok. &quot;Alış olarak kaydet&quot; ile yeni alış oluşturun.</p>
        : (
          <ul className="divide-y divide-ink-100 border border-ink-100 rounded-lg">
            {list.purchases.map(p => (
              <li key={p.id}>
                <button onClick={() => onPick(p.id)} className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-brand-50" data-testid="incoming-candidate">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink-800 truncate">{p.supplier?.name ?? '—'}{p.isReturn ? ' · İade' : ''}</span>
                    <span className="block text-xs text-ink-500">{formatDate(p.date)} · {p.invoiceNo ?? '—'}</span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${Math.abs(p.total - doc.payable) < 0.01 && p.currency === doc.currency ? 'text-emerald-700' : 'text-ink-700'}`}>{fmt(p.total)} {p.currency}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </Modal>
  );
}

function RejectModal({ doc, onClose, onSubmit }: { doc: Doc; onClose: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal title={`${doc.documentNo} — reddet`} onClose={onClose}>
      <label htmlFor="reject-note" className="text-sm text-ink-600 block mb-1">Red gerekçesi (gönderen firmaya iletilir)</label>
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
