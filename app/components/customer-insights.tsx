'use client';

// Müşteri seçilince gelen ek bilgiler: son aldığı ürünler (ürün aramasında öne alınır) ve risk limiti uyarısı.
// Sipariş ve satış formları ortak kullanır. Uyarılar kaydı engellemez.
import { useEffect, useState } from 'react';
import { AlertTriangle } from '@/app/components/icons';
import type { RecentProduct } from '@/lib/recent-products';
import { riskStatus } from '@/lib/money';

export type CustomerRisk = { limit: number | null; balance: number; pendingCheques: number; risk: number; currency: string };

/** Müşterinin son 12 ayda aldığı ürünler (en yeni önce) */
export function useRecentProducts(customerId: string | null | undefined) {
  const [list, setList] = useState<RecentProduct[]>([]);
  useEffect(() => {
    setList([]);
    if (!customerId) return;
    let off = false;
    fetch(`/api/customers/${encodeURIComponent(customerId)}/recent-products`).then(r => (r.ok ? r.json() : [])).then(d => {
      if (!off && Array.isArray(d)) setList(d);
    }).catch(() => {});
    return () => { off = true; };
  }, [customerId]);
  return list;
}

/** Müşteri riski ve limiti (limit yoksa null döner, uyarı gösterilmez) */
export function useCustomerRisk(customerId: string | null | undefined) {
  const [risk, setRisk] = useState<CustomerRisk | null>(null);
  useEffect(() => {
    setRisk(null);
    if (!customerId) return;
    let off = false;
    fetch(`/api/customers/${encodeURIComponent(customerId)}/risk`).then(r => (r.ok ? r.json() : null)).then(d => {
      if (!off && d && typeof d.risk === 'number') setRisk(d);
    }).catch(() => {});
    return () => { off = true; };
  }, [customerId]);
  return risk;
}

export const lastBoughtNote = (r: RecentProduct) => `Son aldı: ${new Date(r.lastDate).toLocaleDateString('tr-TR')}${r.count > 1 ? ` · ${r.count} kez` : ''}`;

const fmt = (n: number, cur: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

/**
 * Risk uyarı şeridi: %90'a yaklaşınca sarı, aşınca kırmızı. `extra` bu belgenin tutarıdır (müşteri dövizinde);
 * siparişte tutar bilinmediğinden 0 verilir.
 */
export function RiskBanner({ risk, extra = 0, tid = 'risk-banner' }: { risk: CustomerRisk | null; extra?: number; tid?: string }) {
  if (!risk || !risk.limit) return null;
  const st = riskStatus(risk.limit, risk.risk, extra);
  if (st.level === 'ok' || st.level === 'none') return null;
  const over = st.level === 'over';
  const pct = Math.round((st.total / risk.limit - 1) * 100);
  return (
    <div role="status" data-testid={tid} data-level={st.level}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${over ? 'border-red-300 bg-red-50 text-red-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <p>
        {extra > 0 ? 'Bu belgeyle risk ' : 'Müşterinin riski '}
        <b>{fmt(st.total, risk.currency)}</b> {extra > 0 ? 'olacak' : ''}; limit <b>{fmt(risk.limit, risk.currency)}</b>
        {over ? <> (<b>%{pct}</b> aşım). Kayıt engellenmez.</> : ' (limite yaklaştı).'}
        {risk.pendingCheques > 0 && <span className="block text-xs opacity-80">Bakiye {fmt(risk.balance, risk.currency)} + tahsil edilmemiş çekler {fmt(risk.pendingCheques, risk.currency)}</span>}
      </p>
    </div>
  );
}

/** Müşteri detayındaki risk çubuğu */
export function RiskBar({ limit, risk, currency, pendingCheques }: { limit: number | null | undefined; risk: number; currency: string; pendingCheques?: number }) {
  if (!limit) return null;
  const st = riskStatus(limit, risk);
  const pct = Math.max(0, Math.min(100, (risk / limit) * 100));
  const color = st.level === 'over' ? 'bg-red-500' : st.level === 'near' ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="space-y-1.5" data-testid="risk-bar" data-level={st.level}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-ink-600">Risk</span>
        <span className={`font-semibold tabular-nums ${st.level === 'over' ? 'text-red-700' : 'text-ink-800'}`}>{fmt(risk, currency)} / {fmt(limit, currency)}</span>
      </div>
      <div className="h-2 rounded-full bg-ink-100 overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${pct}%` }} /></div>
      {st.level === 'over' && <p className="text-xs font-medium text-red-700">Limit {fmt(st.over, currency)} aşıldı</p>}
      {!!pendingCheques && pendingCheques > 0 && <p className="text-xs text-ink-500">Tahsil edilmemiş çekler dahil: {fmt(pendingCheques, currency)}</p>}
    </div>
  );
}
