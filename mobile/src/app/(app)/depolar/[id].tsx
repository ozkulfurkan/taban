import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DepotNameSheet } from '@/components/depot-name';
import { Button, Card, Empty, ErrorState, ListRow, Loading, Screen, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { useDepots } from '@/core/depots';
import { confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { formatQty } from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';

type View_ = {
  id: string; name: string; main: boolean; archived: boolean;
  stock: { kind: 'product' | 'material'; id: string; name: string; code: string | null; unit: string; quantity: number }[];
  moves: { id: string; date: string; label: string; detail: string | null; itemName: string; unit: string; quantity: number }[];
};

export default function DepoDetay() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<View_>(`/api/warehouses/${id}`);
  const others = useDepots();
  const [tab, setTab] = useState<'stok' | 'hareket'>('stok');
  const [renaming, setRenaming] = useState(false);
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Depo' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Depo' }} /><ErrorState message={(q.error as Error)?.message || 'Depo bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const d = q.data;
  const remove = async () => {
    if (!(await confirm(`${d.name} silinsin mi?`, 'İçinde ürün varsa silinmez; önce başka depoya taşıyın.', 'Sil'))) return;
    try { await api(`/api/warehouses/${id}`, { method: 'DELETE' }); router.back(); await qc.invalidateQueries(); }
    catch (e: any) { notify('Depo silinemedi', e?.message || '', 'error'); }
  };
  const reopen = async () => {
    try { await api(`/api/warehouses/${id}`, { method: 'PATCH', body: { archived: false } }); await qc.invalidateQueries(); }
    catch (e: any) { notify('Açılamadı', e?.message || '', 'error'); }
  };
  return (
    <>
      <Stack.Screen options={{ title: d.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        {canWrite && d.stock.length && (!d.main || others.length) ? <Button title="Başka depoya taşı" icon="transfer" onPress={() => router.push(`/depolar/tasi?nereden=${d.id}`)} testID="depot-move" /> : null}
        <Segmented value={tab} onChange={setTab} options={[{ value: 'stok', label: 'Depodakiler' }, { value: 'hareket', label: 'Giren ve çıkanlar' }]} />
        {tab === 'stok' ? (d.stock.length ? (
          <Card style={{ padding: 0, gap: 0 }} testID="depot-stock">
            {d.stock.map(s => (
              <ListRow key={`${s.kind}-${s.id}`} title={s.name} subtitle={[s.code, s.kind === 'material' ? 'Hammadde' : null].filter(Boolean).join(' · ') || undefined}
                right={`${formatQty(s.quantity)} ${s.unit}`} rightColor={s.quantity < 0 ? c.danger : c.text} onPress={() => router.push(`/stok/${s.kind}/${s.id}`)} />
            ))}
          </Card>
        ) : <Empty message="Bu depoda ürün yok." />) : (d.moves.length ? (
          <Card style={{ padding: 0, gap: 0 }} testID="depot-moves">
            {d.moves.map(m => (
              <ListRow key={m.id} title={m.itemName} subtitle={[formatDate(m.date), m.label, m.detail].filter(Boolean).join(' · ')}
                right={`${m.quantity > 0 ? '+' : ''}${formatQty(m.quantity)} ${m.unit}`} rightColor={m.quantity < 0 ? c.danger : c.success} />
            ))}
          </Card>
        ) : <Empty message="Henüz hareket yok." />)}
        {canWrite && !d.main ? (d.archived ? <Button title="Depoyu yeniden aç" variant="secondary" onPress={() => { void reopen(); }} /> : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Adını değiştir" icon="edit" variant="secondary" onPress={() => setRenaming(true)} style={{ flex: 1 }} testID="depot-rename" />
            <Button title="Depoyu sil" icon="trash" variant="danger" onPress={() => { void remove(); }} style={{ flex: 1 }} testID="depot-delete" />
          </View>
        )) : null}
        {d.main ? <T variant="small">Ana Depo varsayılandır; adı değişmez ve silinmez.</T> : null}
      </Screen>
      {renaming ? <DepotNameSheet id={d.id} initial={d.name} onClose={() => setRenaming(false)} /> : null}
    </>
  );
}
