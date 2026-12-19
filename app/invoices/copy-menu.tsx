'use client';

// Satış detayı → Kopyala: aynı cariye ya da farklı bir müşteriye yeni satış olarak açar.
// Farklı dövizli müşteride fiyatlar yeni satış ekranında güncel kurla çevrilir (lib/invoice-copy.ts).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Modal from '@/app/components/modal';
import Picker from '@/app/components/search-picker';
import { Copy, ChevronDown } from '@/app/components/icons';

export default function CopyMenu({ invoiceId, customerId, className }: { invoiceId: string; customerId: string; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(false);
  const [customers, setCustomers] = useState<{ id: string; name: string; phone?: string | null }[]>([]);
  const [target, setTarget] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    if (!pick || customers.length) return;
    fetch('/api/customers?minimal=true').then(r => r.json()).then(d => setCustomers(Array.isArray(d) ? d : [])).catch(() => {});
  }, [pick, customers.length]);

  const base = `/invoices/new?copyFrom=${encodeURIComponent(invoiceId)}`;
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="invoice-copy" className={className}>
        <Copy className="w-4 h-4" /> Kopyala <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 left-0 w-56 rounded-xl border border-ink-200 bg-white shadow-lg py-1" role="menu">
          <button type="button" role="menuitem" data-testid="invoice-copy-same" onClick={() => router.push(base)}
            className="w-full text-left px-3 py-2.5 text-sm hover:bg-ink-50">Aynı cariye kopyala</button>
          <button type="button" role="menuitem" data-testid="invoice-copy-other" onClick={() => { setOpen(false); setPick(true); }}
            className="w-full text-left px-3 py-2.5 text-sm hover:bg-ink-50">Farklı cariye kopyala…</button>
        </div>
      )}
      <Modal isOpen={pick} onClose={() => setPick(false)} title="Farklı cariye kopyala">
        <div className="space-y-4">
          <p className="text-sm text-ink-600">Kalemler seçtiğiniz müşteriye yeni satış olarak açılır. Müşterinin dövizi farklıysa fiyatlar güncel kurla çevrilir, özel fiyatı olan ürünlerde özel fiyat kullanılır.</p>
          <Picker items={customers.filter(c => c.id !== customerId).map(c => ({ id: c.id, label: c.name, sub: c.phone ?? undefined }))}
            value={target} onChange={setTarget} tid="copy-customer" placeholder="Müşteri adı yazın…" empty="Bu adla müşteri yok." />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPick(false)} className="px-4 py-2 rounded-lg border border-ink-200 text-sm">Vazgeç</button>
            <button type="button" disabled={!target} data-testid="copy-customer-go"
              onClick={() => router.push(`${base}&customerId=${encodeURIComponent(target)}`)}
              className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50">Kopyala</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
