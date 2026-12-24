'use client';

// Depo seçimi. Yalnız ek depo açmış firmada görünür; seçilmezse Ana Depo.
import { useEffect, useState } from 'react';

export type Depot = { id: string; name: string };

/** Firmanın açık ek depoları (Ana Depo hariç); boşsa ekranda depo seçimi çıkmaz */
export function useDepots(enabled = true): Depot[] {
  const [depots, setDepots] = useState<Depot[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch('/api/warehouses').then(r => (r.ok ? r.json() : [])).then(d => { if (live && Array.isArray(d)) setDepots(d); }).catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  return depots;
}

/** Kayıtta seçili ama sonradan kapatılmış depo da listede kalır */
export const withCurrent = (depots: Depot[], current?: Depot | null) => (current && !depots.some(d => d.id === current.id) ? [...depots, current] : depots);

export default function DepotSelect({ depots, value, onChange, label, testId = 'depot-select', className = '' }: {
  depots: Depot[]; value: string; onChange: (id: string) => void; label: string; testId?: string; className?: string;
}) {
  if (!depots.length) return null;
  return (
    <label className={`block text-xs font-medium text-ink-600 ${className}`}>{label}
      <select value={value} onChange={e => onChange(e.target.value)} data-testid={testId}
        className="mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white text-ink-800 font-normal outline-none focus:ring-2 focus:ring-brand-500">
        <option value="">Ana Depo</option>
        {depots.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
    </label>
  );
}
