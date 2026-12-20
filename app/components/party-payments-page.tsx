'use client';

// Cari "Tümünü gör" sayfası: bütün ödeme / tahsilat hareketleri (çekler dahil) ve carinin bütün makbuzları.
// Üstteki bağlantı ve tarayıcının geri tuşu cari detay sayfasına döner.
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import PartyMovements from '@/app/components/party-movements';
import PartyReceipts from '@/app/components/party-receipts';
import { Loader2 } from '@/app/components/icons';

export default function PartyPaymentsPage({ side, id }: { side: 'customer' | 'supplier'; id: string }) {
  const [party, setParty] = useState<any>(null);
  const [cekler, setCekler] = useState<any[]>([]);
  const [error, setError] = useState('');
  const base = side === 'customer' ? 'customers' : 'suppliers';

  const load = useCallback(() => {
    Promise.all([
      fetch(`/api/${base}/${id}`).then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d?.error || 'Bulunamadı'); return d; }),
      fetch(`/api/cek?${side}Id=${id}&all=true`).then(r => r.json()).catch(() => ({})),
    ])
      .then(([d, c]) => { setParty(d); setCekler(c?.cekler || []); setError(''); })
      .catch(e => setError(e.message));
  }, [base, side, id]);
  useEffect(() => { load(); }, [load]);

  const isCustomer = side === 'customer';
  return (
    <AppShell>
      <div className="space-y-5">
        <BackLink href={`/${base}/${id}`} variant="button" label={`${isCustomer ? 'Müşteri' : 'Tedarikçi'} sayfasına dön`} />
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !party ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
        ) : (
          <>
            <div>
              <h1 className="page-title">{party.name}</h1>
              <p className="text-ink-500 text-sm">{isCustomer ? 'Tüm tahsilatlar, çekler ve makbuzlar' : 'Tüm ödemeler ve makbuzlar'}</p>
            </div>
            <PartyMovements side={side} party={party} payments={party.payments || []} cekler={cekler}
              title={isCustomer ? 'Tahsilatlar ve çekler' : 'Ödemeler'} emptyText="Kayıt yok" onChanged={load} />
            <PartyReceipts {...(isCustomer ? { customerId: id } : { supplierId: id })} showAll refreshKey={party} onChanged={load} emptyText="Bu cariye kesilmiş makbuz yok" />
          </>
        )}
      </div>
    </AppShell>
  );
}
