import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Empty, ErrorState, ListRow, Loading, Screen, Section, Segmented, T } from '@/components/ui';
import { useApi } from '@/core/query';
import { sampleQty } from '@/core/samples';
import { useTheme } from '@/hooks/use-theme';
import type { ReportRow } from '@shared/sample-rules';

type Group = 'customer' | 'product' | 'month';
type Report = { rows: ReportRow[]; totals: { sent: number; converted: number; rate: number; waiting: number; oldestWaitingDays: number; overdue: number; cost: number } };

const pct = (n: number) => `%${n.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;

// Numune raporu (bu yıl): gönderilen, siparişe dönüş oranı, bekleyen; müşteri, ürün ya da ay bazında
export default function NumuneRaporu() {
  const c = useTheme();
  const [group, setGroup] = useState<Group>('customer');
  const from = `${new Date().getFullYear()}-01-01`;
  const q = useApi<Report>('/api/samples/report', { groupBy: group, from });
  const t = q.data?.totals;

  return (
    <>
      <Stack.Screen options={{ title: 'Numune raporu' }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        <Segmented value={group} onChange={setGroup}
          options={[{ value: 'customer', label: 'Müşteri' }, { value: 'product', label: 'Ürün' }, { value: 'month', label: 'Ay' }]} />
        {q.isLoading ? <Loading /> : q.error || !t ? (
          <ErrorState message={(q.error as Error)?.message || 'Rapor alınamadı'} onRetry={() => { void q.refetch(); }} />
        ) : (
          <>
            <Card style={styles.grid} testID="sample-report-totals">
              <Metric label="Gönderilen" value={String(t.sent)} />
              <Metric label="Siparişe dönüş" value={`${pct(t.rate)} (${t.converted})`} color={c.success} testID="sample-report-rate" />
              <Metric label="Bekleyen" value={t.waiting ? `${t.waiting} · ${t.oldestWaitingDays} gün` : '0'} color={c.warning} />
              <Metric label="İade gecikti" value={String(t.overdue)} color={t.overdue ? c.danger : undefined} />
            </Card>
            <Section title={`Bu yıl · ${group === 'customer' ? 'müşteriye' : group === 'product' ? 'ürüne' : 'aya'} göre`}>
              {q.data!.rows.length === 0 ? <Empty message="Bu yıl numune yok." /> : q.data!.rows.map(r => (
                <ListRow key={r.key} testID={`sample-report-row-${r.key}`} title={r.label}
                  subtitle={`${r.sent} gönderildi · ${r.converted} siparişe döndü${r.waiting ? ` · ${r.waiting} bekliyor` : ''}${r.avgDaysToOrder != null ? ` · ort. ${r.avgDaysToOrder} gün` : ''}`}
                  right={r.sent ? pct(r.rate) : '—'} rightSub={r.sent ? sampleQty(r.quantity, r.unit) : undefined}
                  onPress={group === 'month' || r.key.startsWith('p:') || r.key.startsWith('d:') ? undefined
                    : () => router.push(group === 'customer' ? `/numune?customerId=${r.key}` : `/numune?productId=${r.key}`)} />
              ))}
            </Section>
            <T variant="small">Siparişe dönüş: numune bir siparişe bağlandıysa ya da müşteri gönderimden sonra numunedeki ürünü sipariş ettiyse sayılır.</T>
          </>
        )}
      </Screen>
    </>
  );
}

function Metric({ label, value, color, testID }: { label: string; value: string; color?: string; testID?: string }) {
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, gap: 2 }}>
      <T variant="small">{label}</T>
      <T style={{ fontSize: 20, fontWeight: '700' }} color={color} testID={testID}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({ grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 } });
