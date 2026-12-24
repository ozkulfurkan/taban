import { useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DepotNameSheet } from '@/components/depot-name';
import { Button, Card, ErrorState, ListRow, Loading, Screen, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { formatQty } from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';

type Depot = { id: string; name: string; main: boolean; archived: boolean; products: number; materials: number };
type Transfer = { id: string; date: string; from: string; to: string; notes: string | null; items: { name: string; unit: string; quantity: number }[] };

const contents = (d: Depot) => [d.products ? `${d.products} çeşit ürün` : '', d.materials ? `${d.materials} çeşit hammadde` : ''].filter(Boolean).join(' · ') || 'Boş';

// Depolar: liste, yeni depo ve son taşımalar (web'deki Ürünler > Depolar)
export default function Depolar() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const q = useApi<Depot[]>('/api/warehouses', { ozet: 1 });
  const moves = useApi<Transfer[]>('/api/depo-tasima');
  const [adding, setAdding] = useState(false);
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Depolar' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Depolar' }} /><ErrorState message={(q.error as Error)?.message || 'Depolar yüklenemedi'} onRetry={() => { void q.refetch(); }} /></>;
  const open = q.data.filter(d => !d.archived);
  const undo = async (t: Transfer) => {
    if (!(await confirm('Taşıma geri alınsın mı?', `Ürünler eski yerine döner: ${t.from}.`, 'Geri al'))) return;
    try { await api(`/api/depo-tasima/${t.id}`, { method: 'DELETE' }); await qc.invalidateQueries(); notify('Taşıma geri alındı', '', 'success'); }
    catch (e: any) { notify('Geri alınamadı', e?.message || '', 'error'); }
  };
  return (
    <>
      <Stack.Screen options={{ title: 'Depolar' }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); void moves.refetch(); }}>
        <Card style={{ padding: 0, gap: 0 }}>
          {open.map(d => (
            <ListRow key={d.id} testID={`depot-${d.id}`} title={d.name} subtitle={contents(d)} right={d.main ? 'Varsayılan' : undefined} rightColor={c.textSecondary} onPress={() => router.push(`/depolar/${d.id}`)} />
          ))}
        </Card>
        <T variant="small">{open.length > 1
          ? 'Alış, satış, üretim ve stok ekranlarında depo seçebilirsiniz. Seçmezseniz Ana Depo kullanılır.'
          : 'Bütün ürün ve hammaddeleriniz Ana Depo’da. İkinci bir depo açarsanız kayıt ekranlarında depo seçimi çıkar.'}</T>
        {canWrite ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Yeni depo" icon="plus" variant={open.length > 1 ? 'secondary' : 'primary'} onPress={() => setAdding(true)} style={{ flex: 1 }} testID="depot-new" />
            {open.length > 1 ? <Button title="Ürün taşı" icon="transfer" onPress={() => router.push('/depolar/tasi')} style={{ flex: 1 }} testID="depot-transfer" /> : null}
          </View>
        ) : null}
        {moves.data?.length ? (
          <Section title="Son taşımalar">
            <Card style={{ gap: 0, paddingVertical: 4 }}>
              {moves.data.slice(0, 20).map((t, i) => (
                <View key={t.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]} testID="transfer-row">
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '600' }}>{t.from} → {t.to}</T>
                    <T variant="small">{[formatDate(t.date), t.items.slice(0, 3).map(x => `${x.name}: ${formatQty(x.quantity)} ${x.unit}`).join(', ') + (t.items.length > 3 ? ` ve ${t.items.length - 3} kalem` : ''), t.notes].filter(Boolean).join(' · ')}</T>
                  </View>
                  {canWrite ? <Pressable onPress={() => { void undo(t); }} accessibilityRole="button" hitSlop={12}><T color={c.primary}>Geri al</T></Pressable> : null}
                </View>
              ))}
            </Card>
          </Section>
        ) : null}
        {q.data.some(d => d.archived) ? (
          <Section title="Kapatılan depolar">
            <Card style={{ padding: 0, gap: 0 }}>{q.data.filter(d => d.archived).map(d => <ListRow key={d.id} title={d.name} subtitle={contents(d)} onPress={() => router.push(`/depolar/${d.id}`)} />)}</Card>
          </Section>
        ) : null}
      </Screen>
      {adding ? <DepotNameSheet onClose={() => setAdding(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 } });
