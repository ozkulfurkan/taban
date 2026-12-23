'use client';

// Numune ekranlarının ortak parçaları: durum rozeti, miktar yazımı, gün sayısı, liste verileri.
import { compareSizes } from '@/lib/sizes';
import { useEffect, useState } from 'react';
import { SAMPLE_STATUS_LABEL, type SampleStatus } from '@/lib/sample-rules';
import { fmtQty } from '@/lib/reports/registry';

const TONE: Record<SampleStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  PREPARING: 'bg-amber-50 text-amber-800 border-amber-200',
  SENT: 'bg-brand-50 text-brand-800 border-brand-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  ORDERED: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  CANCELLED: 'bg-ink-50 text-ink-500 border-ink-200',
};

export function StatusBadge({ status }: { status: string }) {
  const s = status as SampleStatus;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${TONE[s] ?? TONE.CANCELLED}`} data-testid="sample-status">
      {SAMPLE_STATUS_LABEL[s] ?? status}
    </span>
  );
}

export const qtyText = (q: number, unit: string) => fmtQty(q, unit || 'çift');

/** Talep ya da gönderimden bu yana geçen gün */
export function daysSince(d?: string | Date | null) {
  if (!d) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000));
}

/** Numara dağılımı: "38×2, 39×1" */
export function sizesText(sizes: unknown) {
  if (!sizes || typeof sizes !== 'object') return '';
  return Object.entries(sizes as Record<string, number>).sort(([a], [b]) => compareSizes(a, b)).map(([k, v]) => `${k}×${v}`).join(', ');
}

export type Opt = { id: string; label: string; sub?: string };
export type ProductLite = { id: string; name: string; code: string | null; unit: string; sized?: boolean | null; trackStock?: boolean; sizes: string[]; colors: string[]; parts?: { name: string; sortOrder?: number }[]; stock?: number; unitPrice?: number };

/** Filtre ve form için müşteri ve ürün listeleri */
export function usePickLists() {
  const [customers, setCustomers] = useState<Opt[]>([]);
  const [products, setProducts] = useState<ProductLite[]>([]);
  useEffect(() => {
    fetch('/api/customers?minimal=true').then(r => r.json()).then(d => {
      const list = Array.isArray(d) ? d : (d.customers ?? []);
      setCustomers(list.map((c: any) => ({ id: c.id, label: c.name, sub: c.phone ?? undefined })));
    }).catch(() => {});
    fetch('/api/products').then(r => r.json()).then(d => setProducts(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);
  return { customers, products, productOpts: products.map(p => ({ id: p.id, label: p.name, sub: p.code ?? undefined })) };
}
