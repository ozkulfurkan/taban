import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { EVERY_OPTIONS, nextDay } from '@shared/recurring';

import { api } from '@/core/api';
import { notify } from '@/core/dialog';
import { isoDay } from '@/core/format';
import { useTheme } from '@/hooks/use-theme';
import { Chips } from './chips';
import { DateField } from './date-field';
import { KeyboardScroll, KeyboardSheet } from './keyboard-modal';
import { Button, Field, T } from './ui';

/** "Bu satışı tekrarla": satışın kalemleriyle aylık / yıllık tekrar açar */
export function RecurringSheet({ sale, onClose }: {
  sale: { customerId: string; vatRate: number; notes: string | null; items: { description: string }[] }; onClose: () => void;
}) {
  const c = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState(sale.items[0]?.description ?? '');
  const [every, setEvery] = useState('1');
  const [picked, setPicked] = useState('');
  const today = isoDay();
  const date = picked || nextDay(today, Number(every), Number(today.slice(8)));
  const [auto, setAuto] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true); setError('');
    try {
      await api('/api/recurring-sales', { method: 'POST', body: { customerId: sale.customerId, name: name.trim(), items: sale.items, vatRate: sale.vatRate, notes: sale.notes, everyMonths: Number(every), nextDate: date, autoCreate: auto } });
      await qc.invalidateQueries();
      onClose();
      notify('Tekrarlayan satış kaydedildi');
      router.push('/belgeler/tekrarlayan');
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };
  return (
    <KeyboardSheet onClose={onClose} testID="recurring-sheet">
      <KeyboardScroll contentContainerStyle={{ gap: 16 }}>
        <T variant="heading">Bu satışı tekrarla</T>
        <Field label="Ad" value={name} onChangeText={setName} maxLength={100} placeholder="Örn. Aylık bakım" testID="recurring-name" />
        <Chips label="Ne sıklıkla?" value={every} onChange={setEvery} options={EVERY_OPTIONS.map(o => ({ value: String(o.months), label: o.label }))} testID="recurring-every" />
        <DateField label="Sıradaki satış" value={date} onChange={setPicked} minimumDate={new Date()} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '600' }}>Kendiliğinden kes</T>
            <T variant="small">Kapalıysa günü gelince hatırlatılır, siz onaylarsınız. e-Fatura kendiliğinden gönderilmez.</T>
          </View>
          <Switch value={auto} onValueChange={setAuto} trackColor={{ true: c.primary }} testID="recurring-auto" />
        </View>
        {error ? <T color={c.danger}>{error}</T> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Vazgeç" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button title="Kaydet" onPress={save} loading={saving} style={{ flex: 2 }} testID="recurring-save" />
        </View>
      </KeyboardScroll>
    </KeyboardSheet>
  );
}
