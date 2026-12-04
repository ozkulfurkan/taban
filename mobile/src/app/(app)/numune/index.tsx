import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Picker } from '@/components/picker';
import { Badge, Button, Empty, ErrorState, Field, Loading, T } from '@/components/ui';
import { useCanWrite } from '@/core/auth';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { SAMPLE_TABS, sampleQty, sampleTone, statusLabel, waitingDays, type SampleCounts, type SampleRow, type SampleTab } from '@/core/samples';
import { useTheme } from '@/hooks/use-theme';

type Opt = { id: string; name: string; code?: string | null; phone?: string | null };

// Numuneler: kim bekliyor, kime ne gitti. Durum çipleri, müşteri / ürün filtresi, arama.
export default function Numuneler() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const params = useLocalSearchParams<{ customerId?: string; productId?: string }>();
  const [tab, setTab] = useState<SampleTab>(params.customerId || params.productId ? 'all' : 'bekleyen');
  const [customerId, setCustomerId] = useState(params.customerId ?? '');
  const [productId, setProductId] = useState(params.productId ?? '');
  const [q, setQ] = useState('');
  const [picker, setPicker] = useState<'customer' | 'product' | null>(null);
  const customers = useApi<Opt[]>(picker === 'customer' || customerId ? '/api/customers' : null, { minimal: 'true' });
  const products = useApi<Opt[]>(picker === 'product' || productId ? '/api/products' : null);
  const list = useApi<{ items: SampleRow[]; total: number; counts: SampleCounts | null }>('/api/samples', {
    status: tab, customerId: customerId || undefined, productId: productId || undefined, q: q.trim() || undefined, limit: 100,
  });
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const counts = list.data?.counts;
  const customerName = customers.data?.find(x => x.id === customerId)?.name;
  const productName = products.data?.find(x => x.id === productId)?.name;

  const header = (
    <View style={{ padding: 16, gap: 12 }}>
      {counts ? (
        <View style={styles.counts}>
          {([['bekleyen', 'Bekleyen', counts.waiting, c.warning], ['musteride', 'Müşteride', counts.atCustomer, c.primary],
            ['iade-gecikti', 'İade gecikti', counts.overdue, c.danger], ['sonuclanan', 'Bu ay sipariş', counts.orderedThisMonth, c.success]] as const).map(([k, label, n, color]) => (
            <Pressable key={k} onPress={() => setTab(k)} testID={`sample-count-${k}`}
              style={[styles.count, { backgroundColor: c.card, borderColor: tab === k ? c.primary : c.border }]}>
              <T variant="small">{label}</T>
              <T style={{ fontSize: 22, fontWeight: '700' }} color={color}>{n}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SAMPLE_TABS.map(t => {
          const on = t.key === tab;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`sample-tab-${t.key}`}
              style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
              <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{t.label}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <FilterChip label={customerId ? customerName ?? 'Müşteri' : 'Müşteri'} on={!!customerId} testID="sample-filter-customer"
          onPress={() => (customerId ? setCustomerId('') : setPicker('customer'))} />
        <FilterChip label={productId ? productName ?? 'Ürün' : 'Ürün'} on={!!productId} testID="sample-filter-product"
          onPress={() => (productId ? setProductId('') : setPicker('product'))} />
      </View>
      <Field label="Ara" value={q} onChangeText={setQ} placeholder="No, aday, ürün" testID="sample-search" />
      {canWrite ? <Button title="Yeni numune" icon="plus" onPress={() => router.push('/numune/yeni')} testID="sample-new" /> : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{
        title: 'Numuneler',
        headerRight: () => (
          <Pressable onPress={() => router.push('/numune/rapor')} hitSlop={12} accessibilityRole="button" testID="sample-report-open">
            <T color={c.primary} style={{ fontWeight: '600' }}>Rapor</T>
          </Pressable>
        ),
      }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        data={list.isLoading || list.error ? [] : rows}
        keyExtractor={s => s.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); }} />}
        ListEmptyComponent={list.isLoading ? <Loading /> : list.error
          ? <ErrorState message={(list.error as Error).message} onRetry={() => { void list.refetch(); }} />
          : <Empty message={customerId || productId || q ? 'Bu filtrelere uyan numune yok.' : 'Bu sekmede numune yok.'} />}
        renderItem={({ item: s }) => {
          const days = waitingDays(s);
          return (
            <Pressable onPress={() => router.push(`/numune/${s.id}`)} accessibilityRole="button" testID={`sample-row-${s.id}`}
              style={({ pressed }) => [styles.row, { backgroundColor: c.card, borderBottomColor: c.border }, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T style={{ fontWeight: '600' }} numberOfLines={1}>{s.recipient}{s.customer ? '' : ' · aday'}</T>
                <T variant="small" numberOfLines={1}>{s.no} · {s.items.map(i => i.description).join(', ')}</T>
                <T variant="small" numberOfLines={1}>
                  {s.sentAt ? `Gönderim ${formatDate(s.sentAt)}` : `Talep ${formatDate(s.requestedAt)}`}{days != null ? ` · ${days} gün` : ''}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T variant="money" testID={`sample-qty-${s.id}`}>{sampleQty(s.quantity, s.unit)}</T>
                <Badge label={s.overdue ? 'İade gecikti' : statusLabel(s.status)} tone={s.overdue ? 'danger' : sampleTone(s.status)} />
              </View>
            </Pressable>
          );
        }}
      />
      <Picker visible={picker === 'customer'} title="Müşteri" loading={customers.isLoading} onClose={() => setPicker(null)}
        items={(customers.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.phone ?? undefined }))}
        onPick={id => { setCustomerId(id); setPicker(null); }} />
      <Picker visible={picker === 'product'} title="Ürün" loading={products.isLoading} onClose={() => setPicker(null)}
        items={(products.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.code ?? undefined, search: `${x.code ?? ''} ${x.name}` }))}
        onPick={id => { setProductId(id); setPicker(null); }} />
    </>
  );
}

function FilterChip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID: string }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button"
      style={[styles.chip, { flex: 1, borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
      <T color={on ? c.primary : c.textSecondary} numberOfLines={1} style={{ fontWeight: '600', textAlign: 'center' }}>{on ? `${label} ✕` : `${label} seç`}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  count: { flexBasis: '47%', flexGrow: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 10, gap: 2 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
