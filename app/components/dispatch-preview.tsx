'use client';

// G-27 C-2: sevk fişi yazdırılmadan önce önizleme; yazdırdıktan sonra "Bir kopya daha" (müşteri, şoför, dosya).
import { useEffect, useState } from 'react';
import { Loader2, Printer, X } from '@/app/components/icons';
import { printHtml } from '@/app/components/print-html';
import { dispatchHtml, markPrinted } from '@/app/components/dispatch-print';

export function DispatchPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const [doc, setDoc] = useState<{ html: string; no: string } | null>(null);
  const [error, setError] = useState('');
  const [copies, setCopies] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => { dispatchHtml(id).then(setDoc).catch(e => setError(e?.message || 'Sevk fişi yüklenemedi')); }, [id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  // Kâğıt genişliği pencereden genişse sayfa sığacak kadar küçültülür (betik çalışmaz; yalnız stil)
  const fit = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    const f = e.currentTarget; const d = f.contentDocument;
    if (!d) return;
    const w = d.documentElement.scrollWidth;
    if (w > f.clientWidth) (d.documentElement.style as any).zoom = String(Math.max(0.3, (f.clientWidth - 8) / w));
  };

  const print = async () => {
    if (!doc) return;
    setBusy(true);
    try { await printHtml(doc.html); markPrinted(id); setCopies(c => c + 1); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="dp-title" data-testid="dispatch-preview"
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl h-[92vh] flex flex-col border border-ink-200/80">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-ink-100">
          <h3 id="dp-title" className="font-semibold text-ink-800 flex-1 min-w-0 truncate">Sevk fişi önizleme{doc ? ` · ${doc.no}` : ''}</h3>
          <button type="button" onClick={onClose} aria-label="Kapat" className="p-1.5 text-ink-400 hover:text-ink-700 rounded-lg hover:bg-ink-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 min-h-0 bg-ink-100 p-2 sm:p-4">
          {error ? <p className="text-red-700 text-sm" role="alert">{error}</p>
            : !doc ? <div className="h-full flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div>
              : <iframe title="Sevk fişi önizleme" srcDoc={doc.html} sandbox="allow-same-origin" onLoad={fit} className="w-full h-full bg-white rounded-lg shadow" data-testid="dispatch-preview-frame" />}
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-t border-ink-100">
          <p className="text-sm text-ink-600 flex-1 min-w-0" data-testid="dispatch-preview-copies">
            {copies === 0 ? 'Kontrol edin, sonra yazdırın.' : `${copies} kopya yazdırıldı.`}
            <span className="block text-xs text-ink-400">Genelde 3 kopya: müşteri, şoför, dosya.</span>
          </p>
          <button type="button" onClick={onClose} data-testid="dispatch-preview-close" className="px-4 py-2.5 border border-ink-200 rounded-lg text-sm font-medium text-ink-700 hover:bg-ink-50">Kapat</button>
          <button type="button" onClick={() => void print()} disabled={!doc || busy} data-testid="dispatch-preview-print"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} {copies === 0 ? 'Yazdır' : 'Bir kopya daha yazdır'}
          </button>
        </div>
      </div>
    </div>
  );
}
