import { Stack, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Card, Empty, ErrorState, Loading, Segmented, T } from '@/components/ui';
import { notify } from '@/core/dialog';
import { INCOMING_TABS, INCOMING_WEB_NOTE, inTab, incomingBadges, type IncomingDoc, type IncomingList, type IncomingTab } from '@/core/einvoice';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { shareRemotePdf } from '@/core/remote-pdf';
import { useTheme } from '@/hooks/use-theme';

// Gelen e-Faturalar (yalnız görüntüleme): kaydedilmemiş ve geçmiş faturalar, PDF.
// Alışa kaydetme, tedarikçi oluşturma ve kabul/red web'de yapılır.
export default function GelenFaturalar() {
  const c = useTheme();
  const [tab, setTab] = useState<IncomingTab>('pending');
  const [busy, setBusy] = useState<string | null>(null);
  // sync=auto: sunucu n11faturam'a en fazla saatte bir gider
  const q = useApi<IncomingList>('/api/einvoice/incoming', { sync: 'auto' });
  const docs = useMemo(() => (q.data?.docs ?? []).filter(d => inTab(d, tab)), [q.data, tab]);
  const counts = q.data?.counts ?? {};

  const pdf = async (d: IncomingDoc) => {
    setBusy(d.id);
    try { await shareRemotePdf(`/api/einvoice/incoming/${d.id}/pdf`, d.documentNo); }
    catch (e: any) { notify('PDF açılamadı', e?.message || ''); }
    finally { setBusy(null); }
  };

  const title = <Stack.Screen options={{ title: 'Gelen e-Faturalar' }} />;
  if (q.isLoading) return <>{title}<Loading /></>;
  if (q.error || !q.data) return <>{title}<ErrorState message={(q.error as Error)?.message || 'Gelen faturalar alınamadı'} onRetry={() => { void q.refetch(); }} /></>;
  if (!q.data.configured) {
    return <>{title}<Empty message="Gelen faturaları görmek için e-Fatura ayarlarının web'de (Ayarlar → E-Fatura Ayarları) yapılması gerekir." /></>;
  }

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <Segmented value={tab} onChange={setTab}
        options={INCOMING_TABS.map(t => {
          const n = t.value === 'pending' ? counts.NEW ?? 0 : (counts.LINKED ?? 0) + (counts.IGNORED ?? 0);
          return { value: t.value, label: n ? `${t.label} (${n})` : t.label };
        })} />
      {tab === 'pending' ? (
        <View style={[styles.note, { backgroundColor: c.border }]} testID="incoming-web-note">
          <Icon name="info" size={16} color={c.textSecondary} />
          <T variant="small" color={c.textSecondary} style={{ flex: 1 }}>{INCOMING_WEB_NOTE}</T>
        </View>
      ) : null}
      {q.data.syncError ? <T variant="small" color={c.danger}>n11faturam: {q.data.syncError}</T> : null}
      {q.data.syncedAt ? <T variant="small">Son güncelleme {formatDate(q.data.syncedAt)} {new Date(q.data.syncedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</T> : null}
    </View>
  );

  return (
    <>
      {title}
      <FlatList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        contentInsetAdjustmentBehavior="automatic"
        data={docs}
        keyExtractor={d => d.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<Empty message={tab === 'pending' ? 'Kaydedilmemiş gelen fatura yok' : 'Geçmiş kayıt yok'} />}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
        renderItem={({ item: d }) => (
          <Card testID="incoming-card">
            <View style={styles.between}>
              <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>{d.senderName || d.senderTaxId || '—'}</T>
              <T variant="money">{money(d.payable, d.currency)}</T>
            </View>
            <View style={styles.between}>
              <T variant="small">{formatDate(d.issueDate)} · {d.documentNo}</T>
              <T variant="small">KDV {money(d.taxTotal, '').trim()}</T>
            </View>
            {incomingBadges(d).length ? (
              <View style={styles.badges}>{incomingBadges(d).map(b => <Badge key={b.label} label={b.label} tone={b.tone} />)}</View>
            ) : null}
            <View style={styles.between}>
              {d.purchase ? (
                <Pressable onPress={() => router.push(`/belgeler/alis/${d.purchase!.id}`)} hitSlop={8} accessibilityRole="link" testID="incoming-purchase" style={{ flex: 1 }}>
                  <T variant="small" color={c.primary} style={{ fontWeight: '600' }} numberOfLines={1}>
                    Alışı aç{d.purchase.supplier ? ` · ${d.purchase.supplier.name}` : ''}
                  </T>
                </Pressable>
              ) : <View />}
              <Pressable onPress={() => { if (!busy) void pdf(d); }} hitSlop={8} accessibilityRole="button" testID="incoming-pdf"
                style={[styles.pdf, { borderColor: c.border }]}>
                <Icon name="pdf" size={16} color={c.primary} />
                <T variant="small" color={c.primary} style={{ fontWeight: '600' }}>{busy === d.id ? 'Açılıyor…' : 'PDF'}</T>
              </Pressable>
            </View>
          </Card>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pdf: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  note: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 10, alignItems: 'flex-start' },
});
