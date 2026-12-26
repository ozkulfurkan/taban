// Listede açılan satış / alış kalemlerinin altındaki toplam satırları (lib/doc-totals-rows.ts)
import type { TotalRow } from '@/lib/doc-totals-rows';

const money = (v: number) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Birim fiyat: en çok 4 hane (2,6667), iki haneli fiyat aynı kalır */
export const linePrice = (v: number) => v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export default function DocTotalsRows({ rows, currency, pad = 'px-3' }: { rows: TotalRow[]; currency: string; pad?: string }) {
  return (
    <tfoot className="bg-white border-t border-ink-200" data-testid="line-totals">
      {rows.map(r => (
        <tr key={r.key} className={r.key === 'total' ? 'font-semibold text-ink-800' : 'text-ink-500'}>
          <td colSpan={2} className={`${pad} py-1.5 text-right`}>{r.label}</td>
          <td className={`${pad} py-1.5 text-right whitespace-nowrap`}>
            {money(r.amount)}{r.key === 'total' && <span className="font-normal text-ink-400 ml-1">{currency}</span>}
          </td>
        </tr>
      ))}
    </tfoot>
  );
}
