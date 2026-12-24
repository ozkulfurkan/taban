'use client';

// Ürünün stok hareketleri: alış, satış, üretim, fason, düzeltme ve depolar arası taşıma. Ek depo açıldıysa deposuyla.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';

type Move = { id: string; date: string; type: string; party: string; invoiceNo: string | null; qty: number; notes?: string | null; depot?: string; href?: string };
const KIND: Record<string, [string, string]> = {
  satis: ['Satış', 'bg-red-100 text-red-700'], alis: ['Alış', 'bg-brand-100 text-brand-800'], alis_iade: ['Alış iadesi', 'bg-amber-100 text-amber-800'],
  iade: ['Müşteri iadesi', 'bg-emerald-100 text-emerald-700'], tasima: ['Taşındı', 'bg-sky-100 text-sky-800'],
};
const STEP = 10;

export default function StockMoves({ productId, unit, refresh }: { productId: string; unit: string; refresh: number }) {
  const [rows, setRows] = useState<Move[] | null>(null);
  const [limit, setLimit] = useState(STEP);
  useEffect(() => {
    let live = true;
    fetch(`/api/products/${productId}/ekstre?depo=1`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setRows(Array.isArray(d?.entries) ? d.entries : []); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [productId, refresh]);
  const depots = !!rows?.some(r => r.depot);

  return (
    <section className="bg-white rounded-xl shadow-card overflow-hidden self-start border border-ink-200/80" data-testid="stock-moves">
      <h2 className="section-title px-4 py-3 border-b border-ink-100 bg-ink-50">Stok hareketleri</h2>
      {!rows ? (
        <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-brand-700" /></div>
      ) : !rows.length ? (
        <p className="text-center py-8 text-ink-500 text-sm">Henüz hareket yok. Alış, satış ve üretim kaydedildikçe burada görünür.</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {rows.slice(0, limit).map(e => {
            const [label, tone] = KIND[e.type] ?? [e.party, 'bg-ink-100 text-ink-700'];
            const text = [KIND[e.type] ? e.party : null, e.notes].filter(Boolean).join(' · ');
            const moved = e.type === 'tasima';
            return (
              <li key={e.id} className="flex items-start gap-3 px-4 py-2.5 text-sm" data-testid="stock-move">
                <span className="text-xs text-ink-500 whitespace-nowrap pt-0.5 w-20">{new Date(e.date).toLocaleDateString('tr-TR')}</span>
                <div className="min-w-0 flex-1">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold mr-2 ${tone}`}>{label}</span>
                  <span className="text-ink-700 break-words">{text}</span>
                  {e.invoiceNo && (e.href ? <Link href={e.href} className="ml-2 text-xs text-brand-700 hover:underline">{e.invoiceNo}</Link> : <span className="ml-2 text-xs text-ink-500">{e.invoiceNo}</span>)}
                  {depots && e.depot && <span className="block text-xs text-ink-500 mt-0.5">{e.depot}</span>}
                </div>
                <span className={`font-semibold tabular-nums whitespace-nowrap ${moved ? 'text-ink-600' : e.qty > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{!moved && e.qty > 0 ? '+' : ''}{formatQty(e.qty, unit)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {!!rows && rows.length > limit && (
        <button type="button" onClick={() => setLimit(l => l + STEP * 3)} className="w-full py-2.5 border-t border-ink-100 text-sm font-semibold text-brand-700 hover:bg-ink-50">Daha fazla göster ({rows.length - limit})</button>
      )}
    </section>
  );
}
