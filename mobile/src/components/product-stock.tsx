import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { compareSizes, sizeWord } from '@shared/sizes';

import { Spacing } from '@/constants/theme';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { confirm, notify } from '@/core/dialog';
import { formatDate, isoDay } from '@/core/format';
import { useApi } from '@/core/query';
import { formatQty, stockDecimals } from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';
import { DepotChips } from './chips';
import { DateField } from './date-field';
import { KeyboardScroll, KeyboardSheet } from './keyboard-modal';
import { Button, Card, Field, Section, T } from './ui';

type Entry = { id: string; delta: number; notes: string | null; createdAt: string; warehouse?: { name: string } | null };

/** Üretim girişi: ürün stoğunu artırır, ayara göre reçetedeki hammaddeyi düşer. Son girişler geri alınabilir. */
export function ProductionSection({ productId, unit }: { productId: string; unit: string }) {
  const c = useTheme();
  const qc = useQueryClient();
  const url = `/api/products/${productId}/uretim`;
  const q = useApi<{ deductsMaterials: boolean; entries: Entry[] }>(url);
  const [open, setOpen] = useState(false);
  const undo = async (e: Entry) => {
    if (!(await confirm('Üretim girişi geri alınsın mı?', `${formatQty(e.delta)} ${unit} stoktan düşer${q.data?.deductsMaterials ? ', hammadde geri eklenir' : ''}.`, 'Geri al'))) return;
    try { await api(`${url}/${e.id}`, { method: 'DELETE' }); await qc.invalidateQueries(); notify('Üretim girişi geri alındı', '', 'success'); }
    catch (x: any) { notify('Geri alınamadı', x?.message || '', 'error'); }
  };
  return (
    <>
      <Button title="Üretim gir" icon="plus" onPress={() => setOpen(true)} testID="production-open" />
      {q.data?.entries.length ? (
        <Section title="Son üretimler">
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {q.data.entries.map((e, i) => (
              <View key={e.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]} testID="production-row">
                <View style={{ flex: 1 }}>
                  <T color={c.success} style={{ fontWeight: '600' }}>+{formatQty(e.delta)} {unit}</T>
                  <T variant="small">{[formatDate(e.createdAt), e.warehouse?.name, e.notes].filter(Boolean).join(' · ')}</T>
                </View>
                <Pressable onPress={() => { void undo(e); }} accessibilityRole="button" hitSlop={12}><T color={c.primary}>Geri al</T></Pressable>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
      {open ? <ProductionSheet url={url} unit={unit} deducts={!!q.data?.deductsMaterials} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ProductionSheet({ url, unit, deducts, onClose }: { url: string; unit: string; deducts: boolean; onClose: () => void }) {
  const c = useTheme();
  const qc = useQueryClient();
  const [qty, setQty] = useState('');
  const [date, setDate] = useState(isoDay());
  const [notes, setNotes] = useState('');
  const [depot, setDepot] = useState('');
  const [materialDepot, setMaterialDepot] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const decimals = stockDecimals('product', unit);
  const save = async () => {
    const quantity = parseAmountInput(qty);
    if (!(quantity > 0)) return setError('Üretilen miktarı yazın.');
    setSaving(true); setError('');
    try {
      await api(url, { method: 'POST', body: { quantity, date, notes: notes.trim() || null, warehouseId: depot || null, materialWarehouseId: materialDepot || null } });
      await qc.invalidateQueries();
      onClose();
      notify('Üretim kaydedildi', `${qty} ${unit} stoğa eklendi`, 'success');
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };
  return (
    <KeyboardSheet onClose={onClose} testID="production-sheet">
      <KeyboardScroll contentContainerStyle={{ gap: Spacing.three }}>
        <T variant="heading">Üretim gir</T>
        <Field label={`Üretilen miktar (${unit})`} value={qty} onChangeText={v => setQty(formatAmountInput(v, decimals))} keyboardType={decimals ? 'decimal-pad' : 'number-pad'} placeholder="0" autoFocus testID="production-qty" />
        <DepotChips label="Ürünler hangi depoya girsin?" value={depot} onChange={setDepot} testID="production-depot" />
        {deducts ? <DepotChips label="Hammadde hangi depodan düşsün?" value={materialDepot} onChange={setMaterialDepot} testID="production-material-depot" /> : null}
        <DateField label="Tarih" value={date} onChange={setDate} />
        <Field label="Not" value={notes} onChangeText={setNotes} maxLength={500} placeholder="İsteğe bağlı" />
        <T variant="small">{deducts ? 'Reçetedeki hammadde stoktan düşer.' : 'Yalnız ürün stoğu artar; hammadde satışta düşer.'}</T>
        {error ? <T color={c.danger} testID="production-error">{error}</T> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Vazgeç" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button title="Stoğa ekle" onPress={save} loading={saving} style={{ flex: 2 }} testID="production-save" />
        </View>
      </KeyboardScroll>
    </KeyboardSheet>
  );
}

type SizeStock = { started: boolean; sizes: Record<string, number>; stock: number; unsized: number };

/** Beden / numara bazında stok ve sayım (bütün depoların toplamı) */
export function SizeStockCard({ productId, unit, sizes }: { productId: string; unit: string; sizes: string[] }) {
  const c = useTheme();
  const qc = useQueryClient();
  const url = `/api/products/${productId}/beden-stok`;
  const q = useApi<SizeStock>(url, undefined, { retry: false });
  const [count, setCount] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const data = q.data;
  if (!data) return null;
  const word = sizeWord(unit) === 'beden' ? 'Beden' : 'Numara';
  const keys = [...new Set([...sizes, ...Object.keys(data.sizes)])].sort(compareSizes);
  if (!keys.length) return null;
  const total = count ? keys.reduce((a, k) => a + parseAmountInput(count[k] ?? ''), 0) : 0;
  const save = async () => {
    if (!count) return;
    setSaving(true); setError('');
    try {
      await api(url, { method: 'POST', body: { sizes: Object.fromEntries(keys.map(k => [k, parseAmountInput(count[k] ?? '') || 0])) } });
      await qc.invalidateQueries();
      setCount(null);
      notify('Sayım kaydedildi', `Stok ${formatQty(total)} ${unit}`, 'success');
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };
  return (
    <Card testID="size-stock" style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T style={{ fontWeight: '600' }}>{word} bazında stok</T>
        <Pressable hitSlop={12} accessibilityRole="button" testID="size-count"
          onPress={() => setCount(Object.fromEntries(keys.map(k => [k, data.started ? String(Math.max(0, data.sizes[k] ?? 0)) : ''])))}>
          <T color={c.primary}>Sayım yap</T>
        </Pressable>
      </View>
      {data.started ? (
        <View style={styles.sizes}>
          {keys.map(k => (
            <View key={k} style={[styles.size, { borderColor: c.border }]}>
              <T variant="small">{k}</T>
              <T style={{ fontWeight: '700' }} color={(data.sizes[k] ?? 0) < 0 ? c.danger : c.text} testID={`size-${k}`}>{formatQty(data.sizes[k] ?? 0)}</T>
            </View>
          ))}
        </View>
      ) : <T variant="small">Elinizdeki ürünü bir kez sayın; sonraki alış, üretim ve satışlar buradan izlenir.</T>}
      {data.started && data.unsized !== 0 ? <T variant="small" color={c.warning}>{word === 'Beden' ? 'Bedeni' : 'Numarası'} yazılmamış: {formatQty(data.unsized)} {unit}. Sayım yapınca dağılır.</T> : null}
      {count ? (
        <KeyboardSheet onClose={() => setCount(null)} testID="size-count-sheet">
          <KeyboardScroll contentContainerStyle={{ gap: Spacing.three }}>
            <T variant="heading">{word} sayımı</T>
            <View style={styles.sizes}>
              {keys.map(k => (
                <View key={k} style={{ width: '30%' }}>
                  <Field label={k} value={count[k] ?? ''} keyboardType="number-pad" placeholder="0" testID={`count-${k}`}
                    onChangeText={v => setCount({ ...count, [k]: formatAmountInput(v, 0) })} />
                </View>
              ))}
            </View>
            <T variant="small">Toplam {formatQty(total)} {unit}{total !== data.stock ? `. Stok ${formatQty(data.stock)} yerine ${formatQty(total)} olacak.` : ''}</T>
            {error ? <T color={c.danger}>{error}</T> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Vazgeç" variant="secondary" onPress={() => setCount(null)} style={{ flex: 1 }} />
              <Button title="Sayımı kaydet" onPress={save} loading={saving} style={{ flex: 2 }} testID="size-count-save" />
            </View>
          </KeyboardScroll>
        </KeyboardSheet>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  size: { minWidth: 56, alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8 },
});
