'use client';

// Tahsilat / tediye makbuzu kesme penceresi: carinin makbuzu kesilmemiş kayıtları listelenir, seçilenler
// tek makbuzda toplanır. Kesilen makbuz numaralanır, değiştirilemez ve hemen yazdırılır (A4, iki nüsha).
// İptal edilip yeniden kesilen makbuzda eski kayıtlar, tarih ve açıklama hazır gelir.
import { useEffect, useMemo, useState } from 'react';
import { X, Loader2, AlertTriangle, Printer } from '@/app/components/icons';
import { formatDate, toDateInputValue } from '@/lib/time';
import { receiptTotals } from '@/lib/receipt-doc';
import { printReceipt } from '@/app/components/receipt-print';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';

type Row = { key: string; kind: 'cek' | 'payment'; id: string; date: string; title: string; sub: string; amount: number; currency: string };

export default function ReceiptModal({ type, customerId, supplierId, partyName, preselectCekIds, preselectPaymentIds, initialDate, initialNotes, replaces, onClose, onDone }: {
  type: 'TAHSILAT' | 'TEDIYE';
  customerId?: string; supplierId?: string; partyName: string;
  preselectCekIds?: string[]; preselectPaymentIds?: string[];
  initialDate?: string; initialNotes?: string | null;
  /** Yeniden kesmede iptal edilen makbuzun numarası (başlıkta gösterilir) */
  replaces?: string;
  onClose: () => void; onDone?: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [date, setDate] = useState(initialDate || toDateInputValue());
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const title = `${type === 'TAHSILAT' ? 'Tahsilat' : 'Tediye'} Makbuzu ${replaces ? `Yeniden Kes (${replaces} yerine)` : 'Kes'}`;

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);

  useEffect(() => {
    const qs = new URLSearchParams({ type, ...(customerId ? { customerId } : {}), ...(supplierId ? { supplierId } : {}) });
    fetch(`/api/receipts/candidates?${qs}`).then(r => r.json()).then(d => {
      const list: Row[] = [
        ...(d.cekler ?? []).map((c: any) => ({
          key: `c:${c.id}`, kind: 'cek' as const, id: c.id, date: c.islemTarihi, amount: c.tutar, currency: c.currency,
          title: `Çek${c.seriNo ? ` No ${c.seriNo}` : ''}${c.faturali ? ' · faturalı' : ''}`,
          sub: [c.bankasi, c.cekSahibi || c.borclu, `vade ${formatDate(c.vadesi)}`].filter(Boolean).join(' · '),
        })),
        ...(d.payments ?? []).map((p: any) => {
          const fx = p.originalAmount != null && p.originalCurrency && p.originalCurrency !== p.currency;
          return {
            key: `p:${p.id}`, kind: 'payment' as const, id: p.id, date: p.date,
            amount: fx ? p.originalAmount : p.amount, currency: fx ? p.originalCurrency : p.currency,
            title: p.method, sub: (p.notes || '').split('|').map((s: string) => s.trim()).filter(Boolean).join(' · '),
          };
        }),
      ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
      setRows(list);
      const pre = new Set([...(preselectCekIds ?? []).map(id => `c:${id}`), ...(preselectPaymentIds ?? []).map(id => `p:${id}`)]);
      setSel(new Set(list.filter(r => pre.has(r.key)).map(r => r.key)));
    }).catch(() => setRows([]));
  }, [type, customerId, supplierId]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = useMemo(() => (rows ?? []).filter(r => sel.has(r.key)), [rows, sel]);
  const totals = receiptTotals(chosen);
  const toggle = (k: string) => setSel(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const save = async () => {
    setSaving(true); setError('');
    try {
      const res = await fetch('/api/receipts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type, customerId, supplierId, date, notes,
          cekIds: chosen.filter(r => r.kind === 'cek').map(r => r.id),
          paymentIds: chosen.filter(r => r.kind === 'payment').map(r => r.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data?.error || 'Makbuz kesilemedi'); return; }
      onDone?.();
      onClose();
      await printReceipt(data);
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="bg-emerald-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h2 className="text-white font-semibold flex items-center gap-2"><Printer className="w-4 h-4" /> {title}</h2>
          <button onClick={onClose} aria-label="Kapat" className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <p className="text-sm text-ink-700"><b>{type === 'TAHSILAT' ? 'Müşteri' : 'Tedarikçi'}:</b> {partyName}</p>
          {rows === null ? (
            <p className="text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Makbuzu kesilmemiş {type === 'TAHSILAT' ? 'tahsilat veya çek' : 'ödeme'} kaydı yok.</p>
          ) : (
            <div className="border border-ink-200 rounded-lg divide-y divide-ink-100 max-h-[40vh] overflow-y-auto" data-testid="receipt-candidates">
              {rows.map(r => (
                <label key={r.key} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-ink-50">
                  <input type="checkbox" checked={sel.has(r.key)} onChange={() => toggle(r.key)} className="w-4 h-4 accent-emerald-600" />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-ink-800">{r.title}</span> <span className="text-ink-500 text-xs">{formatDate(r.date)}</span>
                    {r.sub && <span className="block text-xs text-ink-500 truncate">{r.sub}</span>}
                  </span>
                  <span className="tabular-nums font-semibold whitespace-nowrap">{fmt(r.amount)} {r.currency}</span>
                </label>
              ))}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1" htmlFor="rc-date">Makbuz tarihi</label>
              <input id="rc-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={input} />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1" htmlFor="rc-notes">Açıklama</label>
              <input id="rc-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} className={input} placeholder="İsteğe bağlı" />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm bg-ink-50 border border-ink-200 rounded-lg px-3 py-2" data-testid="receipt-total">
            <span><b>{chosen.length}</b> kayıt</span>
            {totals.map(t => <span key={t.currency} className="tabular-nums"><b>{fmt(t.amount)}</b> {t.currency}</span>)}
          </div>
          <p className="text-xs text-ink-500">Makbuz sıradaki numarayla kesilir ve sonradan değiştirilemez. Hatalıysa cari sayfasındaki Makbuzlar bölümünden silinir; kayıtlar yeniden makbuz kesilebilir hale gelir.</p>
          {error && (
            <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" /> {error}
            </p>
          )}
        </div>
        <div className="px-5 pb-5 pt-3 border-t border-ink-100 flex gap-2">
          <button onClick={onClose} className="px-4 py-2.5 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          <button data-submit onClick={save} disabled={saving || chosen.length === 0}
            className="flex-1 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Kes ve yazdır
          </button>
        </div>
      </div>
    </div>
  );
}
