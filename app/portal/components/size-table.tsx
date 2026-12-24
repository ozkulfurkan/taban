'use client';
import { compareSizes } from '@/lib/sizes';
import { usePortalText } from '@/lib/i18n/portal';
import DecimalInput from '@/app/components/decimal-input';

const ALL_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];

interface SizeTableProps {
  value: Record<string, number>;
  onChange?: (val: Record<string, number>) => void;
  readOnly?: boolean;
  sizes?: string[];
}

export default function SizeTable({ value, onChange, readOnly = false, sizes: sizesProp }: SizeTableProps) {
  const { tp } = usePortalText();
  // Listede olmayan ama adet yazılmış bedenler de gösterilir (S, M, L ya da 35 gibi); hiçbiri listede değilse yalnız onlar
  const base = (sizesProp && sizesProp.length > 0) ? sizesProp : ALL_SIZES;
  const filled = Object.keys(value).filter(k => Number(value[k]) > 0);
  const extra = filled.filter(k => !base.includes(k));
  const SIZES = !extra.length ? base
    : !sizesProp?.length && extra.length === filled.length ? [...extra].sort(compareSizes)
    : [...base, ...extra].sort(compareSizes);
  const total = SIZES.reduce((s, sz) => s + (Number(value[sz]) || 0), 0);

  const handleChange = (size: string, raw: string) => {
    const num = parseInt(raw) || 0;
    onChange?.({ ...value, [size]: num });
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-ink-50">
            {SIZES.map(sz => (
              <th key={sz} className="px-2 py-2 text-center font-semibold text-ink-600 border border-ink-200 min-w-[52px]">
                {sz}
              </th>
            ))}
            <th className="px-3 py-2 text-center font-bold text-ink-700 border border-ink-200 bg-brand-50 min-w-[60px]">
              {tp('Toplam')}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {SIZES.map(sz => (
              <td key={sz} className="border border-ink-200 p-1">
                {readOnly ? (
                  <div className="text-center py-1 font-medium text-ink-700">
                    {value[sz] || 0}
                  </div>
                ) : (
                  <DecimalInput
                    integer
                    min="0"
                    value={value[sz] || ''}
                    onChange={e => handleChange(sz, e.target.value)}
                    placeholder="0"
                    className="w-full text-center py-1.5 border-0 outline-none bg-transparent focus:bg-brand-50 rounded text-ink-700 font-medium"
                  />
                )}
              </td>
            ))}
            <td className="border border-ink-200 p-1 bg-brand-50">
              <div className="text-center py-1 font-bold text-brand-800">{total}</div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
