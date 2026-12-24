import { Stack, router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';
import { Button, Card, Empty, ErrorState, Field, Loading, Screen, Section, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { notify } from '@/core/dialog';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { ensureStatementLink } from '@/core/statement';
import { useTheme } from '@/hooks/use-theme';
import { reminderText, type OpenDoc, type OverdueCustomer, type OverdueReport } from '@shared/overdue';
import { matchesText } from '@shared/search';
import { waUrl } from '@shared/wa';

type Kind = 'late' | 'nodue';

function when(d: OpenDoc) {
  if (d.lateDays === null) return d.openDays ? `${d.openDays} gündür açık, vade yok` : 'Bugün, vade yok';
  if (d.lateDays > 0) return `${d.lateDays} gün gecikti`;
  return d.lateDays === 0 ? 'Vadesi bugün' : `Vadesine ${-d.lateDays} gün var`;
}

// Geciken alacaklar (web /geciken-alacaklar ile aynı uç ve hesap)
export default function Gecikenler() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const q = useApi<OverdueReport>('/api/overdue');
  const [kind, setKind] = useState<Kind>('late');
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const needle = useDeferredValue(search.trim());
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ customer: OverdueCustomer; text: string } | null>(null);

  const remind = async (x: OverdueCustomer) => {
    setBusy(x.id);
    let url: string | null = null;
    try {
      // Görüntüleyici yeni link oluşturamaz; varsa mevcut link eklenir
      url = canWrite ? (await ensureStatementLink('customer', x.id)).url
        : (await api<{ link: { url: string } | null }>('/api/statement-links', { query: { customerId: x.id } })).link?.url ?? null;
    } catch { notify('Ekstre linki alınamadı', 'Mesaj linksiz hazırlandı.'); }
    setBusy(null);
    setDraft({ customer: x, text: reminderText(x, url) });
  };
  const send = async () => {
    if (!draft) return;
    const url = waUrl(draft.customer.phone, draft.text);
    setDraft(null);
    try { await Linking.openURL(url); } catch { notify('WhatsApp açılamadı'); }
  };

  const title = <Stack.Screen options={{ title: 'Geciken alacaklar' }} />;
  if (q.isLoading) return <>{title}<Loading /></>;
  if (q.error || !q.data) return <>{title}<ErrorState message={(q.error as Error)?.message || 'Liste yüklenemedi'} onRetry={() => { void q.refetch(); }} /></>;
  const late = kind === 'late';
  const rows = q.data.customers.filter(x => (late ? x.overdue : x.noDue) > 0 && (!needle || matchesText(x.name, needle)))
    .sort((a, b) => (late ? b.oldestLate - a.oldestLate : b.oldestOpen - a.oldestOpen));

  return (
    <>
      {title}
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        {q.data.totals.length ? (
          <Card style={{ gap: 10 }}>
            {q.data.totals.map(t => (
              <View key={t.currency} style={styles.row} testID={`overdue-total-${t.currency}`}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={{ fontWeight: '600' }}>Geciken</T>
                  <T variant="small">Toplam alacak {money(t.balance, t.currency)}</T>
                </View>
                <T variant="money" color={t.overdue > 0 ? c.danger : undefined}>{money(t.overdue, t.currency)}</T>
              </View>
            ))}
          </Card>
        ) : null}
        <Segmented value={kind} onChange={v => { setKind(v); setOpen(null); }} options={[{ value: 'late', label: 'Vadesi geçen' }, { value: 'nodue', label: 'Vadesi girilmemiş' }]} />
        <Field label="Müşteri ara" value={search} onChangeText={setSearch} autoCorrect={false} testID="overdue-search" />
        <Section title={late ? 'Vadesi geçenler' : 'Vadesi girilmemiş açık satışlar'}>
          {!late ? <T variant="small">Vade tarihi olmadığı için gecikmiş sayılmaz.</T> : null}
          {rows.length === 0 ? <Empty message={late ? 'Vadesi geçmiş alacak yok.' : 'Kayıt yok.'} /> : rows.map(x => {
            const on = open === x.id;
            return (
              <Card key={x.id} testID={`overdue-row-${x.id}`} style={{ gap: 10 }}>
                <Pressable onPress={() => setOpen(on ? null : x.id)} accessibilityRole="button" accessibilityState={{ expanded: on }} style={styles.row} testID={`overdue-open-${x.id}`}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={{ fontWeight: '600' }} numberOfLines={1}>{x.name}</T>
                    <T variant="small" color={late ? c.danger : undefined}>{late ? `En eskisi ${x.oldestLate} gün gecikti` : x.oldestOpen ? `En eskisi ${x.oldestOpen} gündür açık` : 'Bugün açıldı'}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T variant="money" color={late ? c.danger : undefined}>{money(late ? x.overdue : x.noDue, x.currency)}</T>
                    <T variant="small">Bakiye {money(x.balance, x.currency)}</T>
                  </View>
                </Pressable>
                {on ? (
                  <View style={{ gap: 8 }} testID="overdue-docs">
                    {x.docs.map(d => (
                      <Pressable key={d.id} disabled={d.kind !== 'invoice'} onPress={() => router.push(`/belgeler/satis/${d.id}`)} accessibilityRole={d.kind === 'invoice' ? 'button' : 'text'}
                        style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: 8 }]}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T color={d.kind === 'invoice' ? c.primary : undefined} style={{ fontWeight: '600' }}>{d.no}</T>
                          <T variant="small">{formatDate(d.date)}{d.dueDate ? ` · vade ${formatDate(d.dueDate)}` : ''}</T>
                          <T variant="small" color={(d.lateDays ?? 0) > 0 ? c.danger : undefined}>{when(d)}</T>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <T variant="money">{money(d.remaining, x.currency)}</T>
                          {d.remaining !== d.total ? <T variant="small">Toplamı {money(d.total, x.currency)}</T> : null}
                        </View>
                        {d.kind === 'invoice' ? <Icon name="chevron" size={14} /> : null}
                      </Pressable>
                    ))}
                    <Button title="Müşteri sayfası" variant="secondary" onPress={() => router.push(`/cariler/customer/${x.id}`)} testID="overdue-party" />
                  </View>
                ) : null}
                <Button title="WhatsApp’tan hatırlat" icon="send" variant="secondary" onPress={() => { void remind(x); }} loading={busy === x.id} disabled={!!busy} testID={`overdue-remind-${x.id}`} />
              </Card>
            );
          })}
        </Section>
      </Screen>
      {draft ? (
        <KeyboardSheet visible onClose={() => setDraft(null)} testID="remind-sheet" style={{ gap: 8 }}>
          <KeyboardScroll contentContainerStyle={{ gap: 12 }}>
            <T variant="heading">WhatsApp’tan hatırlat</T>
            <T variant="small">Mesajı düzenleyebilirsiniz. Gönderme tuşuna WhatsApp’ta siz basarsınız.</T>
            <Field label="Mesaj" value={draft.text} onChangeText={text => setDraft(d => (d ? { ...d, text } : d))} multiline style={{ minHeight: 190, paddingTop: 12, textAlignVertical: 'top' }} testID="remind-text" />
            {!draft.customer.phone ? <T variant="small" color={c.warning}>Müşterinin telefonu kayıtlı değil; kişiyi WhatsApp’ta siz seçersiniz.</T> : null}
            <Button title="WhatsApp’ı aç" icon="send" onPress={() => { void send(); }} disabled={!draft.text.trim()} testID="remind-send" />
            <Button title="Vazgeç" variant="ghost" onPress={() => setDraft(null)} />
          </KeyboardScroll>
        </KeyboardSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 12 } });
