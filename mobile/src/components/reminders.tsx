import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { amountToInput, formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useAuth, useCanWrite } from '@/core/auth';
import { notify } from '@/core/dialog';
import { money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { reminderBucket, reminderDayKey, reminderDayLabel, type ReminderBucket } from '@shared/reminder-day';
import { DateField } from './date-field';
import { Icon } from './icon';
import { KeyboardScroll, KeyboardSheet } from './keyboard-modal';
import { Picker } from './picker';
import { Button, Card, Field, Section, T } from './ui';
import { useT } from '@/core/i18n';

// Ödeme hatırlatıcıları (web ile aynı uçlar): Panel kartı, cari detayındaki liste ve ekleme penceresi.
// O gün TR 10:00'da atanan kişiye bildirim gelir; dokununca cari detayı açılır.
export type Reminder = {
  id: string; dueDate: string; note: string; amount: number | null; currency: string | null;
  customerId: string | null; supplierId: string | null; partyName: string | null;
  userId: string | null; userName: string | null; createdById: string | null; doneAt: string | null;
};
type Party = { kind: 'customer' | 'supplier'; id: string; name: string; currency?: string | null };

const KEY = '/api/reminders';
const tomorrow = () => reminderDayKey(new Date(Date.now() + 86_400_000));

// Pencere açılınca kurulur (çağıran yalnız açıkken gösterir): alanlar hatırlatıcıdan ya da varsayılandan gelir
function ReminderSheet({ onClose, party, reminder }: { onClose: () => void; party?: Party; reminder?: Reminder | null }) {
  const t = useT();
  const c = useTheme();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [date, setDate] = useState(() => (reminder ? reminderDayKey(reminder.dueDate) : tomorrow()));
  const [amount, setAmount] = useState(() => (reminder?.amount ? amountToInput(reminder.amount) : ''));
  const [note, setNote] = useState(() => reminder?.note ?? (party?.kind === 'customer' ? t('Ödeme sözü') : ''));
  const [userId, setUserId] = useState<string | null>(() => reminder?.userId ?? user?.id ?? null);
  const [pickUser, setPickUser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const users = useApi<{ id: string; name: string | null }[]>(KEY, { users: '1' });

  const currency = party?.currency || reminder?.currency || 'TRY';
  const assignee = users.data?.find(u => u.id === userId);
  const save = async () => {
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(t('Tarih seçin.'));
    if (!note.trim()) return setError(t('Not yazın.'));
    setSaving(true);
    try {
      const body = { date, note: note.trim(), amount: amount.trim() ? parseAmountInput(amount) : null, userId: userId ?? undefined };
      if (reminder) await api(`${KEY}/${reminder.id}`, { method: 'PATCH', body });
      else await api(KEY, { method: 'POST', body: { ...body, ...(party ? { [party.kind === 'customer' ? 'customerId' : 'supplierId']: party.id } : {}) } });
      await qc.invalidateQueries({ queryKey: [KEY] });
      onClose();
      notify(reminder ? t('Hatırlatıcı güncellendi') : t('Hatırlatıcı eklendi'), t("{x} günü saat 10:00'da bildirim gelir.", { x: reminderDayLabel(`${date}T09:00:00Z`) }));
    } catch (e: any) {
      setError(e?.message || t('Kaydedilemedi'));
    } finally { setSaving(false); }
  };

  return (
    <>
      <KeyboardSheet visible onClose={onClose} testID="reminder-sheet" style={{ gap: Spacing.two }}>
        <KeyboardScroll contentContainerStyle={{ gap: Spacing.two }}>
          <T variant="heading">{reminder ? t('Hatırlatıcıyı düzenle') : t('Hatırlatıcı ekle')}</T>
          {party?.name || reminder?.partyName ? <T variant="small">{party?.name ?? reminder?.partyName}</T> : null}
          <DateField label={t('Tarih')} value={date} onChange={setDate} testID="reminder-date" />
          <Field label={t('Tutar ({x}, isteğe bağlı)', { x: currency })} value={amount} onChangeText={v => setAmount(formatAmountInput(v))} keyboardType="decimal-pad" testID="reminder-amount" />
          <Field label={t('Not')} value={note} onChangeText={setNote} multiline placeholder={t('ör. Pazartesi havale yapacak')} style={{ minHeight: 60, paddingTop: 12 }} testID="reminder-note" />
          {(users.data?.length ?? 0) > 1 ? (
            <Card onPress={() => setPickUser(true)} testID="reminder-user">
              <T variant="label">{t('Bildirim kime gitsin')}</T>
              <T style={{ fontWeight: '600' }}>{assignee?.name ?? t('Ben')}{assignee?.id === user?.id ? t(' (ben)') : ''}</T>
            </Card>
          ) : null}
          <T variant="small">{t('O gün saat 10:00\'da bildirim gelir; Panel\'de de görünür.')}</T>
          {error ? <T color={c.danger}>{error}</T> : null}
          <Button title={t('Kaydet')} onPress={save} loading={saving} testID="reminder-save" />
          <Button title={t('Vazgeç')} variant="ghost" onPress={onClose} />
        </KeyboardScroll>
      </KeyboardSheet>
      <Picker
        visible={pickUser}
        title={t('Bildirim kime gitsin')}
        items={(users.data ?? []).map(u => ({ id: u.id, title: `${u.name || t('Kullanıcı')}${u.id === user?.id ? t(' (ben)') : ''}` }))}
        onPick={id => { setUserId(id); setPickUser(false); }}
        onClose={() => setPickUser(false)}
      />
    </>
  );
}

function Row({ r, showParty, onEdit }: { r: Reminder; showParty: boolean; onEdit: () => void }) {
  const t = useT();
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const b = reminderBucket(r.dueDate);
  const tone = b === 'overdue' ? c.danger : b === 'today' ? c.warning : c.textSecondary;
  const done = async () => {
    try {
      await api(`${KEY}/${r.id}`, { method: 'PATCH', body: { done: true } });
      await qc.invalidateQueries({ queryKey: [KEY] });
    } catch (e: any) { notify(t('Kaydedilemedi'), e?.message ?? ''); }
  };
  const openParty = () => {
    if (r.customerId) router.push(`/cariler/customer/${r.customerId}`);
    else if (r.supplierId) router.push(`/cariler/supplier/${r.supplierId}`);
  };
  return (
    <View style={[styles.row, { borderTopColor: c.border }]} testID="reminder-row">
      <Pressable style={{ flex: 1, gap: 2 }} onPress={showParty ? openParty : onEdit} accessibilityRole="button">
        <T variant="small" color={tone} style={{ fontWeight: '700' }}>{b === 'today' ? t('Bugün') : reminderDayLabel(r.dueDate)}{b === 'overdue' ? t(' · gecikti') : ''}</T>
        {showParty && r.partyName ? <T style={{ fontWeight: '600' }} numberOfLines={1}>{r.partyName}</T> : null}
        <T variant="small" numberOfLines={2}>{r.note}</T>
        {r.amount ? <T variant="small" style={{ fontWeight: '600' }}>{money(r.amount, r.currency || 'TRY')}</T> : null}
      </Pressable>
      {canWrite ? (
        <Pressable onPress={done} accessibilityRole="button" accessibilityLabel={t('Tamamlandı')} hitSlop={8} testID="reminder-done"
          style={[styles.done, { borderColor: c.success, backgroundColor: c.successSoft }]}>
          <Icon name="check" size={16} color={c.success} />
          <T variant="small" color={c.success} style={{ fontWeight: '600' }}>{t('Tamam')}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Panel kartı: geciken ve bugünkü hatırlatıcılar öne çıkar; önümüzdeki 7 gün altta */
export function RemindersCard() {
  const t = useT();
  const c = useTheme();
  const canWrite = useCanWrite();
  const q = useApi<Reminder[]>(KEY, undefined, { retry: false });
  const [sheet, setSheet] = useState<{ reminder?: Reminder } | null>(null);
  const shown = useMemo(() => (q.data ?? []).filter(r => (['overdue', 'today', 'week'] as ReminderBucket[]).includes(reminderBucket(r.dueDate))), [q.data]);
  if (q.error) return null;
  const urgent = shown.filter(r => reminderBucket(r.dueDate) !== 'week').length;
  return (
    <Section
      title={urgent ? t('Hatırlatıcılar · {n} bugün/geciken', { n: urgent }) : t('Hatırlatıcılar')}
      action={canWrite ? (
        <Pressable onPress={() => setSheet({})} accessibilityRole="button" hitSlop={8} testID="home-reminder-add" style={styles.add}>
          <Icon name="plus" size={16} color={c.primary} />
          <T color={c.primary} style={{ fontWeight: '600' }}>{t('Ekle')}</T>
        </Pressable>
      ) : undefined}
    >
      <Card style={{ paddingVertical: 4, gap: 0 }} testID="home-reminders">
        {shown.length ? shown.slice(0, 8).map(r => <Row key={r.id} r={r} showParty onEdit={() => setSheet({ reminder: r })} />) : (
          <T variant="small" style={{ paddingVertical: 10 }}>{t('Önümüzdeki 7 gün için hatırlatıcı yok. Müşteri sayfasından ödeme sözü ekleyebilirsiniz.')}</T>
        )}
        {shown.length > 8 ? <T variant="small" style={{ paddingVertical: 8 }}>{t('+{n} hatırlatıcı daha', { n: shown.length - 8 })}</T> : null}
      </Card>
      {sheet ? <ReminderSheet onClose={() => setSheet(null)} reminder={sheet.reminder} /> : null}
    </Section>
  );
}

/** Cari detayındaki liste ve "Hatırlatıcı ekle" */
export function PartyReminders({ party }: { party: Party }) {
  const t = useT();
  const c = useTheme();
  const canWrite = useCanWrite();
  const q = useApi<Reminder[]>(KEY, { [party.kind === 'customer' ? 'customerId' : 'supplierId']: party.id }, { retry: false });
  const [sheet, setSheet] = useState<{ reminder?: Reminder } | null>(null);
  const list = q.data ?? [];
  if (q.error) return null;
  return (
    <Section
      title={list.length ? t('Hatırlatıcılar ({n})', { n: list.length }) : t('Hatırlatıcılar')}
      action={canWrite ? (
        <Pressable onPress={() => setSheet({})} accessibilityRole="button" hitSlop={8} testID="party-reminder-add" style={styles.add}>
          <Icon name="bell" size={16} color={c.primary} />
          <T color={c.primary} style={{ fontWeight: '600' }}>{t('Hatırlatıcı ekle')}</T>
        </Pressable>
      ) : undefined}
    >
      {list.length ? (
        <Card style={{ paddingVertical: 4, gap: 0 }} testID="party-reminders">
          {list.map(r => <Row key={r.id} r={r} showParty={false} onEdit={() => setSheet({ reminder: r })} />)}
        </Card>
      ) : (
        <T variant="small">{t('Müşteri “şu gün ödeyeceğim” dediğinde hatırlatıcı ekleyin; o gün bildirim gelir.')}</T>
      )}
      {sheet ? <ReminderSheet onClose={() => setSheet(null)} party={party} reminder={sheet.reminder} /> : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  done: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
