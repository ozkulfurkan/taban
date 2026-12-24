import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Chips } from '@/components/chips';
import { DateField } from '@/components/date-field';
import { Picker } from '@/components/picker';
import { Button, Card, Empty, Field, Screen, Section, T } from '@/components/ui';
import { amountToInput, formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { MAIN_ID, MAIN_NAME, useDepots } from '@/core/depots';
import { confirm, notify } from '@/core/dialog';
import { isoDay } from '@/core/format';
import { useApi } from '@/core/query';
import { formatQty, stockDecimals } from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';

type Stock = { kind: 'product' | 'material'; id: string; name: string; code: string | null; unit: string; quantity: number };

// Depolar arası taşıma: toplam stok değişmez; depoda olandan fazlası taşınamaz.
export default function DepoTasi() {
  const c = useTheme();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ nereden?: string; urun?: string }>();
  const depots = [{ id: MAIN_ID, name: MAIN_NAME }, ...useDepots()];
  const loaded = useApi('/api/warehouses', undefined, { retry: false }).isFetched;
  const [from, setFrom] = useState(params.nereden || MAIN_ID);
  const [to, setTo] = useState('');
  const source = useApi<{ stock: Stock[] }>(`/api/warehouses/${from}`);
  const stock = (source.data?.stock ?? []).filter(s => s.quantity > 0);
  const [ids, setIds] = useState<string[]>(params.urun ? [params.urun] : []);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [date, setDate] = useState(isoDay());
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const targets = depots.filter(d => d.id !== from);
  const target = to && to !== from ? to : targets.length === 1 ? targets[0].id : '';
  const rows = ids.map(id => stock.find(s => s.id === id)).filter((s): s is Stock => !!s);

  const changeFrom = async (id: string) => {
    if (id === from) return;
    if (rows.length && !(await confirm('Çıkış deposu değişsin mi?', 'Seçtiğiniz ürünler listeden kalkar.', 'Değiştir'))) return;
    setFrom(id); setIds([]); setQty({});
  };
  const save = async () => {
    setError('');
    if (!target) return setError('Ürünlerin gideceği depoyu seçin.');
    if (!rows.length) return setError('Taşınacak ürünü ekleyin.');
    for (const s of rows) {
      const n = parseAmountInput(qty[s.id] ?? '');
      if (!(n > 0)) return setError(`${s.name}: miktar yazın.`);
      if (n > s.quantity + 1e-6) return setError(`${s.name}: bu depoda ${formatQty(s.quantity)} ${s.unit} var.`);
    }
    setSaving(true);
    try {
      await api('/api/depo-tasima', { method: 'POST', body: {
        fromId: from, toId: target, date, notes: notes.trim() || null,
        items: rows.map(s => ({ [s.kind === 'product' ? 'productId' : 'materialId']: s.id, quantity: parseAmountInput(qty[s.id]) })),
      } });
      router.back();
      await qc.invalidateQueries();
      notify(`${rows.length} kalem taşındı`, `Yeni yeri: ${depots.find(d => d.id === target)?.name ?? ''}`, 'success');
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };

  if (loaded && depots.length < 2) {
    return <><Stack.Screen options={{ title: 'Ürün taşı' }} /><Screen><Empty message="Taşımak için önce ikinci bir depo açın." /><Button title="Depolara git" onPress={() => router.replace('/depolar')} /></Screen></>;
  }
  return (
    <>
      <Stack.Screen options={{ title: 'Ürün taşı' }} />
      <Screen>
        <Chips label="Hangi depodan?" value={from} onChange={v => { void changeFrom(v); }} options={depots.map(d => ({ value: d.id, label: d.name }))} testID="transfer-from" />
        <Chips label="Hangi depoya?" value={target} onChange={v => { setTo(v); setError(''); }} options={targets.map(d => ({ value: d.id, label: d.name }))} testID="transfer-to" />
        <Section title={`Ürünler (${rows.length})`}>
          {rows.map(s => (
            <Card key={s.id} testID="transfer-item">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T style={{ flex: 1, fontWeight: '600' }}>{s.name}</T>
                <Pressable onPress={() => setIds(x => x.filter(i => i !== s.id))} accessibilityRole="button" hitSlop={12}><T color={c.danger} variant="small">Çıkar</T></Pressable>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Field label={`Miktar (${s.unit}) · bu depoda ${formatQty(s.quantity)}`} value={qty[s.id] ?? ''} placeholder="0" testID="transfer-qty"
                    keyboardType={stockDecimals(s.kind, s.unit) ? 'decimal-pad' : 'number-pad'} onChangeText={v => setQty(q => ({ ...q, [s.id]: formatAmountInput(v, stockDecimals(s.kind, s.unit)) }))} />
                </View>
                <Button title="Hepsi" variant="secondary" onPress={() => setQty(q => ({ ...q, [s.id]: amountToInput(s.quantity, 3) }))} />
              </View>
            </Card>
          ))}
          <Button title="Ürün ekle" icon="plus" variant="secondary" onPress={() => setPicking(true)} testID="transfer-add" />
        </Section>
        <DateField label="Tarih" value={date} onChange={setDate} />
        <Field label="Not" value={notes} onChangeText={setNotes} maxLength={500} placeholder="İsteğe bağlı" />
        {error ? <T color={c.danger} testID="transfer-error">{error}</T> : null}
        <Button title="Taşı" icon="transfer" onPress={save} loading={saving} testID="transfer-save" />
      </Screen>
      <Picker visible={picking} title="Hangi ürün?" loading={source.isLoading} emptyText="Bu depoda taşınacak ürün yok." onClose={() => setPicking(false)}
        onPick={id => { setPicking(false); setIds(x => (x.includes(id) ? x : [...x, id])); }}
        items={stock.filter(s => !ids.includes(s.id)).map(s => ({ id: s.id, title: s.name, subtitle: [s.code, s.kind === 'material' ? 'Hammadde' : null].filter(Boolean).join(' · ') || undefined, right: `${formatQty(s.quantity)} ${s.unit}`, search: s.code ?? undefined }))} />
    </>
  );
}
