'use client';

// Gelen faturaya irsaliye bağlama penceresi. İki kullanım:
//  - "save": fatura alış olarak kaydedilirken (POST /link, despatchIds ile)
//  - "edit": kaydedilmiş alışın faturasına irsaliye bağlama / bağı kaldırma (PUT /despatches)
// Aynı tedarikçinin bağlanmamış irsaliyeleri açılır listeden çoklu seçilir; faturanın XML'inde numarası
// geçenler önceden seçili gelir. Fatura ile irsaliye miktarları farklıysa uyarı çıkar (engellemez).
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { formatDate } from '@/lib/time';
import { quantityDiffs } from '@/lib/einvoice/item-match';
import { AlertTriangle, ChevronDown, Loader2, X } from '@/app/components/icons';

type LineLite = { i: number; name: string; code: string | null; qty: number; unitCode: string | null };
type Candidate = { id: string; documentNo: string; issueDate: string; received: boolean; linked: boolean; suggested: boolean; lines: LineLite[] };

const qtyFmt = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });

export function DespatchLinkModal({ doc, mode, createSupplier, onClose, onDone }: {
  doc: { id: string; documentNo: string; senderName?: string | null };
  mode: 'save' | 'edit';
  createSupplier?: boolean;
  onClose: () => void;
  onDone: (result: any) => void;
}) {
  const [data, setData] = useState<{ despatches: Candidate[]; invoiceLines: LineLite[]; refs: string[] } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/einvoice/incoming/${doc.id}/despatches`).then(r => r.json()).then(d => {
      if (!alive) return;
      if (d?.error) { setErr(d.error); setData({ despatches: [], invoiceLines: [], refs: [] }); return; }
      setData(d);
      setSelected((d.despatches as Candidate[]).filter(x => x.suggested).map(x => x.id));
    }).catch(() => alive && setErr('İrsaliyeler alınamadı'));
    return () => { alive = false; };
  }, [doc.id]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const list = data?.despatches ?? [];
  const chosen = list.filter(d => selected.includes(d.id));
  const received = chosen.filter(d => d.received).length;
  const mixed = received > 0 && received < chosen.length;
  const diffs = useMemo(
    () => (chosen.length && data?.invoiceLines.length ? quantityDiffs(data.invoiceLines, chosen.flatMap(d => d.lines)) : []),
    [chosen, data?.invoiceLines],
  );
  const toggle = (id: string) => setSelected(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = mode === 'save'
        ? await fetch(`/api/einvoice/incoming/${doc.id}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ createSupplier: !!createSupplier, despatchIds: selected }) })
        : await fetch(`/api/einvoice/incoming/${doc.id}/despatches`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ despatchIds: selected }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || 'Kaydedilemedi'); return; }
      onDone(d);
    } finally { setBusy(false); }
  };

  const label = chosen.length === 0 ? 'İrsaliye seçin' : chosen.map(d => d.documentNo).join(', ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="İrsaliye bağla">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col border border-ink-200/80" data-testid="despatch-link-modal">
        <div className="flex items-center justify-between px-5 py-3 border-b border-ink-100">
          <h3 className="font-semibold text-ink-800">{mode === 'save' ? `${doc.documentNo} — alış olarak kaydet` : `${doc.documentNo} — irsaliyeler`}</h3>
          <button onClick={onClose} aria-label="Kapat" className="text-ink-400 hover:text-ink-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 overflow-y-auto space-y-3 text-sm">
          {!data ? (
            <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-brand-600" /></div>
          ) : (<>
            {list.length === 0 ? (
              <p className="text-ink-500">{doc.senderName ?? 'Bu tedarikçinin'} bağlanabilecek irsaliyesi yok.{mode === 'save' ? ' Fatura irsaliyesiz kaydedilir.' : ''}</p>
            ) : (<>
              <p className="text-ink-600">
                {mode === 'save'
                  ? `Bu tedarikçinin faturaya bağlanmamış ${list.filter(d => !d.linked).length} irsaliyesi var. Bu faturanın irsaliyelerini seçin.`
                  : 'Faturaya bağlı irsaliyeleri seçin; seçimi kaldırılan irsaliyenin bağı kalkar.'}
              </p>
              {/* Liste pencerenin içinde açılır (kaydırılabilir gövdede kırpılmasın) */}
              <div ref={ref}>
                <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} data-testid="despatch-select"
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 border border-ink-200 rounded-lg bg-white text-left hover:bg-ink-50">
                  <span className={`truncate ${chosen.length ? 'font-mono text-ink-800' : 'text-ink-400'}`}>{label}</span>
                  <ChevronDown className="w-4 h-4 text-ink-500 flex-shrink-0" />
                </button>
                {open && (
                  <ul role="listbox" aria-multiselectable="true" className="mt-1 max-h-64 overflow-y-auto bg-white border border-ink-200 rounded-lg shadow-sm py-1">
                    {list.map(d => (
                      <li key={d.id} role="option" aria-selected={selected.includes(d.id)}>
                        <label className="flex items-start gap-2 px-3 py-2 hover:bg-ink-50 cursor-pointer" data-testid="despatch-option">
                          <input type="checkbox" checked={selected.includes(d.id)} onChange={() => toggle(d.id)} className="mt-0.5" />
                          <span className="flex-1 min-w-0">
                            <span className="font-mono text-ink-800">{d.documentNo}</span>
                            <span className="text-ink-500"> · {formatDate(d.issueDate)} · {d.lines.length} kalem</span>
                            <span className="flex flex-wrap gap-1 mt-0.5">
                              {d.received
                                ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">Stoğa girdi</span>
                                : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-ink-100 text-ink-600">Stoğa alınmadı</span>}
                              {d.suggested && !d.linked && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">Faturada geçiyor</span>}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {chosen.length > 0 && !mixed && (
                <p className="text-xs text-ink-500" data-testid="despatch-stock-note">
                  {received === chosen.length
                    ? 'Stok irsaliyelerle girdi; faturanın kalemleri stoğu yeniden artırmaz.'
                    : 'Seçilen irsaliyeler stoğa alınmadı; stok faturanın kalem eşleştirmesiyle girer.'}
                </p>
              )}
              {mixed && (
                <div className="flex items-start gap-2 rounded-lg px-3 py-2 border bg-red-50 border-red-200 text-red-700" data-testid="despatch-mixed">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>Stoğa alınmış ve alınmamış irsaliye birlikte bağlanamaz. Önce şu irsaliyeleri kaydedin:{' '}
                    {chosen.filter(d => !d.received).map((d, k) => (
                      <span key={d.id}>{k ? ', ' : ''}<Link href={`/purchases/incoming/${d.id}`} className="font-mono underline">{d.documentNo}</Link></span>
                    ))}
                  </span>
                </div>
              )}
              {diffs.length > 0 && (
                <div className="rounded-lg px-3 py-2 border bg-amber-50 border-amber-200 text-amber-900" data-testid="despatch-diff">
                  <p className="font-medium flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Fatura ile irsaliye miktarları farklı</p>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {diffs.map((x, k) => (
                      <li key={k}><span className="font-medium">{x.name}</span>: fatura {qtyFmt(x.invoice)}, irsaliye {qtyFmt(x.despatch)}{x.unit ? ` ${x.unit}` : ''}</li>
                    ))}
                  </ul>
                  <p className="text-xs mt-1">Cariye faturadaki tutar işlenir.</p>
                </div>
              )}
            </>)}
          </>)}
          {err && (
            <div role="alert" className="flex items-start gap-2 rounded-lg px-3 py-2 border bg-red-50 border-red-200 text-red-700" data-testid="despatch-link-error">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span>{err}</span>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-ink-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-ink-600 border border-ink-200 rounded-lg hover:bg-ink-50">Vazgeç</button>
          <button onClick={submit} disabled={busy || !data || mixed} data-testid="despatch-link-save"
            className="px-4 py-2 text-sm bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-semibold disabled:opacity-50 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'save' ? (createSupplier ? 'Tedarikçi oluştur ve kaydet' : 'Alış olarak kaydet') : 'Kaydet'}
          </button>
        </div>
      </div>
    </div>
  );
}
