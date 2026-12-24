import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Field, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { confirm, notify } from '@/core/dialog';
import { REQUEST_LABEL, type RequestKind } from '@/core/portal-orders';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/core/i18n';

type Msg = {
  id: string; kind: string; authorType: 'staff' | 'customer'; authorName: string; body: string; createdAt: string;
  resolvedAt?: string | null; resolution?: string | null; readByStaffAt?: string | null; readByCustomerAt?: string | null;
};
const requestLabel = (kind: string) => REQUEST_LABEL[kind as RequestKind] as string | undefined;
const stamp = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Sipariş içi mesajlaşma: portal müşterisi ya da bağlı alıcı firma ↔ satıcı firma (web OrderMessages ile aynı uçlar).
 * viewer "staff": açık iptal / değişiklik talepleri burada yanıtlanır. listKey: okunmamış sayısı yenilenecek sipariş listesi.
 */
export function OrderMessages({ endpoint, viewer, listKey, subtitle, onChanged }: {
  endpoint: string; viewer: 'staff' | 'customer'; listKey: string; subtitle?: string; onChanged?: () => unknown;
}) {
  const t = useT();
  const c = useTheme();
  const qc = useQueryClient();
  const q = useApi<Msg[]>(endpoint);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const list = Array.isArray(q.data) ? q.data : [];
  const open = viewer === 'staff' ? list.filter(m => requestLabel(m.kind) && !m.resolvedAt) : [];

  // Mesajlar açılınca sunucu okundu sayar: listedeki "yeni mesaj" rozeti de kalksın
  const unread = list.some(m => m.authorType !== viewer && !(viewer === 'staff' ? m.readByStaffAt : m.readByCustomerAt));
  useEffect(() => { if (unread) void qc.invalidateQueries({ queryKey: [listKey] }); }, [unread, qc, listKey]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api(endpoint, { method: 'POST', body: { body: text.trim() } });
      setText('');
      await q.refetch();
    } catch (e: any) { notify(t('Mesaj gönderilemedi'), e?.message ?? '', 'error'); } finally { setBusy(false); }
  };
  const resolve = async (m: Msg, resolution: 'approved' | 'rejected') => {
    if (m.kind === 'CANCEL_REQUEST' && resolution === 'approved'
      && !(await confirm(t('Sipariş iptal edilsin mi?'), t('Talebi onaylarsanız sipariş iptal edilir ve müşteriye bildirim gider.'), t('Onayla ve iptal et'), true))) return;
    setBusy(true);
    try {
      await api(`${endpoint}/${m.id}/resolve`, { method: 'POST', body: { resolution, note: note.trim() || undefined } });
      setNote('');
      await q.refetch();
      await onChanged?.();
      notify(resolution === 'approved' ? t('Talep onaylandı') : t('Talep reddedildi'), t('Müşteriye bildirim gönderildi.'), 'success');
    } catch (e: any) { notify(t('Talep yanıtlanamadı'), e?.message ?? '', 'error'); } finally { setBusy(false); }
  };

  return (
    <Section title={t('Mesajlar')}>
      <Card style={{ gap: 12 }} testID="order-messages">
        {subtitle ? <T variant="small" testID="order-messages-with">{subtitle}</T> : null}
        {open.map(m => (
          <View key={m.id} style={[styles.request, { borderColor: c.warning, backgroundColor: c.warningSoft }]} testID="open-request">
            <T style={{ fontWeight: '700' }} color={c.warning}>{t(requestLabel(m.kind)!)} · {m.authorName}</T>
            <T>{m.body}</T>
            <Field label={t('Müşteriye açıklama (isteğe bağlı)')} value={note} onChangeText={setNote} testID="request-note" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={m.kind === 'CANCEL_REQUEST' ? t('Onayla ve iptal et') : t('Onayla')} onPress={() => { void resolve(m, 'approved'); }} disabled={busy} style={{ flex: 1 }} testID="request-approve" />
              <Button title={t('Reddet')} variant="secondary" onPress={() => { void resolve(m, 'rejected'); }} disabled={busy} style={{ flex: 1 }} testID="request-reject" />
            </View>
            {m.kind === 'CHANGE_REQUEST' ? <T variant="small">{t('Onay siparişi kendiliğinden değiştirmez; değişikliği web\'deki sipariş sayfasından yapın.')}</T> : null}
          </View>
        ))}

        {q.isLoading ? <T variant="small">{t('Yükleniyor…')}</T>
          : q.error ? <T variant="small" color={c.danger}>{t('Mesajlar alınamadı. Ekranı aşağı çekip yenileyin.')}</T>
          : list.length === 0 ? <T variant="small">{t('Henüz mesaj yok.')}</T>
          : list.map(m => {
            const mine = m.authorType === viewer;
            const label = requestLabel(m.kind);
            const fg = mine ? c.primaryText : c.text;
            return (
              <View key={m.id} testID={`message-${m.id}`}
                style={[styles.bubble, { alignSelf: mine ? 'flex-end' : 'flex-start', backgroundColor: mine ? c.primary : c.background }]}>
                {label ? (
                  <T variant="small" color={mine ? c.primaryText : c.warning} style={{ fontWeight: '700' }}>
                    {t(label)} · {m.resolvedAt ? (m.resolution === 'approved' ? t('onaylandı') : 'reddedildi') : t('yanıt bekliyor')}
                  </T>
                ) : null}
                <T color={fg}>{m.body}</T>
                <T color={fg} style={{ fontSize: 11, opacity: 0.75 }}>{m.authorName} · {stamp(m.createdAt)}</T>
              </View>
            );
          })}

        <Field label={t('Mesajınız')} value={text} onChangeText={setText} placeholder={t('Mesajınızı yazın…')} multiline maxLength={2000}
          style={{ minHeight: 64, paddingTop: 12, textAlignVertical: 'top' }} testID="message-input" />
        <Button title={t('Gönder')} icon="send" variant="secondary" onPress={() => { void send(); }} loading={busy} disabled={!text.trim()} testID="message-send" />
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  request: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  bubble: { maxWidth: '88%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
});
