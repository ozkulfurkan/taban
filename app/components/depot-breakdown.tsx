import Link from 'next/link';
import { ArrowRight } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';

/** Ürünün hangi depoda ne kadar olduğu; ek depo açılmadıysa görünmez */
export default function DepotBreakdown({ depots, unit, kind = 'product' }: { depots?: Array<{ id: string; name: string; quantity: number }>; unit: string; kind?: 'product' | 'material' }) {
  if (!depots?.length) return null;
  return (
    <div data-testid="depot-breakdown" data-kind={kind}>
      <p className="text-xs font-semibold text-ink-600 mb-1">Hangi depoda ne kadar var?</p>
      <ul className="divide-y divide-ink-100 text-sm">
        {depots.map(d => (
          <li key={d.id} className="flex items-center justify-between gap-3 py-1.5">
            <Link href={`/products/depolar/${d.id}`} className="text-ink-700 hover:underline truncate">{d.name}</Link>
            <span className={`font-semibold tabular-nums whitespace-nowrap ${d.quantity < 0 ? 'text-red-600' : 'text-ink-800'}`}>{formatQty(d.quantity, unit)}</span>
          </li>
        ))}
      </ul>
      <Link href="/products/depolar/tasi" className="inline-flex items-center gap-1 mt-1 text-xs font-semibold text-brand-700 hover:underline">Başka depoya taşı <ArrowRight className="w-3.5 h-3.5" /></Link>
    </div>
  );
}
