import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';

import { DepotChips } from '@/components/chips';
import { Button, Field, Segmented, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { depotQty, type DepotQty } from '@/core/depots';
import { confirm, notify } from '@/core/dialog';
import {
  KIND_PATH, adjustBody, formatQty, nextStock, stockDecimals, validateAdjust,
  type AdjustMode, type StockKind,
} from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';

const MODE_LABEL: Record<AdjustMode, string> = { in: 'Giriş', out: 'Çıkış', count: 'Sayım' };

/** Ürün / hammadde stok düzeltme penceresi: giriş, çıkış ve (hammaddede) sayım */
export function StockAdjustModal({ kind, item, initialMode = 'in', depots, onClose }: {
  kind: StockKind; item: { id: string; name: string; stock: number; unit: string }; depots?: DepotQty[]; initialMode?: AdjustMode; onClose: () => void;
}) {
  const c = useTheme();
  const qc = useQueryClient();
  const [mode, setMode] = useState<AdjustMode>(initialMode);
  const [qtyText, setQtyText] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [depot, setDepot] = useState('');
  // Seçilen depodaki miktar; ek depo yoksa toplam stok
  const have = depotQty(depots, depot, item.stock);
  const qty = parseAmountInput(qtyText);
  const after = qtyText ? nextStock(mode, qty, have) : null;
  const modes: AdjustMode[] = kind === 'material' ? ['in', 'out', 'count'] : ['in', 'out'];

  const save = async () => {
    setError('');
    const err = validateAdjust(kind, mode, qty, have, item.unit);
    if (err) return setError(err);
    const result = nextStock(mode, qty, have);
    if (result < 0 && !(await confirm('Stok eksiye düşecek', `İşlem sonrası stok ${formatQty(result)} ${item.unit} olacak. Devam edilsin mi?`, 'Devam et'))) return;
    setSaving(true);
    try {
      await api(`/api/${KIND_PATH[kind]}/${item.id}/stok`, { method: 'POST', body: { ...adjustBody(kind, mode, qty, notes), warehouseId: depot || null } });
      await qc.invalidateQueries();
      onClose();
      notify('Stok güncellendi', `${item.name}: ${formatQty(result)} ${item.unit}`);
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardSheet onClose={onClose} testID="stock-adjust">
      <KeyboardScroll contentContainerStyle={{ gap: Spacing.three }}>
          <T variant="heading" numberOfLines={1}>{item.name}</T>
          <DepotChips label="Hangi depo?" value={depot} onChange={d => { setDepot(d); setError(''); }} testID="stock-depot" />
          <T variant="small">{depots?.length ? 'Bu depoda' : 'Mevcut stok'} {formatQty(have)} {item.unit}</T>
          <Segmented value={mode} onChange={m => { setMode(m); setError(''); }} options={modes.map(m => ({ value: m, label: MODE_LABEL[m] }))} />
          <Field
            label={mode === 'count' ? `Sayılan miktar (${item.unit})` : `Miktar (${item.unit})`}
            value={qtyText}
            onChangeText={v => setQtyText(formatAmountInput(v, stockDecimals(kind, item.unit)))}
            keyboardType={stockDecimals(kind, item.unit) === 0 ? 'number-pad' : 'decimal-pad'}
            placeholder="0"
            autoFocus
            testID="stock-qty"
          />
          <Field label="Açıklama" value={notes} onChangeText={setNotes} placeholder="İsteğe bağlı (örn. sayım farkı)" testID="stock-notes" />
          {after !== null ? (
            <T testID="stock-after" color={after < 0 ? c.danger : c.textSecondary}>
              İşlem sonrası: <T style={{ fontWeight: '700' }} color={after < 0 ? c.danger : c.text}>{formatQty(after)} {item.unit}</T>
            </T>
          ) : null}
          {error ? <T color={c.danger} testID="stock-error">{error}</T> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={save} loading={saving} style={{ flex: 2 }} testID="stock-save" />
          </View>
      </KeyboardScroll>
    </KeyboardSheet>
  );
}

