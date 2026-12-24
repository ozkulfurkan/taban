import { useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Button, Card, Empty, ErrorState, Loading, Screen, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanDelete, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate, isoDay, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import type { Expense, ExpenseList } from '@shared/expenses';
import { monthLabel, monthRange, shiftMonth, thisMonth } from '@shared/reports/period';

// Giderler (web /giderler ile aynı uç): ay ay liste, kategori toplamları, kategorisiz kasa çıkışları
export default function Giderler() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const canDelete = useCanDelete();
  const [month, setMonth] = useState(thisMonth());
  const q = useApi<ExpenseList>('/api/expenses', monthRange(month));
  const [picked, setPicked] = useState<Expense | null>(null);

  const edit = (e: Expense) => router.push(`/hesaplar/gider?id=${e.id}&day=${isoDay(new Date(e.date))}`);
  const remove = async (e: Expense) => {
    if (!(await confirm('Gider silinsin mi?', `${e.category} · ${money(e.amount, e.currency)}. Tutar ${e.account.name} bakiyesine geri eklenir.`, 'Sil', true))) return;
    try {
      await api(`/api/payments/${e.id}`, { method: 'DELETE' });
      await qc.invalidateQueries();
    } catch (x: any) { notify('Silinemedi', x?.message || ''); }
  };
  const row = (e: Expense, i: number, loose = false) => (
    <Pressable key={e.id} onPress={canWrite ? () => (loose ? edit(e) : setPicked(e)) : undefined} accessibilityRole={canWrite ? 'button' : 'text'} testID={loose ? 'expense-loose' : 'expense-row'}
      style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T style={{ fontWeight: '600' }} numberOfLines={1}>{e.category ?? (e.notes || 'Para çıkışı')}</T>
        <T variant="small" numberOfLines={2}>{formatDate(e.date)} · {e.account.name}{e.category && e.notes ? ` · ${e.notes}` : ''}</T>
        {loose && canWrite ? <T variant="small" color={c.primary}>Kategori ver</T> : null}
      </View>
      <T variant="money">{money(e.amount, e.currency)}</T>
    </Pressable>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Giderler' }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        <View style={styles.month}>
          <Pressable onPress={() => setMonth(m => shiftMonth(m, -1))} accessibilityRole="button" accessibilityLabel="Önceki ay" hitSlop={8} style={styles.arrow} testID="month-prev"><Icon name="back" size={18} color={c.primary} /></Pressable>
          <View testID="month-label"><T variant="heading">{monthLabel(month)}</T></View>
          <Pressable onPress={() => setMonth(m => shiftMonth(m, 1))} disabled={month >= thisMonth()} accessibilityRole="button" accessibilityLabel="Sonraki ay" hitSlop={8} style={[styles.arrow, month >= thisMonth() && { opacity: 0.3 }]} testID="month-next"><Icon name="chevron" size={18} color={c.primary} /></Pressable>
        </View>
        {canWrite ? <Button title="Gider ekle" icon="plus" onPress={() => router.push('/hesaplar/gider')} testID="expense-new" /> : null}
        {q.isLoading ? <Loading /> : q.error || !q.data ? <ErrorState message={(q.error as Error)?.message || 'Giderler yüklenemedi'} onRetry={() => { void q.refetch(); }} /> : (
          <>
            {q.data.totals.map(t => (
              <Card key={t.currency} style={{ gap: 8 }} testID={`expense-total-${t.currency}`}>
                <View style={styles.line}><T style={{ fontWeight: '600' }}>Toplam gider</T><T variant="money">{money(t.amount, t.currency)}</T></View>
                {t.categories.map(k => <View key={k.category} style={styles.line}><T variant="small">{k.category}</T><T variant="small">{money(k.amount, t.currency)}</T></View>)}
              </Card>
            ))}
            {q.data.items.length ? <Card style={{ padding: 0, gap: 0 }}>{q.data.items.map((e, i) => row(e, i))}</Card> : <Empty message="Bu ay gider girilmemiş." />}
            {q.data.uncategorized.length ? (
              <Section title="Kategorisi olmayan kasa çıkışları">
                <T variant="small">Gider toplamına girmez. Masrafsa kategori verin; tutar kasadan ikinci kez düşmez.</T>
                <Card style={{ padding: 0, gap: 0 }}>{q.data.uncategorized.map((e, i) => row(e, i, true))}</Card>
              </Section>
            ) : null}
          </>
        )}
      </Screen>
      <Sheet visible={!!picked} onClose={() => setPicked(null)} title={picked ? `${picked.category} · ${money(picked.amount, picked.currency)}` : ''}
        actions={picked ? [
          { label: 'Düzenle', icon: 'edit', testID: 'expense-edit', onPress: () => edit(picked) },
          // iOS kapanan menünün üstünde ikinci pencere açamaz
          ...(canDelete ? [{ label: 'Sil', icon: 'trash' as const, testID: 'expense-delete', onPress: () => { setTimeout(() => { void remove(picked); }, 350); } }] : []),
        ] : []} />
    </>
  );
}

const styles = StyleSheet.create({
  month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
