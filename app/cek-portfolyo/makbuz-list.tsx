'use client';

// Makbuz kesilecek çekler: faturalı tahsil edilen, makbuzu henüz kesilmemiş çekler.
// "Kesildi" işaretlenen çek listeden kalkar; kısa süre "Geri al" ile geri alınabilir.
import { useCallback, useEffect, useState } from 'react';
import { formatDate } from '@/lib/time';
import { useLanguage } from '@/lib/i18n/language-context';
import { ChevronDown, ChevronRight, CheckCircle2, Loader2 } from '@/app/components/icons';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Cek = { id: string; borclu: string; cekSahibi?: string | null; tutar: number; currency: string; vadesi: string; islemTarihi: string; seriNo?: string | null; customer?: { name: string } | null };

export default function MakbuzList({ refreshKey }: { refreshKey: number }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Cek[] | null>(null);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [undo, setUndo] = useState<Cek | null>(null);

  const load = useCallback(() => {
    fetch('/api/cek?makbuz=bekleyen&all=true&sortBy=islemTarihi&sortDir=asc')
      .then(r => r.json()).then(d => setRows(d?.cekler ?? [])).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => {
    if (!undo) return;
    const h = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(h);
  }, [undo]);

  const mark = async (c: Cek, done: boolean) => {
    setBusy(c.id);
    try {
      const r = await fetch(`/api/cek/${c.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ makbuzKesildi: done }),
      });
      if (!r.ok) { alert((await r.json().catch(() => ({}))).error || 'Kaydedilemedi'); return; }
      setUndo(done ? c : null);
      load();
    } finally { setBusy(null); }
  };

  if (!rows || (rows.length === 0 && !undo)) return null;

  return (
    <section className="bg-amber-50 border border-amber-200 rounded-xl" aria-label={t('checks', 'receiptPending')} data-testid="makbuz-list">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left">
        <span className="font-semibold text-amber-900 text-sm">
          {t('checks', 'receiptPending')} <span className="ml-1 inline-block min-w-[1.5rem] text-center px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-900 text-xs" data-testid="makbuz-count">{rows.length}</span>
        </span>
        {open ? <ChevronDown className="w-4 h-4 text-amber-800" /> : <ChevronRight className="w-4 h-4 text-amber-800" />}
      </button>
      {undo && (
        <div className="mx-4 mb-2 flex items-center justify-between gap-2 text-xs bg-white border border-amber-200 rounded-lg px-3 py-2" role="status">
          <span className="text-ink-700 truncate">{t('checks', 'receiptMarked')}: {undo.cekSahibi || undo.borclu} · {fmt(undo.tutar)} {undo.currency}</span>
          <button onClick={() => mark(undo, false)} className="font-semibold text-brand-700 underline flex-shrink-0" data-testid="makbuz-undo">{t('checks', 'receiptUndo')}</button>
        </div>
      )}
      {open && rows.length > 0 && (
        <ul className="divide-y divide-amber-200/70 border-t border-amber-200">
          {rows.map(c => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm" data-testid="makbuz-row">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink-800 truncate" title={c.cekSahibi || c.borclu}>
                  {c.cekSahibi || c.borclu}
                  {c.cekSahibi && c.cekSahibi !== c.borclu && <span className="text-ink-500 font-normal"> · {c.borclu}</span>}
                </p>
                <p className="text-xs text-ink-500 truncate">
                  {formatDate(c.islemTarihi)} alındı · vade {formatDate(c.vadesi)}{c.seriNo ? ` · No ${c.seriNo}` : ''}
                </p>
              </div>
              <span className="font-semibold tabular-nums whitespace-nowrap text-ink-800">{fmt(c.tutar)} {c.currency}</span>
              <button onClick={() => mark(c, true)} disabled={busy === c.id}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold disabled:opacity-60 flex-shrink-0"
                data-testid="makbuz-done">
                {busy === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} {t('checks', 'receiptDone')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
