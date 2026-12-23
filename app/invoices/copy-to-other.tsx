'use client';

// Satış detayı → Diğer → "Farklı cariye kopyala": seçilen müşteriye yeni satış olarak açar.
// Farklı dövizli müşteride fiyatlar yeni satış ekranında güncel kurla çevrilir (lib/invoice-copy.ts).
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Modal from '@/app/components/modal';
import Picker from '@/app/components/search-picker';

export const copyInvoiceHref = (invoiceId: string) => `/invoices/new?copyFrom=${encodeURIComponent(invoiceId)}`;

export default function CopyToOther({ invoiceId, customerId, open, onClose }: { invoiceId: string; customerId: string; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [customers, setCustomers] = useState<{ id: string; name: string; phone?: string | null }[]>([]);
  const [target, setTarget] = useState('');

  useEffect(() => {
    if (!open || customers.length) return;
    fetch('/api/customers?minimal=true').then(r => r.json()).then(d => setCustomers(Array.isArray(d) ? d : [])).catch(() => {});
  }, [open, customers.length]);

  return (
      <Modal isOpen={open} onClose={onClose} title="Farklı cariye kopyala">
        <div className="space-y-4">
          <p className="text-sm text-ink-600">Kalemler seçtiğiniz müşteriye yeni satış olarak açılır. Müşterinin dövizi farklıysa fiyatlar güncel kurla çevrilir, özel fiyatı olan ürünlerde özel fiyat kullanılır.</p>
          <Picker items={customers.filter(c => c.id !== customerId).map(c => ({ id: c.id, label: c.name, sub: c.phone ?? undefined }))}
            value={target} onChange={setTarget} tid="copy-customer" placeholder="Müşteri adı yazın…" empty="Bu adla müşteri yok." />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-ink-200 text-sm">Vazgeç</button>
            <button type="button" disabled={!target} data-testid="copy-customer-go"
              onClick={() => router.push(`${copyInvoiceHref(invoiceId)}&customerId=${encodeURIComponent(target)}`)}
              className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-50">Kopyala</button>
          </div>
        </div>
      </Modal>
  );
}
