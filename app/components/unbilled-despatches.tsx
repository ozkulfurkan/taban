'use client';

// Cari detayında "Faturalaşmamış İrsaliyeler" tablosu (Önceki Alışlar / Önceki Satışlar ile aynı görünüm).
//  - Tedarikçi: stoğa alınmış ama henüz bir faturaya bağlanmamış gelen e-irsaliyeler → irsaliye detayı
//  - Müşteri: kesilmiş ama satışa (cariye) işlenmemiş sevk fişleri / e-irsaliyeler → sevk fişi detayı
// Kayıt yoksa bölüm görünmez.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
const day = (d: string) => new Date(d).toLocaleDateString('tr-TR');

const EDOC_LABEL: Record<string, string> = {
  QUEUED: 'Gönderiliyor', SENT: 'Gönderildi', ACCEPTED: 'Kabul edildi', REJECTED: 'Reddedildi', ERROR: 'Hata', CANCELLED: 'İptal', PORTAL_DELETED: 'Portaldan silindi',
};

type Row = { id: string; href: string; date: string; no: string; middle: React.ReactNode; status: React.ReactNode };

function Table({ rows, middleLabel, testId }: { rows: Row[]; middleLabel: string; testId: string }) {
  const router = useRouter();
  if (!rows.length) return null;
  return (
    <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" data-testid={testId}>
      <div className="flex items-center justify-between px-5 py-3 bg-ink-50 border-b border-ink-200">
        <h2 className="section-title">Faturalaşmamış İrsaliyeler</h2>
        <span className="text-xs text-ink-500">{rows.length} irsaliye</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-ink-500 font-medium border-b bg-ink-50">
              <th className="px-4 py-2 text-left">Tarih</th>
              <th className="px-4 py-2 text-left">İrsaliye No</th>
              <th className="px-4 py-2 text-right">{middleLabel}</th>
              <th className="px-4 py-2 text-left">Durum</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} onClick={() => router.push(r.href)} data-testid={`${testId}-row`}
                className="border-b border-ink-100 cursor-pointer transition-colors hover:bg-brand-50/30">
                <td className="px-4 py-2.5 text-ink-500 whitespace-nowrap">{day(r.date)}</td>
                <td className="px-4 py-2.5 font-medium text-brand-700 whitespace-nowrap font-mono">{r.no}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">{r.middle}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function useList<T>(url: string) {
  const [list, setList] = useState<T[]>([]);
  useEffect(() => {
    let alive = true;
    fetch(url).then(r => (r.ok ? r.json() : [])).then(d => { if (alive && Array.isArray(d)) setList(d); }).catch(() => {});
    return () => { alive = false; };
  }, [url]);
  return list;
}

/** Tedarikçi detayı: faturası beklenen gelen e-irsaliyeler */
export function SupplierUnbilledDespatches({ supplierId }: { supplierId: string }) {
  const list = useList<{ id: string; documentNo: string; issueDate: string; lineCount: number; totalQty: number }>(`/api/suppliers/${supplierId}/despatches`);
  return (
    <Table testId="supplier-unbilled" middleLabel="Kalem / Miktar" rows={list.map(d => ({
      id: d.id, href: `/purchases/incoming/${d.id}`, date: d.issueDate, no: d.documentNo,
      middle: <span className="text-ink-700">{d.lineCount} kalem · <span className="tabular-nums">{qty(d.totalQty)}</span></span>,
      status: <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">Fatura bekleniyor</span>,
    }))} />
  );
}

/** Müşteri detayı: satışa işlenmemiş sevk fişleri / e-irsaliyeler */
export function CustomerUnbilledDispatches({ customerId }: { customerId: string }) {
  const list = useList<{ id: string; no: string; date: string; total: number; currency: string; edocument: { id: string; documentNo: string | null; status: string } | null }>(`/api/customers/${customerId}/dispatches`);
  return (
    <Table testId="customer-unbilled" middleLabel="Tutar" rows={list.map(d => ({
      id: d.id, href: `/sevkiyat/${d.id}`, date: d.date, no: d.edocument?.documentNo || d.no,
      middle: <span className="font-semibold text-ink-800">{money(d.total)}<span className="text-xs font-normal text-ink-400 ml-1">{d.currency}</span></span>,
      status: (
        <span className="inline-flex flex-wrap gap-1">
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">Cariye işlenmedi</span>
          {d.edocument
            ? <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-medium">e-İrsaliye: {EDOC_LABEL[d.edocument.status] ?? d.edocument.status}</span>
            : <span className="px-2 py-0.5 rounded-full bg-ink-100 text-ink-600 text-xs font-medium">Sevk fişi</span>}
        </span>
      ),
    }))} />
  );
}
