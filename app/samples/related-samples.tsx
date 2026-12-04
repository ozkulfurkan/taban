'use client';

// Cari ve ürün detayındaki "Numuneler" bölümü: bu müşteriye giden ya da bu ürünün gittiği son numuneler.
// Kullanıcının numune yetkisi yoksa (API 403) bölüm hiç görünmez.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { formatDate } from '@/lib/time';
import { PackageOpen, Plus } from '@/app/components/icons';
import { StatusBadge, qtyText } from './shared';

export default function RelatedSamples({ customerId, productId }: { customerId?: string; productId?: string }) {
  const { data: session } = useSession();
  const canCreate = !!session && (session.user as any)?.role !== 'VIEWER';
  const [data, setData] = useState<{ items: any[]; total: number } | null>(null);
  const filter = customerId ? `customerId=${encodeURIComponent(customerId)}` : `productId=${encodeURIComponent(productId ?? '')}`;

  useEffect(() => {
    fetch(`/api/samples?${filter}&status=all&limit=8&counts=0`).then(r => (r.ok ? r.json() : null)).then(setData).catch(() => setData(null));
  }, [filter]);

  if (!data) return null;
  return (
    <section className="card overflow-hidden" data-testid="related-samples">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-ink-100">
        <h2 className="font-semibold text-ink-800 text-sm flex items-center gap-2"><PackageOpen className="w-4 h-4 text-ink-500" /> Numuneler{data.total ? ` (${data.total})` : ''}</h2>
        <div className="flex gap-2">
          {canCreate && customerId && <Link href={`/samples/new?customerId=${customerId}`} className="btn-ghost text-xs px-2 py-1" data-testid="related-samples-new"><Plus className="w-3.5 h-3.5" /> Numune gönder</Link>}
          {data.total > 0 && <Link href={`/samples?${filter}`} className="btn-ghost text-xs px-2 py-1" data-testid="related-samples-all">Tümü</Link>}
        </div>
      </div>
      {data.items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-ink-500">{customerId ? 'Bu müşteriye numune gönderilmedi.' : 'Bu ürün numune olarak gönderilmedi.'}</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {data.items.map(s => (
            <li key={s.id}>
              <Link href={`/samples/${s.id}`} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-ink-50" data-testid="related-sample">
                <span className="font-medium text-brand-700 w-28 shrink-0">{s.no}</span>
                <span className="truncate flex-1 text-ink-700">
                  {customerId ? s.items.map((i: any) => i.description).join(', ') : s.recipient}
                </span>
                <span className="whitespace-nowrap text-ink-600">{qtyText(s.quantity, s.unit)}</span>
                <span className="whitespace-nowrap text-ink-500 w-24 text-right">{formatDate(s.sentAt ?? s.requestedAt)}</span>
                <StatusBadge status={s.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
