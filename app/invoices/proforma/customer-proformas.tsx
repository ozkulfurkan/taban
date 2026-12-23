'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDate } from '@/lib/time';
import ProformaBadge from './state-badge';

// Müşteri sayfası: satışa çevrilmemiş proformalar (yoksa hiçbir şey göstermez)
export default function CustomerProformas({ customerId }: { customerId: string }) {
  const [data, setData] = useState<{ items: any[]; total: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/proformas?customerId=${customerId}&open=1&limit=3`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setData(d); }).catch(() => {});
    return () => { live = false; };
  }, [customerId]);
  if (!data?.items?.length) return null;
  return (
    <section className="bg-white rounded-xl border border-ink-200 px-4 py-3" data-testid="customer-proformas" aria-label="Açık proformalar">
      <div className="flex items-center justify-between gap-3 mb-1">
        <p className="text-sm font-semibold text-ink-800">Açık proformalar <span className="font-normal text-ink-500">({data.total}) · bakiyeye dahil değil</span></p>
        <Link href={`/invoices/proforma?customerId=${customerId}`} className="text-xs font-medium text-brand-700 hover:underline">Tümü</Link>
      </div>
      <ul className="divide-y divide-ink-100">
        {data.items.map(p => (
          <li key={p.id}>
            <Link href={`/invoices/proforma/${p.id}`} className="flex items-center gap-3 py-2 text-sm hover:bg-ink-50">
              <span className="font-medium text-ink-800">{p.no}</span>
              <span className="text-ink-500 text-xs">{formatDate(p.date)}</span>
              <ProformaBadge p={p} />
              <span className="ml-auto font-semibold tabular-nums text-ink-800">{p.total.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-xs font-normal text-ink-400">{p.currency}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
