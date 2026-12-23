import { useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { everyLabel, type RecurringState } from '@shared/recurring';

import { Badge, Button, Card, Empty, ErrorState, Loading, Screen, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';

type Item = {
  id: string; name: string; total: number; currency: string; everyMonths: number; nextDate: string; active: boolean; autoCreate: boolean;
  state: RecurringState; lastError: string | null; customer: { id: string; name: string };
};
const STATE: Record<RecurringState, [string, 'warning' | 'success' | 'neutral']> = { due: ['Günü geldi', 'warning'], waiting: ['Bekliyor', 'success'], paused: ['Duraklatıldı', 'neutral'], ended: ['Bitti', 'neutral'] };

// Tekrarlayan satışlar (aylık bakım, kira): günü gelen satış tek dokunuşla kesilir
export default function Tekrarlayan() {
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const q = useApi<{ items: Item[] }>('/api/recurring-sales');
  const [busy, setBusy] = useState('');
  const act = async (key: string, run: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try { await run(); await qc.invalidateQueries(); } catch (e: any) { notify('İşlem yapılamadı', e?.message || '', 'error'); await q.refetch(); } finally { setBusy(''); }
  };
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Tekrarlayan satışlar' }} /><Loading /></>;
  if (q.error) return <><Stack.Screen options={{ title: 'Tekrarlayan satışlar' }} /><ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} /></>;
  const items = q.data?.items ?? [];
  const run = (r: Item) => act(`run-${r.id}`, async () => {
    const inv = await api<{ id: string; invoiceNo: string }>(`/api/recurring-sales/${r.id}/run`, { method: 'POST', body: { date: r.nextDate } });
    notify(`${inv.invoiceNo} oluşturuldu`, `${r.customer.name} · ${money(r.total, r.currency)}`);
    router.push(`/belgeler/satis/${inv.id}`);
  });
  const remove = async (r: Item) => {
    if (await confirm('Tekrar silinsin mi?', 'Bundan sonra satış oluşturulmaz. Kesilmiş satışlar durur.', 'Sil')) await act(`del-${r.id}`, async () => { await api(`/api/recurring-sales/${r.id}`, { method: 'DELETE' }); });
  };
  return (
    <>
      <Stack.Screen options={{ title: 'Tekrarlayan satışlar' }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        {!items.length ? <Empty message="Tekrarlayan satış yok. Bir satışı açıp “Diğer işlemler” altından “Bu satışı tekrarla” deyin." /> : items.map(r => (
          <Card key={r.id} testID={`recurring-${r.id}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T style={{ flex: 1, fontWeight: '600' }}>{r.customer.name}</T>
              <Badge label={STATE[r.state][0]} tone={STATE[r.state][1]} />
            </View>
            <T variant="small">{r.name} · {everyLabel(r.everyMonths)}{r.autoCreate ? ' · kendiliğinden kesilir' : ''}</T>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T variant="small">Sıradaki: {formatDate(r.nextDate)}</T>
              <T variant="money">{money(r.total, r.currency)}</T>
            </View>
            {r.lastError ? <T variant="small" color="#B42318">{r.lastError}</T> : null}
            {canWrite ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {r.state === 'due' ? <Button title="Satışı kes" onPress={() => { void run(r); }} loading={busy === `run-${r.id}`} style={{ flex: 1 }} testID="recurring-run" /> : null}
                {r.state !== 'ended' ? <Button title={r.active ? 'Duraklat' : 'Sürdür'} variant="secondary" style={{ flex: 1 }} loading={busy === `p-${r.id}`}
                  onPress={() => { void act(`p-${r.id}`, async () => { await api(`/api/recurring-sales/${r.id}`, { method: 'PATCH', body: { active: !r.active } }); }); }} /> : null}
                <Button title="Sil" variant="danger" onPress={() => { void remove(r); }} loading={busy === `del-${r.id}`} style={{ flex: 1 }} />
              </View>
            ) : null}
          </Card>
        ))}
      </Screen>
    </>
  );
}
