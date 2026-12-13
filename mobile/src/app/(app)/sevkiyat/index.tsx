import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Empty, ErrorState, Loading, Screen, Section, Segmented, T } from '@/components/ui';
import { useCanWrite } from '@/core/auth';
import { dispatchBadge, type DispatchListRow, type ReadyGroup } from '@/core/dispatch';
import { EDOC_STATUS, edocTone } from '@/core/einvoice';
import { fmt, formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { formatQty } from '@shared/order-units';

type Filter = 'all' | 'DRAFT' | 'POSTED';

// Sevkiyat: sevke hazır siparişler (müşteriye göre) ve sevk fişleri
export default function Sevkiyat() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const [filter, setFilter] = useState<Filter>('all');
  const ready = useApi<ReadyGroup[]>('/api/dispatches/ready');
  const list = useApi<DispatchListRow[]>('/api/dispatches', { status: filter === 'all' ? undefined : filter });
  const refresh = () => { void ready.refetch(); void list.refetch(); };

  return (
    <>
      <Stack.Screen options={{ title: 'Sevkiyat' }} />
      <Screen refreshing={list.isRefetching} onRefresh={refresh}>
        {canWrite ? <Button title="Yeni sevk fişi" icon="plus" onPress={() => router.push('/sevkiyat/yeni')} testID="sv-new" /> : null}

        {ready.data?.length ? (
          <Section title="Sevke hazır">
            {ready.data.map(g => (
              <Card key={g.customer.id} onPress={canWrite ? () => router.push({ pathname: '/sevkiyat/yeni', params: { customerId: g.customer.id } }) : undefined}
                style={{ gap: 4 }} testID="sv-ready">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>{g.customer.name}</T>
                  {canWrite ? <T color={c.primary} style={{ fontWeight: '600' }}>Fiş kes ›</T> : null}
                </View>
                <T variant="small">{g.orders.map(o => `${o.orderNo} · ${formatQty(o.totalQuantity, o.unit ?? 'çift')}`).join('  ·  ')}</T>
              </Card>
            ))}
          </Section>
        ) : null}

        <Section title="Sevk fişleri">
          <Segmented value={filter} onChange={setFilter}
            options={[{ value: 'all', label: 'Tümü' }, { value: 'DRAFT', label: 'İşlenmedi' }, { value: 'POSTED', label: 'Cariye işlendi' }]} />
          {list.isLoading ? <Loading />
            : list.error ? <ErrorState message={(list.error as Error).message} onRetry={refresh} />
            : !list.data?.length ? <Empty message="Henüz sevk fişi yok." />
            : list.data.map(r => {
              const b = dispatchBadge(r);
              return (
                <Card key={r.id} onPress={() => router.push(`/sevkiyat/${r.id}`)} style={{ gap: 4 }} testID="sv-list-row">
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <T style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{r.no}</T>
                    <Badge label={b.label} tone={b.tone} />
                  </View>
                  <T numberOfLines={1}>{r.customer.name}</T>
                  <T variant="small">{formatDate(r.date)} · {r.lineCount} kalem{r.vehiclePlate ? ` · ${r.vehiclePlate}` : ''}{r.total != null ? ` · ${fmt(r.total)} ${r.currency}` : ''}</T>
                  {r.edocument ? <View style={{ flexDirection: 'row' }}><Badge label={`e-İrsaliye · ${EDOC_STATUS[r.edocument.status] ?? r.edocument.status}`} tone={edocTone(r.edocument.status)} /></View> : null}
                </Card>
              );
            })}
        </Section>
      </Screen>
    </>
  );
}
