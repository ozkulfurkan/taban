'use client';

// Ürün formundaki seçenekler: "Bedenli ürün", "Stok takibi" ve birim çevrimi (1 koli = 12 adet) (taban üreticisi ve hammaddecide gösterilmez).
import DecimalInput from './decimal-input';
import UnitSelect from './unit-select';
import { ALL_UNIT_KEYS } from '@/lib/units';
import { canBeSized, isSized } from '@/lib/sizes';

export default function ProductOptions({ unit, sized, trackStock, onSized, onTrackStock, pack, onPack }: {
  unit: string; sized: boolean | null; trackStock: boolean;
  onSized: (v: boolean) => void; onTrackStock: (v: boolean) => void;
  pack: { unit: string; size: string }; onPack: (v: { unit: string; size: string }) => void;
}) {
  const row = 'flex items-start gap-2.5 cursor-pointer select-none';
  const box = 'w-4 h-4 mt-0.5 rounded border-ink-300 text-brand-700';
  return (
    <>
      {canBeSized(unit) && <label className={row}>
        <input type="checkbox" className={box} checked={isSized({ unit, sized })} onChange={e => onSized(e.target.checked)} data-testid="product-sized" />
        <span className="text-sm text-ink-800">Bedenli ürün
          <span className="block text-xs text-ink-500">Siparişte miktar beden beden girilir (S, M, L, 38, 40…). Stok ürün sayfasında beden beden de izlenir.</span></span>
      </label>}
      <label className={row}>
        <input type="checkbox" className={box} checked={trackStock} onChange={e => onTrackStock(e.target.checked)} data-testid="product-track-stock" />
        <span className="text-sm text-ink-800">Stok takibi
          <span className="block text-xs text-ink-500">Danışmanlık, montaj, nakliye gibi hizmet kalemlerinde kapatın.</span></span>
      </label>
      <label className={row}>
        <input type="checkbox" className={box} checked={!!pack.unit} data-testid="product-pack"
          onChange={e => onPack(e.target.checked ? { unit: unit === 'koli' ? 'adet' : 'koli', size: '' } : { unit: '', size: '' })} />
        <span className="text-sm text-ink-800">İkinci birim
          <span className="block text-xs text-ink-500">Koliyle alıp adetle satmak gibi. Alışta ve satışta iki birimden biri seçilir; stok {unit} olarak tutulur.</span></span>
      </label>
      {pack.unit && (
        <div className="flex items-center gap-2 pl-6 text-sm text-ink-700 flex-wrap">
          <span>1</span>
          <UnitSelect value={pack.unit} units={ALL_UNIT_KEYS.filter(k => k !== unit)} onChange={u => onPack({ ...pack, unit: u })} testid="product-pack-unit" className="w-36 px-2 py-1.5 border border-ink-200 rounded-lg text-sm bg-white" />
          <span>=</span>
          <DecimalInput min={0} value={pack.size} onChange={e => onPack({ ...pack, size: e.target.value })} aria-label={`1 ${pack.unit} kaç ${unit}`} data-testid="product-pack-size"
            className="w-24 px-2 py-1.5 border border-ink-200 rounded-lg text-sm text-right" />
          <span>{unit}</span>
        </div>
      )}
    </>
  );
}
