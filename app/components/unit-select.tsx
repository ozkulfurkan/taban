'use client';

// Birim seçimi: kısa listede (taban, hammaddeci) düz, uzun listede gruplu (lib/units.ts).
// Listede olmayan eski birim (current) kaybolmaz, "Kayıtlı birim" olarak seçili kalır.
import { unitOptions } from '@/lib/units';

const FLAT_MAX = 7;

export default function UnitSelect({ value, onChange, units, className, id, testid, current }: {
  value: string; onChange: (unit: string) => void; units: readonly string[];
  className?: string; id?: string; testid?: string; current?: string | null;
}) {
  const extra = current && !units.includes(current) ? current : null;
  return (
    <select id={id} value={value} onChange={e => onChange(e.target.value)} className={className} data-testid={testid} aria-label={id ? undefined : 'Birim'}>
      {units.length <= FLAT_MAX
        ? [...units, ...(extra ? [extra] : [])].map(u => <option key={u} value={u}>{u}</option>)
        : unitOptions(units, extra).map(g => (
          <optgroup key={g.label} label={g.label}>
            {g.units.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}
          </optgroup>
        ))}
    </select>
  );
}
