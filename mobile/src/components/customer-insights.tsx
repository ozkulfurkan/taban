import { View } from 'react-native';

import { Icon } from '@/components/icon';
import { T } from '@/components/ui';
import { money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { riskStatus } from '@shared/money';
import type { RecentProduct } from '@shared/recent-products';

// Müşteri seçilince: son aldığı ürünler (aramada öne alınır) ve risk limiti uyarısı (web ile aynı uçlar; kaydı engellemez)
export type CustomerRisk = { limit: number | null; balance: number; pendingCheques: number; risk: number; currency: string };

export function useRecentProducts(customerId: string | null | undefined) {
  const q = useApi<RecentProduct[]>(customerId ? `/api/customers/${customerId}/recent-products` : null, undefined, { retry: false });
  return Array.isArray(q.data) ? q.data : [];
}

export function useCustomerRisk(customerId: string | null | undefined) {
  const q = useApi<CustomerRisk>(customerId ? `/api/customers/${customerId}/risk` : null, undefined, { retry: false });
  return q.data && typeof q.data.risk === 'number' ? q.data : null;
}

export const lastBoughtText = (r: RecentProduct) => `Son aldı: ${new Date(r.lastDate).toLocaleDateString('tr-TR')}${r.count > 1 ? ` · ${r.count} kez` : ''}`;

/** Belgeyle (extra) risk limiti aşılıyor mu */
export function riskOver(risk: CustomerRisk | null, extra = 0) {
  return !!risk?.limit && riskStatus(risk.limit, risk.risk, extra).level === 'over';
}

/** Sarı (%90+) / kırmızı (aşım) uyarı şeridi */
export function RiskNote({ risk, extra = 0, testID = 'risk-note' }: { risk: CustomerRisk | null; extra?: number; testID?: string }) {
  const c = useTheme();
  if (!risk?.limit) return null;
  const st = riskStatus(risk.limit, risk.risk, extra);
  if (st.level !== 'near' && st.level !== 'over') return null;
  const over = st.level === 'over';
  const tone = over ? c.danger : c.warning;
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: tone, backgroundColor: over ? c.dangerSoft : c.warningSoft }}>
      <Icon name="alert" size={18} color={tone} />
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '600' }}>{over ? 'Risk limiti aşılıyor' : 'Risk limitine yaklaştı'}</T>
        <T variant="small">
          {extra > 0 ? 'Bu belgeyle risk' : 'Risk'} {money(st.total, risk.currency)} · limit {money(risk.limit, risk.currency)}{over ? ` (%${Math.round((st.total / risk.limit - 1) * 100)} aşım)` : ''}. Kayıt engellenmez.
        </T>
      </View>
    </View>
  );
}

/** Müşteri detayındaki risk çubuğu */
export function RiskBar({ limit, risk, currency }: { limit: number | null | undefined; risk: number; currency: string }) {
  const c = useTheme();
  if (!limit) return null;
  const st = riskStatus(limit, risk);
  const pct = Math.max(0, Math.min(100, (risk / limit) * 100));
  const color = st.level === 'over' ? c.danger : st.level === 'near' ? c.warning : c.success;
  return (
    <View style={{ gap: 6 }} testID="risk-bar">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T variant="small">Risk</T>
        <T variant="small" color={st.level === 'over' ? c.danger : undefined} style={{ fontWeight: '600' }}>{money(risk, currency)} / {money(limit, currency)}</T>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color }} />
      </View>
      {st.level === 'over' ? <T variant="small" color={c.danger}>Limit {money(st.over, currency)} aşıldı</T> : null}
    </View>
  );
}
