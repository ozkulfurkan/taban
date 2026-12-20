'use client';

// Cari "Makbuzlar" sayfası (cari detayındaki Makbuzlar butonu ve ödemeler tablosundaki "Tümünü gör"):
// makbuzu bekleyen kayıtlar (satırdan makbuz kes), kesilen makbuzlar (yazdır / sil) ve bütün ödeme hareketleri.
// Tarih aralığı üçünü birlikte süzer. Üstteki bağlantı ve tarayıcının geri tuşu cari detay sayfasına döner.
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import PartyMovements from '@/app/components/party-movements';
import PartyReceipts from '@/app/components/party-receipts';
import ReceiptPending from '@/app/components/receipt-pending';
import { Loader2, X } from '@/app/components/icons';

const input = 'px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';
const day = (d: string | Date) => new Date(d).toLocaleDateString('sv-SE'); // yyyy-mm-dd (yerel gün)

export default function PartyPaymentsPage({ side, id }: { side: 'customer' | 'supplier'; id: string }) {
  const [party, setParty] = useState<any>(null);
  const [cekler, setCekler] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tick, setTick] = useState(0);
  const base = side === 'customer' ? 'customers' : 'suppliers';

  const load = useCallback(() => {
    Promise.all([
      fetch(`/api/${base}/${id}`).then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d?.error || 'Bulunamadı'); return d; }),
      fetch(`/api/cek?${side}Id=${id}&all=true`).then(r => r.json()).catch(() => ({})),
    ])
      .then(([d, c]) => { setParty(d); setCekler(c?.cekler || []); setError(''); setTick(t => t + 1); })
      .catch(e => setError(e.message));
  }, [base, side, id]);
  useEffect(() => { load(); }, [load]);

  const inRange = (d: string | Date) => (!from || day(d) >= from) && (!to || day(d) <= to);
  const isCustomer = side === 'customer';
  const partyProps = isCustomer ? { customerId: id } : { supplierId: id };
  // Tedarikçide çekler ödeme satırıyla eşlenir; süzülmez (eşleşme kaybolmasın)
  const payments = (party?.payments || []).filter((p: any) => inRange(p.date));
  const shownCekler = isCustomer ? cekler.filter(c => inRange(c.islemTarihi)) : cekler;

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
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="page-title">Makbuzlar</h1>
                <p className="text-ink-500 text-sm">{party.name} · {isCustomer ? 'tahsilatlar, çekler' : 'ödemeler'} ve makbuzlar</p>
              </div>
              <div className="flex flex-wrap items-center gap-2" data-testid="date-filter">
                <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label="Başlangıç" className={input} />
                <span className="text-ink-400">–</span>
                <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label="Bitiş" className={input} />
                {(from || to) && (
                  <button onClick={() => { setFrom(''); setTo(''); }} aria-label="Tarih süzgecini temizle"
                    className="p-2 rounded-lg text-ink-500 hover:bg-ink-100"><X className="w-4 h-4" /></button>
                )}
              </div>
            </div>
            <ReceiptPending {...partyProps} partyName={party.name} from={from} to={to} refreshKey={tick} onIssued={load} />
            <PartyReceipts {...partyProps} showAll from={from} to={to} refreshKey={tick} onChanged={load} emptyText="Bu dönemde kesilmiş makbuz yok" />
            <PartyMovements side={side} party={party} payments={payments} cekler={shownCekler}
              title={isCustomer ? 'Tahsilatlar ve çekler' : 'Ödemeler'} emptyText="Kayıt yok" onChanged={load} />
          </>
        )}
      </div>
    </AppShell>
  );
}
