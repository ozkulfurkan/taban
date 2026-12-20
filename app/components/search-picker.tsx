'use client';

// Aranabilir seçim kutusu (müşteri, ürün): yazdıkça süzülür, seçilince kart olarak görünür.
// Yeni sipariş ve numune formları ortak kullanır.
import { useMemo, useState } from 'react';
import { Check, Search } from '@/app/components/icons';

const trLower = (s: string) => s.toLocaleLowerCase('tr');
export const inputCls = 'w-full px-3 py-2.5 border border-ink-200 rounded-lg text-base focus:ring-2 focus:ring-brand-600 outline-none bg-white';

/** Aranabilir seçim: yazdıkça süzülür, seçilince kart olarak görünür */
export default function SearchPicker({ items, value, onChange, placeholder, tid, empty, pinned, pinnedLabel }: {
  items: { id: string; label: string; sub?: string }[]; value: string; onChange: (id: string) => void;
  placeholder: string; tid: string; empty: string;
  /** Öne alınacak kayıtlar (ör. müşterinin son aldığı ürünler), sırasıyla; note satırın altında görünür */
  pinned?: { id: string; note?: string }[];
  /** Arama boşken öne alınanların başlığı */
  pinnedLabel?: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const chosen = items.find(i => i.id === value);
  const pinNote = useMemo(() => new Map((pinned ?? []).map((p, i) => [p.id, { i, note: p.note }])), [pinned]);
  const list = useMemo(() => {
    const t = trLower(q.trim());
    const hits = t ? items.filter(i => trLower(`${i.label} ${i.sub ?? ''}`).includes(t)) : items;
    if (!pinNote.size) return hits.slice(0, 8);
    const top = hits.filter(i => pinNote.has(i.id)).sort((a, b) => pinNote.get(a.id)!.i - pinNote.get(b.id)!.i);
    const rest = hits.filter(i => !pinNote.has(i.id));
    return [...top, ...rest].slice(0, 8);
  }, [items, q, pinNote]);
  const pinnedCount = list.filter(i => pinNote.has(i.id)).length;
  if (chosen) {
    return (
      <div className="flex items-center gap-3 rounded-xl border-2 border-brand-600 bg-brand-50 px-3 py-2.5" data-testid={`${tid}-chosen`}>
        <Check className="w-5 h-5 text-brand-700 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink-900 truncate">{chosen.label}</p>
          {chosen.sub && <p className="text-xs text-ink-500 truncate">{chosen.sub}</p>}
        </div>
        <button type="button" onClick={() => { onChange(''); setQ(''); setOpen(true); }} data-testid={`${tid}-change`}
          className="px-3 py-1.5 rounded-lg border border-ink-200 bg-white text-sm font-medium text-ink-700 hover:bg-ink-50">Değiştir</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Search className="w-4 h-4 text-ink-400 absolute left-3 top-3.5 pointer-events-none" />
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (list[0]) onChange(list[0].id); } }}
        placeholder={placeholder} data-testid={`${tid}-search`} role="combobox" aria-expanded={open} aria-controls={`${tid}-list`} autoComplete="off"
        className={`${inputCls} pl-9`} />
      {open && (
        <ul id={`${tid}-list`} className="absolute z-30 mt-1 w-full max-h-72 overflow-auto rounded-xl border border-ink-200 bg-white shadow-lg" role="listbox">
          {list.length === 0 && <li className="px-3 py-3 text-sm text-ink-500">{empty}</li>}
          {list.map((i, n) => (
            <li key={i.id} role="option" aria-selected={false}>
              {n === 0 && pinnedCount > 0 && pinnedLabel && (
                <div className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-brand-700 bg-brand-50/60" data-testid={`${tid}-pinned-head`}>{pinnedLabel}</div>
              )}
              {n === pinnedCount && pinnedCount > 0 && pinnedLabel && (
                <div className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400 border-t border-ink-100">Diğer</div>
              )}
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onChange(i.id); setOpen(false); }} data-testid={`${tid}-opt`}
                className="w-full text-left px-3 py-2.5 hover:bg-brand-50 border-b border-ink-100 last:border-0">
                <span className="font-medium text-ink-800">{i.label}</span>
                {i.sub && <span className="block text-xs text-ink-500">{i.sub}</span>}
                {pinNote.get(i.id)?.note && <span className="block text-xs text-brand-700" data-testid={`${tid}-pinned-note`}>{pinNote.get(i.id)!.note}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

