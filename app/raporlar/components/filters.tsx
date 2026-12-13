'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from '@/app/components/icons';
import { PERIOD_PRESETS, presetRange, type PeriodPreset } from '@/lib/reports/period';

export type Option = { id: string; label: string };

/** Aranabilir çoklu seçim (rapor filtreleri) */
export function MultiSelect({ label, options, value, onChange, testId }: {
  label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('tr');
    return (t ? options.filter(o => o.label.toLocaleLowerCase('tr').includes(t)) : options).slice(0, 300);
  }, [options, q]);
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)} data-testid={testId}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-sm bg-white ${value.length ? 'border-brand-400 text-brand-800' : 'border-ink-200 text-ink-600'}`}>
        <span className="truncate">{label}{value.length ? ` (${value.length})` : ''}</span>
        <ChevronDown className="w-4 h-4 flex-shrink-0" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] bg-white border border-ink-200 rounded-lg shadow-lg p-2">
          <div className="flex items-center gap-2 px-2 py-1.5 border border-ink-200 rounded-md mb-2">
            <Search className="w-4 h-4 text-ink-400" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Ara" className="flex-1 text-sm outline-none" />
          </div>
          <ul className="max-h-64 overflow-auto">
            {shown.length === 0 && <li className="px-2 py-1.5 text-sm text-ink-400">Sonuç yok</li>}
            {shown.map(o => (
              <li key={o.id}>
                <label className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-ink-50 cursor-pointer text-sm">
                  <input type="checkbox" checked={value.includes(o.id)} onChange={() => toggle(o.id)} className="accent-brand-700" />
                  <span className="truncate">{o.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {value.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 text-xs text-brand-700 hover:underline px-2">Seçimi temizle</button>
          )}
        </div>
      )}
    </div>
  );
}

/** Tarih önayarları + özel aralık */
export function PeriodPicker({ preset, from, to, onChange }: {
  preset: PeriodPreset; from: string; to: string; onChange: (v: { preset: PeriodPreset; from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="report-period">
      {PERIOD_PRESETS.map(p => (
        <button key={p.key} type="button"
          onClick={() => onChange(p.key === 'custom' ? { preset: 'custom', from, to } : { preset: p.key, ...presetRange(p.key) })}
          className={`px-2.5 py-1 rounded-lg text-sm font-medium border ${preset === p.key ? 'bg-brand-700 text-white border-brand-700' : 'bg-white text-ink-600 border-ink-200 hover:bg-ink-50'}`}>
          {p.label}
        </button>
      ))}
      {preset === 'custom' && (
        <span className="flex items-center gap-1.5">
          <input type="date" value={from} max={to} onChange={e => e.target.value && onChange({ preset, from: e.target.value, to })}
            className="px-2 py-1 border border-ink-200 rounded-lg text-sm" data-testid="report-from" />
          <span className="text-ink-400">–</span>
          <input type="date" value={to} min={from} onChange={e => e.target.value && onChange({ preset, from, to: e.target.value })}
            className="px-2 py-1 border border-ink-200 rounded-lg text-sm" data-testid="report-to" />
        </span>
      )}
    </div>
  );
}

/** Aktif filtre etiketleri: tek tıkla kaldırma, hepsini temizleme */
export function FilterChips({ chips, onClear }: { chips: Array<{ key: string; label: string; onRemove: () => void }>; onClear: () => void }) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="report-chips">
      {chips.map(c => (
        <span key={c.key} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-brand-50 text-brand-800 text-xs border border-brand-100">
          {c.label}
          <button type="button" onClick={c.onRemove} aria-label={`${c.label} filtresini kaldır`} className="p-0.5 rounded-full hover:bg-brand-100"><X className="w-3 h-3" /></button>
        </span>
      ))}
      <button type="button" onClick={onClear} className="text-xs text-ink-500 hover:text-brand-700 underline" data-testid="report-clear">Tümünü temizle</button>
    </div>
  );
}
