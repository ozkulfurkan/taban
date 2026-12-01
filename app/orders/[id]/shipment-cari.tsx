'use client';

// G-23: sipariş detayında her sevkiyatın cari durumu. Her sevkiyat ayrı bir satış olarak cariye işlenir:
// işlendi → satış no; fiyat bekliyor → eksik fiyatlar burada girilir; fişi olmayan eski sevkiyat → "Cariye işle" fişi açar.
import Link from 'next/link';
import { useState } from 'react';
import DecimalInput from '@/app/components/decimal-input';
import { CheckCircle, Loader2, Receipt } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';

type Missing = { i: number; name: string; qty: number; unit: string | null; unitPrice?: number | null };
export type ShipmentCariInfo = {
  id: string; invoiceId?: string | null;
  dispatch?: { id: string; no: string; status: string; invoiceId: string | null; invoiceNo: string | null; missing: Missing[] } | null;
};

export function ShipmentCari({ orderId, s, orderInvoiced, onDone }: { orderId: string; s: ShipmentCariInfo; orderInvoiced: boolean; onDone: () => void }) {
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const d = s.dispatch;
  const invoiceId = d?.invoiceId ?? s.invoiceId ?? null;

  if (invoiceId) {
    return (
      <Link href={`/invoices/${invoiceId}`} data-testid="shipment-cari-posted"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline">
        <CheckCircle className="w-3.5 h-3.5" /> Cariye işlendi{d?.invoiceNo ? ` · ${d.invoiceNo}` : ''}{d ? ` (Sevk fişi ${d.no})` : ''}
      </Link>
    );
  }
  if (orderInvoiced) return <p className="text-xs text-ink-500">Sipariş satışa çevrildi; sevkiyat ayrıca cariye işlenmez.</p>;

  const post = async () => {
    setBusy(true); setMsg('');
    const body = { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])) };
    const r = await fetch(`/api/orders/${orderId}/shipments/${s.id}/post`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(j?.error || 'Cariye işlenemedi'); return; }
    if (!j.posted) setMsg(j.reason || 'Cariye işlenemedi');
    onDone();
  };
  const missing = d?.missing ?? [];
  const needPrice = missing.filter(m => m.unitPrice === null);

  return (
    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2" data-testid="shipment-cari-pending">
      <p className="text-xs font-medium text-amber-800">
        Cariye işlenmedi{d ? <> · <Link href={`/sevkiyat/${d.id}`} className="underline">Sevk fişi {d.no}</Link></> : ''}
        {needPrice.length > 0 && ' · fiyat bekliyor'}
      </p>
      {needPrice.map(m => (
        <div key={m.i} className="flex items-center gap-2 text-xs">
          <span className="flex-1 truncate text-ink-700">{m.name} · {formatQty(m.qty, m.unit)}</span>
          <DecimalInput value={prices[m.i] ?? ''} onChange={e => setPrices(p => ({ ...p, [m.i]: e.target.value }))} placeholder="Birim fiyat"
            data-testid={`shipment-cari-price-${m.i}`} className="w-28 px-2 py-1 border border-ink-200 rounded text-right bg-white" />
        </div>
      ))}
      <button type="button" onClick={post} disabled={busy || needPrice.some(m => !prices[m.i])} data-testid="shipment-cari-post"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white rounded-lg text-xs font-medium">
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5" />} Cariye işle
      </button>
      {msg && <p className="text-xs text-red-600" data-testid="shipment-cari-msg">{msg}</p>}
    </div>
  );
}
