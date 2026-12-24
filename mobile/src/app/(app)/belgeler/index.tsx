import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Empty, ErrorState, Field, LinkCard, ListRow, Loading, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite, useProfile } from '@/core/auth';
import { pendingCount, type IncomingList } from '@/core/einvoice';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { PROFORMA_STATE_LABEL, proformaState } from '@shared/proforma';
import { matchesText } from '@shared/search';

type Tab = 'sale' | 'return' | 'purchase' | 'proforma';
type Invoice = { id: string; invoiceNo: string; date: string; total: number; currency: string; status: string; isReturn: boolean; customer?: { name: string } };
type Purchase = { id: string; invoiceNo: string | null; date: string; total: number; currency: string; isReturn: boolean; supplier?: { name: string } };

type Proforma = { id: string; no: string; date: string; validUntil: string | null; total: number; currency: string; invoiceId: string | null; customer: { name: string } };

// G-11: tahsilatlar faturaya bağlanmadığı için satışlarda ödeme durumu rozeti gösterilmez (cari bakiyesi esastır)

export default function Belgeler() {
  const c = useTheme();
  const canWrite = useCanWrite();
  // Ana menüden ?tab=sale|return|purchase|proforma ile; cari ☰ menüsünden &customerId= ile (yalnız o müşterinin proformaları) açılır
  const params = useLocalSearchParams<{ tab?: string; customerId?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'purchase' || params.tab === 'return' || params.tab === 'proforma' ? params.tab : 'sale');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const [newOpen, setNewOpen] = useState(false);

  const invoices = useInfiniteQuery({
    queryKey: ['invoices', tab, q],
    enabled: tab === 'sale' || tab === 'return',
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<{ items: Invoice[]; page: number; totalPages: number }>('/api/invoices', { query: { page: pageParam, type: tab, q }, signal }),
    getNextPageParam: last => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const customerId = params.customerId || undefined;
  const proformas = useInfiniteQuery({
    queryKey: ['proformas', customerId ?? '', q],
    enabled: tab === 'proforma',
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<{ items: Proforma[]; page: number; totalPages: number }>('/api/proformas', { query: { page: pageParam, q, customerId }, signal }),
    getNextPageParam: last => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const purchases = useApi<Purchase[]>(tab === 'purchase' ? '/api/purchases' : null);

  // Gelen e-Faturalar buradan açılır; yalnız e-Fatura ayarı yapılmış firmada (n11faturam'a gitmez)
  const incoming = useApi<IncomingList>(tab === 'purchase' ? '/api/einvoice/incoming' : null, { status: 'NEW' }, { retry: false });
  const repeats = useProfile().productOptions;
  const due = useApi<{ due: number }>(repeats && tab === 'sale' ? '/api/recurring-sales' : null, { due: 1 }, { retry: false });
  const incomingCount = pendingCount(incoming.data);

  type Row = { id: string; href: Href; no: string; party: string; date: string; total: number; currency: string; badge?: { label: string } };
  const rows = useMemo((): Row[] => {
    if (tab === 'proforma') return (proformas.data?.pages.flatMap(p => p.items) ?? []).map(p => ({
      id: p.id, href: `/belgeler/proforma/${p.id}`, no: p.no, party: p.customer.name, date: p.date,
      total: p.total, currency: p.currency, badge: { label: PROFORMA_STATE_LABEL[proformaState(p)] },
    }));
    if (tab !== 'purchase') return (invoices.data?.pages.flatMap(p => p.items) ?? []).map(i => ({
      id: i.id, href: `/belgeler/satis/${i.id}`, no: i.invoiceNo, party: i.customer?.name ?? '', date: i.date,
      total: i.total, currency: i.currency,
    }));
    return (purchases.data ?? [])
      .filter(p => !q || matchesText(`${p.invoiceNo ?? ''} ${p.supplier?.name ?? ''}`, q))
      .map(p => ({
        id: p.id, href: `/belgeler/alis/${p.id}`, no: p.invoiceNo ?? '—', party: p.supplier?.name ?? '', date: p.date,
        total: p.total, currency: p.currency, badge: p.isReturn ? { label: 'İade', tone: 'warning' as const } : undefined,
      }));
  }, [tab, invoices.data, proformas.data, purchases.data, q]);

  const paged = tab === 'proforma' ? proformas : invoices;
  const active = tab === 'purchase' ? purchases : paged;
  const create = (kind: string) => router.push(`/belgeler/yeni?kind=${kind}`);
  // +: Satışlar'da doğrudan satış, Alışlar'da doğrudan alış; İadeler'de iade yönü seçilir
  const onNew = () => (tab === 'sale' ? create('sale') : tab === 'purchase' ? create('purchase')
    : tab === 'proforma' ? router.push(`/belgeler/yeni?kind=sale&proforma=1${customerId ? `&partyId=${customerId}` : ''}`) : setNewOpen(true));

  return (
    <>
      <Stack.Screen
        options={{
          title: tab === 'sale' ? 'Satışlar' : tab === 'return' ? 'İadeler' : tab === 'proforma' ? 'Proformalar' : 'Alışlar',
          headerSearchBarOptions: { placeholder: 'Belge no ya da cari', onChangeText: e => setSearch(e.nativeEvent.text), hideWhenScrolling: false, placement: 'stacked' },
          headerRight: canWrite ? () => (
            <Pressable onPress={onNew} accessibilityRole="button"
              accessibilityLabel={tab === 'sale' ? 'Yeni satış' : tab === 'purchase' ? 'Yeni alış' : tab === 'proforma' ? 'Yeni proforma' : 'Yeni iade'} hitSlop={10} testID="doc-new">
              <Icon name="plus" size={24} color={c.primary} />
            </Pressable>
          ) : undefined,
        }}
      />
      <FlatList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: c.background }}
        data={active.isLoading || active.error ? [] : rows}
        keyExtractor={r => r.id}
        ListHeaderComponent={
          <View style={{ padding: 16, gap: 12 }}>
            {customerId ? <T variant="small">{rows[0]?.party ? `${rows[0].party} · ` : ''}Proformalar bakiyeye dahil değildir.</T> : (
              <Segmented value={tab} onChange={setTab}
                options={[{ value: 'sale', label: 'Satış' }, { value: 'proforma', label: 'Proforma' }, { value: 'return', label: 'İade' }, { value: 'purchase', label: 'Alış' }]} />
            )}
            {tab === 'sale' && !customerId && repeats ? (
              <LinkCard icon="calendar" title="Tekrarlayan satışlar" count={due.data?.due} testID="doc-recurring"
                subtitle={due.data?.due ? 'Günü gelen satış var' : 'Aylık bakım, kira gibi satışlar'} onPress={() => router.push('/belgeler/tekrarlayan')} />
            ) : null}
            {tab === 'purchase' && incoming.data?.configured ? (
              <LinkCard icon="inbox" title="Gelen e-Faturalar" count={incomingCount} testID="doc-incoming"
                subtitle={incomingCount ? 'Alışa kaydedilmemiş faturalar var' : 'Tedarikçilerden gelen e-faturalar'}
                onPress={() => router.push('/gelen-faturalar')} />
            ) : null}
            {Platform.OS === 'web' ? <Field label="Ara" value={search} onChangeText={setSearch} placeholder="Belge no ya da cari" testID="doc-search" /> : null}
          </View>
        }
        ListEmptyComponent={
          active.isLoading ? <Loading /> : active.error
            ? <ErrorState message={(active.error as Error).message} onRetry={() => { void active.refetch(); }} />
            : <Empty message={q ? 'Aramaya uyan belge yok.' : tab === 'proforma' ? 'Henüz proforma yok. Sağ üstteki + ile hazırlayın.' : 'Henüz belge yok.'} />
        }
        renderItem={({ item }) => (
          <View style={{ backgroundColor: c.card }}>
            <ListRow
              testID={`doc-${item.id}`}
              title={item.party || '—'}
              subtitle={tab === 'proforma' ? `${item.no} · ${formatDate(item.date)}` : formatDate(item.date)}
              right={money(item.total, item.currency)}
              rightSub={item.badge?.label}
              onPress={() => router.push(item.href)}
            />
          </View>
        )}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (tab !== 'purchase' && paged.hasNextPage && !paged.isFetchingNextPage) void paged.fetchNextPage(); }}
        refreshControl={<RefreshControl refreshing={active.isRefetching} onRefresh={() => { void active.refetch(); if (tab === 'purchase') void incoming.refetch(); }} />}
      />
      <Sheet
        visible={newOpen}
        onClose={() => setNewOpen(false)}
        title="Yeni iade"
        actions={[
          { label: 'Müşteriden iade', icon: 'arrowDown', onPress: () => create('return'), testID: 'new-return' },
          { label: 'Tedarikçiye iade', icon: 'arrowUp', onPress: () => create('purchaseReturn'), testID: 'new-purchase-return' },
        ]}
      />
    </>
  );
}
