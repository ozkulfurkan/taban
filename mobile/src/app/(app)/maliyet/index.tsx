import { Stack, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import type { SavedMix } from '@/components/cost-mix-form';
import { num } from '@/components/cost-ui';
import { Icon } from '@/components/icon';
import { Button, Empty, ErrorState, Field, ListRow, Loading } from '@/components/ui';
import { useCanWrite, useProfile } from '@/core/auth';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { calcSaved } from '@shared/material-calc';
import { matchesText } from '@shared/search';

type Cost = { id: string; name: string; code: string | null; currency: string; unitPrice: number; cost: number; margin: number | null; partCount: number; rateMissing: boolean };
type Row = { id: string; title: string; subtitle: string; right: string; rightSub?: string };

// Maliyet Hesaplama: tabancıda ürünlerin çift maliyeti ve kârı, hammaddecide kayıtlı karışımların kg maliyeti
export default function CostList() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const profile = useProfile();
  const material = profile.calculator;
  const part = profile.terms.part.toLocaleLowerCase('tr-TR');
  const costs = useApi<{ items: Cost[] }>(material ? null : '/api/product-costs');
  const mixes = useApi<SavedMix[]>(material ? '/api/hesaplayici' : null);
  const q = material ? mixes : costs;
  const [search, setSearch] = useState('');

  const rows = useMemo<Row[]>(() => {
    const list = material
      ? (mixes.data ?? []).map(x => {
          const r = calcSaved(x);
          return { id: x.id, title: x.name, subtitle: `${formatDate(x.createdAt)} · ${x.items.length} malzeme`, right: `${num(r.perKgUSD, 4)} $/kg`, rightSub: r.vadeli ? `${x.vadeAy} ay: ${num(r.vadeliPerKgUSD, 4)} $` : `${num(r.perKgTL)} TL` };
        })
      : (costs.data?.items ?? []).map(x => ({
          id: x.id, title: x.name, subtitle: [x.code, x.partCount ? `${x.partCount} ${part}` : 'Reçete girilmemiş'].filter(Boolean).join(' · '),
          right: x.cost > 0 ? `${num(x.cost)} ${x.currency}` : '—',
          rightSub: x.rateMissing ? 'Kur eksik' : x.margin === null ? undefined : `${x.margin < 0 ? 'Zarar' : 'Kâr'} %${Math.abs(x.margin).toLocaleString('tr-TR')}`,
        }));
    return search.trim() ? list.filter(r => matchesText(`${r.title} ${r.subtitle}`, search.trim())) : list;
  }, [material, mixes.data, costs.data, search, part]);
  const open = (id: string) => router.push(`/maliyet/${id}`);

  return (
    <>
      <Stack.Screen options={{
        title: 'Maliyet Hesaplama',
        headerRight: canWrite ? () => (
          <Pressable onPress={() => open('yeni')} accessibilityRole="button" accessibilityLabel="Yeni maliyet hesabı" hitSlop={10}><Icon name="plus" size={24} color={c.primary} /></Pressable>
        ) : undefined,
      }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={q.error ? [] : rows}
        keyExtractor={r => r.id}
        ListHeaderComponent={
          <View style={{ padding: 16, gap: 12 }}>
            {canWrite ? <Button title="Yeni maliyet hesabı" icon="calculator" onPress={() => open('yeni')} testID="cost-new" /> : null}
            <Field label="Ara" value={search} onChangeText={setSearch} placeholder={material ? 'Hesaplama adı' : 'Ürün adı veya kod'} testID="cost-search" />
          </View>
        }
        ListEmptyComponent={q.isLoading ? <Loading /> : q.error
          ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
          : <Empty message={search ? 'Aramaya uyan kayıt yok.' : material ? 'Henüz hesaplama yok.' : 'Henüz ürün yok. Yeni maliyet hesabı kaydedince ürün kartı da oluşur.'} />}
        renderItem={({ item }) => (
          <View style={{ backgroundColor: c.card }}><ListRow title={item.title} subtitle={item.subtitle} right={item.right} rightSub={item.rightSub} onPress={() => open(item.id)} testID={`cost-row-${item.id}`} /></View>
        )}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
      />
    </>
  );
}
