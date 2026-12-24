import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Chips, DepotChips } from '@/components/chips';
import { Icon } from '@/components/icon';
import { Picker } from '@/components/picker';
import { Button, Card, ErrorState, Field, Loading, Screen, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { notify } from '@/core/dialog';
import { printKoliLabels, shareKoliLabels } from '@/core/koli-pdf';
import { formatQty } from '@/core/portal';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { koliRows, orderKoliSources, planBoxes, sortSizes, type KoliInputRow, type KoliLabel, type KoliMode, type KoliSource } from '@shared/koli';
import { isPairUnit } from '@shared/order-units';

type Customer = { id: string; name: string };
const PRESETS = ['100x50', '100x75', '100x100'];
const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);

// Koli etiketi (web ile aynı): ürün ekranından ?productId=, gelen siparişten ?orderId= ile açılır
export default function KoliEtiketi() {
  const { productId, orderId } = useLocalSearchParams<{ productId?: string; orderId?: string }>();
  const q = useApi<any>(orderId ? `/api/orders/${orderId}` : productId ? `/api/products/${productId}` : null);
  const head = <Stack.Screen options={{ title: 'Koli etiketi' }} />;
  if (q.isLoading) return <>{head}<Loading /></>;
  if (q.error || !q.data) return <>{head}<ErrorState message={(q.error as Error)?.message || 'Kayıt bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const d = q.data;
  const items: KoliSource[] = orderId ? orderKoliSources(d)
    : [{ key: 'p', label: d.name, productId: d.id, productCode: d.code ?? null, productName: d.name, unit: d.unit, sizes: d.sizes ?? [] }];
  return (
    <>
      {head}
      <Form items={items} canStock={!orderId && d.trackStock !== false}
        order={orderId ? { id: d.id, orderNo: d.orderNo } : null} customer={orderId && d.customer ? d.customer : null} />
    </>
  );
}

function Form({ items, order, customer, canStock }: { items: KoliSource[]; order: { id: string; orderNo: string } | null; customer: Customer | null; canStock: boolean }) {
  const c = useTheme();
  const qc = useQueryClient();
  const [itemKey, setItemKey] = useState(items[0].key);
  const src = items.find(i => i.key === itemKey) ?? items[0];
  const unit = src.unit || 'çift';
  const pair = isPairUnit(unit);
  const [mode, setMode] = useState<KoliMode>(Object.keys(src.qty ?? {}).length > 1 ? 'mixed' : 'single');
  const [rows, setRows] = useState<KoliInputRow[]>(() => koliRows(src));
  const [newSize, setNewSize] = useState('');
  const [boxCount, setBoxCount] = useState('1');
  const [color, setColor] = useState(src.color ?? '');
  const [party, setParty] = useState<Customer | null>(customer);
  const [picking, setPicking] = useState(false);
  const [addToStock, setAddToStock] = useState(false);
  const [depotId, setDepotId] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [labels, setLabels] = useState<KoliLabel[] | null>(null);
  const [busy, setBusy] = useState<'save' | 'print' | 'pdf' | null>(null);
  const [error, setError] = useState('');

  const company = useApi<{ name?: string; logoUrl?: string | null }>('/api/company', undefined, { retry: false });
  const settings = useApi<{ labelWidth?: number; labelHeight?: number }>('/api/settings/barcode', undefined, { retry: false });
  const customers = useApi<Customer[]>(!order && picking ? '/api/customers' : null, { minimal: 'true' });
  const saved = settings.data?.labelWidth && settings.data.labelHeight ? `${settings.data.labelWidth}x${settings.data.labelHeight}` : '100x75';
  const size = picked ?? saved;
  const [width, height] = size.split('x').map(Number);

  const plan = useMemo(() => planBoxes(mode, rows, boxCount, unit), [mode, rows, boxCount, unit]);
  const total = 'boxes' in plan ? plan.boxes.reduce((a, b) => a + b.totalQuantity, 0) : 0;

  const pickItem = (key: string) => {
    const next = items.find(i => i.key === key);
    if (!next) return;
    setItemKey(key); setRows(koliRows(next)); setColor(next.color ?? ''); setError('');
    if (Object.keys(next.qty ?? {}).length > 1) setMode('mixed');
  };
  const setRow = (i: number, k: 'qty' | 'boxes', v: string) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: digits(v, k === 'qty' ? 6 : 3) } : r)));
  const addSize = () => {
    const s = newSize.trim().slice(0, 10);
    setNewSize('');
    if (!s || rows.some(r => r.size === s)) return;
    const order2 = sortSizes([...rows.map(r => r.size), s]);
    setRows(rs => [...rs, { size: s, qty: '', boxes: '1' }].sort((a, b) => order2.indexOf(a.size) - order2.indexOf(b.size)));
  };

  // Etiketler bir kez kaydedilir (her koliye ayrı barkod, istenirse stok girişi); yazdırma ve paylaşma aynı kolilerle tekrarlanabilir
  const save = async () => {
    setBusy('save'); setError('');
    try {
      const r = await api<{ labels: KoliLabel[] }>('/api/koli', { method: 'POST', body: {
        mode, rows: rows.map(x => ({ size: x.size, qty: Number(x.qty) || 0, boxes: Number(x.boxes) || 1 })), boxCount: Number(boxCount) || 1,
        productId: src.productId ?? null, productCode: src.productCode ?? null, productName: src.productName, unit,
        color: color.trim() || null, customerId: party?.id ?? null, customerName: party?.name ?? null,
        orderId: order?.id ?? null, addToStock: canStock && addToStock, warehouseId: depotId || null,
      } });
      setLabels(r.labels);
      if (canStock && addToStock) void qc.invalidateQueries();
    } catch (e: any) { setError(e?.message || 'Etiket hazırlanamadı'); } finally { setBusy(null); }
  };
  const output = async (kind: 'print' | 'pdf') => {
    if (!labels) return;
    setBusy(kind);
    try {
      const o = { companyName: company.data?.name ?? '', logoUrl: company.data?.logoUrl, width, height };
      if (kind === 'print') await printKoliLabels(labels, o); else await shareKoliLabels(labels, o);
    } catch (e: any) { notify(kind === 'print' ? 'Yazdırılamadı' : 'PDF oluşturulamadı', e?.message ?? '', 'error'); } finally { setBusy(null); }
  };

  const sizePicker = <Chips label="Etiket boyutu (mm)" value={size} onChange={setPicked} testID="koli-size"
    options={[...PRESETS, ...(PRESETS.includes(saved) ? [] : [saved])].map(v => ({ value: v, label: v.replace('x', ' × ') }))} />;

  if (labels) {
    return (
      <Screen>
        <Card style={{ gap: 6 }} testID="koli-done">
          <T variant="heading" color={c.success}>{labels.length} koli etiketi hazır</T>
          <T>{src.productCode ? `${src.productCode} · ` : ''}{src.productName}</T>
          <T variant="small">{labels[0].barcode}{labels.length > 1 ? ` – ${labels[labels.length - 1].barcode}` : ''}</T>
          {canStock && addToStock ? <T variant="small">{formatQty(labels.reduce((a, l) => a + l.totalQuantity, 0), unit)} stoğa eklendi.</T> : null}
        </Card>
        {sizePicker}
        <Button title="Yazdır" icon="doc" onPress={() => { void output('print'); }} loading={busy === 'print'} disabled={!!busy} testID="koli-print" />
        <Button title="PDF paylaş" icon="pdf" variant="secondary" onPress={() => { void output('pdf'); }} loading={busy === 'pdf'} disabled={!!busy} testID="koli-pdf" />
        <Button title="Yeni koli etiketi" icon="plus" variant="ghost" onPress={() => { setLabels(null); setAddToStock(false); }} disabled={!!busy} testID="koli-again" />
      </Screen>
    );
  }

  const cell = (value: string, onChange: (v: string) => void, label: string, testID: string, active = !!value) => (
    <TextInput value={value} onChangeText={v => { onChange(v); setError(''); }} keyboardType="number-pad" placeholder="0" placeholderTextColor={c.textMuted}
      accessibilityLabel={label} testID={testID} style={[styles.input, { color: c.text, borderColor: active ? c.primary : c.border, backgroundColor: c.background }]} />
  );
  const word = pair ? 'Numara' : 'Beden';

  return (
    <Screen>
      <Card style={{ gap: 2 }}>
        <T style={{ fontWeight: '600' }}>{src.productCode ? `${src.productCode} · ` : ''}{src.productName}</T>
        {order ? <T variant="small">Sipariş {order.orderNo}{customer ? ` · ${customer.name}` : ''}</T> : null}
      </Card>
      {items.length > 1 ? <Chips label="Hangi kalem?" value={itemKey} onChange={pickItem} options={items.map(i => ({ value: i.key, label: i.label }))} testID="koli-item" /> : null}

      <View style={{ gap: 6 }}>
        <Segmented value={mode} onChange={setMode} options={[{ value: 'single', label: pair ? 'Tek numara' : 'Tek beden' }, { value: 'mixed', label: 'Karışık koli' }]} />
        <T variant="small">{mode === 'single' ? `Her ${pair ? 'numara' : 'beden'} ayrı kolide. Bir koliye kaç ${unit} girdiğini ve koli sayısını yazın.` : `${pair ? 'Numaralar' : 'Bedenler'} aynı kolide. Bir koliye her birinden kaç ${unit} girdiğini yazın.`}</T>
      </View>

      <Card style={{ gap: 8 }}>
        <View style={styles.row}>
          <T variant="label" style={styles.size}>{word}</T>
          <T variant="label" style={styles.col}>Koli içi ({unit})</T>
          {mode === 'single' ? <T variant="label" style={styles.col}>Koli sayısı</T> : null}
        </View>
        {rows.map((r, i) => (
          <View key={r.size} style={styles.row}>
            <T style={[styles.size, { fontWeight: '700' }]}>{r.size}</T>
            {cell(r.qty, v => setRow(i, 'qty', v), `${r.size} koli içi miktar`, `koli-qty-${r.size}`)}
            {mode === 'single' ? cell(r.boxes, v => setRow(i, 'boxes', v), `${r.size} koli sayısı`, `koli-boxes-${r.size}`, !!r.qty) : null}
          </View>
        ))}
        <View style={[styles.row, { alignItems: 'flex-end' }]}>
          <View style={{ flex: 1 }}><Field label={`${word} ekle`} value={newSize} onChangeText={setNewSize} placeholder={pair ? '46' : '2XL'} onSubmitEditing={addSize} testID="koli-new-size" /></View>
          <Button title="Ekle" variant="secondary" onPress={addSize} disabled={!newSize.trim()} testID="koli-add-size" />
        </View>
      </Card>

      {mode === 'mixed' ? <Field label="Kaç koli?" value={boxCount} onChangeText={v => setBoxCount(digits(v, 3))} keyboardType="number-pad" testID="koli-boxcount" /> : null}
      <Field label="Renk (isteğe bağlı)" value={color} onChangeText={setColor} placeholder="Siyah" testID="koli-color" />
      {!order ? (
        <View style={{ gap: 6 }}>
          <T variant="label">Müşteri (isteğe bağlı)</T>
          <View style={[styles.pick, { borderColor: c.border, backgroundColor: c.card }]}>
            <Pressable onPress={() => setPicking(true)} accessibilityRole="button" style={{ flex: 1 }} testID="koli-customer"><T color={party ? c.text : c.textMuted}>{party?.name ?? 'Müşteri seçin'}</T></Pressable>
            {party ? <Pressable onPress={() => setParty(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Müşteriyi kaldır"><Icon name="close" size={18} /></Pressable> : null}
          </View>
        </View>
      ) : null}
      {sizePicker}
      {canStock ? (
        <Card style={{ gap: 12 }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>Stoğa da ekle</T>
              <T variant="small">Bu koliler yeni üretildiyse açın.</T>
            </View>
            <Switch value={addToStock} onValueChange={setAddToStock} trackColor={{ true: c.primary }} testID="koli-stock" />
          </View>
          {addToStock ? <DepotChips label="Hangi depoya girsin?" value={depotId} onChange={setDepotId} testID="koli-depot" /> : null}
        </Card>
      ) : null}

      <T variant={'boxes' in plan ? 'body' : 'small'} testID="koli-summary">
        {'boxes' in plan ? `${plan.boxes.length} koli etiketi · toplam ${formatQty(total, unit)}` : plan.error}
      </T>
      {error ? <T color={c.danger} testID="koli-error">{error}</T> : null}
      <Button title="Etiketleri hazırla" icon="barcode" onPress={() => { void save(); }} loading={busy === 'save'} disabled={!('boxes' in plan)} testID="koli-save" />
      <Picker visible={picking} title="Müşteri" loading={customers.isLoading} items={(Array.isArray(customers.data) ? customers.data : []).map(x => ({ id: x.id, title: x.name }))}
        onPick={id => { setParty(customers.data?.find(x => x.id === id) ?? null); setPicking(false); }} onClose={() => setPicking(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  size: { width: 64 },
  col: { flex: 1, textAlign: 'center' },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 10, minHeight: 44, textAlign: 'center', fontSize: 17, fontWeight: '600' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 46 },
});
