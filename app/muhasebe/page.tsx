'use client';

// Muhasebeciye ay sonu dosyası: ay seç, tek ZIP indir (Excel + e-Fatura / e-Arşiv XML'leri, istenirse PDF'ler).
// Belgeler entegratörden azar azar tarayıcıya iner; uzun ayda sunucu süresi dolmaz.
import { useEffect, useRef, useState } from 'react';
import AppShell from '@/app/components/app-shell';
import MonthNav from '@/app/components/month-nav';
import { AlertTriangle, CheckCircle2, Download, Loader2 } from '@/app/components/icons';
import { fmtMoney } from '@/lib/reports/registry';
import { monthLabel, shiftMonth, thisMonth } from '@/lib/reports/period';
import {
  EDOC_KIND, buildSheets, buildWorkbook, buildZip, moneyIn, moneyOut, runLimited, sumAmounts, sumDocs, zipName,
  type AccountantData, type DocFile, type DocRow, type EDoc,
} from '@/lib/accountant-file';

const PARALLEL = 4;
type Docs = { docs: EDoc[]; error: string | null };
type Result = { files: number; failed: DocFile[]; name: string; docError: string | null };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(j?.error || 'Bağlantı kurulamadı. Yeniden deneyin.');
  return j;
}

/** Tek belge; geçici hatada bir kez daha denenir */
async function fetchDoc(doc: EDoc, type: 'xml' | 'pdf', signal: AbortSignal): Promise<DocFile> {
  let error = 'Bağlantı kurulamadı';
  for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
    try {
      const r = await fetch(`/api/accountant/document?dir=${doc.dir}&id=${encodeURIComponent(doc.id)}&type=${type}`, { signal });
      if (r.ok) {
        const data = new Uint8Array(await r.arrayBuffer());
        if (data.length) return { doc, type, data };
        error = 'Entegratör boş dosya döndürdü';
      } else {
        error = (await r.json().catch(() => null))?.error || `Hata ${r.status}`;
        if (r.status < 500) break;
      }
    } catch { error = 'Bağlantı kurulamadı'; }
  }
  return { doc, type, error };
}

export default function AccountantPage() {
  // Dosya genelde biten ay için istenir
  const [month, setMonth] = useState(() => shiftMonth(thisMonth(), -1));
  const [data, setData] = useState<AccountantData | null>(null);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let on = true;
    setData(null); setError(''); setResult(null);
    getJson<AccountantData>(`/api/accountant?month=${month}`).then(d => { if (on) setData(d); }).catch(e => { if (on) setError(e.message); });
    return () => { on = false; };
  }, [month]);
  useEffect(() => () => abort.current?.abort(), []);

  const download = async () => {
    const ctl = new AbortController();
    abort.current = ctl;
    setError(''); setResult(null); setProgress({ done: 0, total: 0 });
    try {
      // Sayfa açık beklemiş olabilir: rakamlar indirme anında yeniden okunur
      const [fresh, list] = await Promise.all([
        getJson<AccountantData>(`/api/accountant?month=${month}`),
        getJson<Docs>(`/api/accountant/documents?month=${month}`),
      ]);
      const jobs = list.docs.flatMap(doc => (pdf ? ['xml', 'pdf'] as const : ['xml'] as const).map(type => ({ doc, type })));
      const files: DocFile[] = new Array(jobs.length);
      let done = 0;
      setProgress({ done, total: jobs.length });
      await runLimited(jobs, PARALLEL, async (j, i) => {
        files[i] = await fetchDoc(j.doc, j.type, ctl.signal);
        if (!ctl.signal.aborted) setProgress({ done: ++done, total: jobs.length });
      });
      if (ctl.signal.aborted) return;
      const book = await buildWorkbook(buildSheets(fresh, files, list.error, list.docs));
      const name = zipName(fresh);
      const url = URL.createObjectURL(new Blob([buildZip(fresh, book, files) as BlobPart], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setData(fresh);
      setResult({ files: files.filter(f => f.data).length, failed: files.filter(f => !f.data), name, docError: list.error });
    } catch (e: any) {
      if (!ctl.signal.aborted) setError(e?.message || 'Dosya hazırlanamadı');
    } finally {
      if (abort.current === ctl) { abort.current = null; setProgress(null); }
    }
  };

  const busy = progress !== null;
  const docLines = (rows: DocRow[]) => sumDocs(rows).map(s => ({ key: s.currency, count: s.count, text: fmtMoney(s.total, s.currency), sub: `Matrah ${fmtMoney(s.base, s.currency)} · KDV ${fmtMoney(s.vat, s.currency)}` }));
  const flat = (rows: Array<{ amount: number; currency: string }>) => sumAmounts(rows).map(s => ({ key: s.currency, count: s.count, text: fmtMoney(s.amount, s.currency), sub: null as string | null }));
  const lines = data ? [
    { label: 'Satışlar', id: 'sales', rows: docLines(data.sales) },
    { label: 'Satış iadeleri', id: 'sale-returns', rows: docLines(data.returns.filter(r => r.side === 'sale')) },
    { label: 'Alışlar', id: 'purchases', rows: docLines(data.purchases) },
    { label: 'Alış iadeleri', id: 'purchase-returns', rows: docLines(data.returns.filter(r => r.side === 'purchase')) },
    { label: 'Para girişleri', id: 'in', rows: flat(moneyIn(data)) },
    { label: 'Para çıkışları', id: 'out', rows: flat(moneyOut(data)) },
    { label: 'Giderler', id: 'expenses', rows: flat(data.expenses) },
    { label: 'Çekler', id: 'cheques', rows: flat(data.cheques) },
  ].filter(l => l.rows.length) : [];
  const noEDoc = data ? data.sales.filter(s => !s.eStatus).length : 0;

  return (
    <AppShell>
      <div className="max-w-3xl space-y-5">
        <div>
          <h1 className="page-title">Muhasebeci dosyası</h1>
          <p className="page-subtitle">Ayın kayıtları ve e-Faturaları tek dosyada. İndirip muhasebecinize gönderin.</p>
        </div>
        <fieldset disabled={busy} className={busy ? 'opacity-60 pointer-events-none' : ''}><MonthNav value={month} onChange={setMonth} /></fieldset>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" data-testid="accountant-error">{error}</p>}

        {!data ? !error && <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : (
          <>
            <section className="card divide-y divide-ink-100" data-testid="accountant-summary">
              {!lines.length && <p className="px-5 py-8 text-center text-sm text-ink-500">{monthLabel(month)} ayında kayıt yok.</p>}
              {lines.map(l => (
                <div key={l.id} className="flex items-start justify-between gap-4 px-5 py-3 text-sm" data-testid={`accountant-${l.id}`}>
                  <span className="font-medium text-ink-900">{l.label}<span className="block text-xs font-normal text-ink-500">{l.rows.reduce((s, r) => s + r.count, 0)} kayıt</span></span>
                  <span className="text-right space-y-1">{l.rows.map(r => (
                    <span key={r.key} className="block"><span className="block font-semibold tabular-nums whitespace-nowrap">{r.text}</span>{r.sub && <span className="block text-xs text-ink-500 tabular-nums">{r.sub}</span>}</span>
                  ))}</span>
                </div>
              ))}
            </section>
            {(noEDoc > 0 || data.hiddenPersonnel > 0) && (
              <ul className="text-xs text-ink-500 space-y-1 list-disc pl-4">
                {noEDoc > 0 && <li data-testid="accountant-no-edoc">{noEDoc} satış için buradan e-Fatura / e-Arşiv kesilmemiş; Excel’de “Yok” yazar.</li>}
                {data.hiddenPersonnel > 0 && <li data-testid="accountant-hidden">{data.hiddenPersonnel} personel ödemesi, Personel izniniz olmadığı için dosyada yer almaz.</li>}
              </ul>
            )}

            <section className="card p-5 space-y-4">
              <label className="flex items-start gap-2.5 text-sm text-ink-800 cursor-pointer">
                <input type="checkbox" checked={pdf} disabled={busy} onChange={e => setPdf(e.target.checked)} className="w-4 h-4 mt-0.5 accent-brand-700" data-testid="accountant-pdf" />
                <span>Fatura PDF’lerini de ekle<span className="block text-xs text-ink-500">XML’ler her zaman eklenir. PDF’ler indirmeyi uzatır.</span></span>
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button onClick={download} disabled={busy} className="btn-primary inline-flex items-center gap-2" data-testid="accountant-download">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} {busy ? 'Hazırlanıyor' : 'Dosyayı indir'}
                </button>
                {busy && <button onClick={() => { abort.current?.abort(); abort.current = null; setProgress(null); }} className="text-sm text-ink-600 hover:underline px-2 py-2" data-testid="accountant-cancel">Vazgeç</button>}
              </div>
              {progress && (
                <div role="status" className="space-y-1.5">
                  <p className="text-sm text-ink-600">{progress.total ? `Belgeler indiriliyor: ${progress.done} / ${progress.total}` : 'Kayıtlar ve belge listesi alınıyor'}</p>
                  {progress.total > 0 && <div className="h-1.5 rounded-full bg-ink-100 overflow-hidden"><div className="h-full bg-brand-700 transition-[width]" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>}
                </div>
              )}
              {result && (
                <div role="status" className="space-y-3 text-sm" data-testid="accountant-result">
                  <p className="flex items-start gap-2 text-emerald-800"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /><span><strong className="break-all">{result.name}</strong> indirildi. İçinde Excel ve {result.files} belge dosyası var.</span></p>
                  {(result.failed.length > 0 || result.docError) && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 space-y-1.5" data-testid="accountant-missing">
                      <p className="flex items-start gap-2 font-medium"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{result.failed.length ? `${result.failed.length} dosya indirilemedi. Eksikler ZIP içindeki listede de yazar.` : 'Gelen fatura listesi eksik olabilir.'}</p>
                      {result.docError && <p>Gelen e-Fatura listesi yenilenemedi: {result.docError}</p>}
                      <ul className="list-disc pl-5 max-h-48 overflow-y-auto">
                        {result.failed.map(f => <li key={`${f.doc.dir}${f.doc.id}${f.type}`}>{EDOC_KIND[f.doc.kind]} {f.doc.no} ({f.type.toUpperCase()}): {f.error}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
