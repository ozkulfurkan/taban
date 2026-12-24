import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { OrderRow } from '@/components/portal-order-row';
import { Chips } from '@/components/chips';
import { Empty, ErrorState, Loading } from '@/components/ui';
import type { PortalOrder } from '@/core/portal';
import { PORTAL_FILTERS, type PortalFilter } from '@/core/portal-orders';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/core/i18n';

// Siparişlerim: web portalıyla aynı süzgeçler (Bekleyen, Üretimde, Sevk edilen, İptal)
export default function Siparisler() {
  const t = useT();
  const c = useTheme();
  const q = useApi<PortalOrder[]>('/api/portal/me/orders');
  const [filter, setFilter] = useState<PortalFilter>('all');
  const rows = useMemo(() => (q.data ?? []).filter(o => PORTAL_FILTERS.find(f => f.key === filter)!.test(o.status)), [q.data, filter]);

  return (
    <>
      <Stack.Screen options={{ title: t('Siparişlerim') }} />
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: c.background }}
        data={q.isLoading || q.error ? [] : rows}
        keyExtractor={o => o.id}
        ListHeaderComponent={
          <View style={{ padding: 16 }}>
            <Chips value={filter} onChange={setFilter} options={PORTAL_FILTERS.map(f => ({ value: f.key, label: t(f.label) }))} testID="orders-filter" />
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? <Loading /> : q.error
            ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
            : <Empty message={filter === 'all' ? t('Henüz siparişiniz yok.') : t('Bu durumda sipariş yok.')} />
        }
        renderItem={({ item, index }) => <View style={{ backgroundColor: c.card }}><OrderRow order={item} first={index === 0} /></View>}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
      />
    </>
  );
}
