import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { PartColorPicker } from '@/components/part-color-picker';
import { Picker } from '@/components/picker';
import { Toggle } from '@/components/toggle';
import { colorSlots } from '@shared/part-colors';
import { Button, Card, Field, Screen, Section, Segmented, T } from '@/components/ui';
import { formatAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useProfile } from '@/core/auth';
import { notify } from '@/core/dialog';
import { useApi } from '@/core/query';
import { lineQty, sampleBody, sampleQty, type DraftLine } from '@/core/samples';
import { sizesOf } from '@/core/portal';
import { useTheme } from '@/hooks/use-theme';
import { isPairUnit, orderUnit, unitDecimals } from '@shared/order-units';
import { isSized } from '@shared/sizes';

type Customer = { id: string; name: string; phone?: string | null };
type Product = { id: string; name: string; code: string | null; unit: string; sizes: string[]; colors?: string[]; parts?: { name: string; sortOrder?: number }[]; stock?: number; sized?: boolean | null; trackStock?: boolean };

const emptyLine = (): DraftLine => ({ productId: null, description: '', color: '', sizes: {}, qty: '' });

// Yeni numune: alıcı (müşteri ya da aday), kalemler (tabancı: renk + numara dağılımı, hammaddeci: kg), seçenekler
export default function YeniNumune() {
  const c = useTheme();
  const qc = useQueryClient();
  const profile = useProfile();
  const material = profile.calculator;
  const params = useLocalSearchParams<{ customerId?: string }>();
  const [mode, setMode] = useState<'customer' | 'prospect'>('customer');
  const [customerId, setCustomerId] = useState<string | null>(params.customerId ?? null);
  const [prospectName, setProspectName] = useState('');
  const [prospectPhone, setProspectPhone] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [deductStock, setDeductStock] = useState(true);
  const [charged, setCharged] = useState(false);
  const [notes, setNotes] = useState('');
  const [picker, setPicker] = useState<{ kind: 'customer' } | { kind: 'product'; line: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const customers = useApi<Customer[]>('/api/customers', { minimal: 'true' });
  const products = useApi<Product[]>('/api/products');
  const customer = customers.data?.find(x => x.id === customerId);
  const product = (id: string | null) => products.data?.find(p => p.id === id);
  const setLine = (i: number, p: Partial<DraftLine>) => setLines(ls => ls.map((l, n) => (n === i ? { ...l, ...p } : l)));
  // Birim ve beden ürün kartından gelir (web ile aynı); hammaddecide her kalem kg
  const unitOf = (l: DraftLine) => (material ? 'kg' : orderUnit(product(l.productId)?.unit ?? profile.defaultUnit));
  const sizedOf = (l: DraftLine) => { const p = product(l.productId); return !material && (p ? isSized(p) : isPairUnit(unitOf(l))); };
  const totals = new Map<string, number>();
  for (const l of lines) totals.set(unitOf(l), (totals.get(unitOf(l)) ?? 0) + lineQty(l, !sizedOf(l)));
  const totalText = [...totals].map(([u, n]) => sampleQty(n, u)).join(' + ');

  const save = async (sendNow: boolean) => {
    setError('');
    const cid = mode === 'customer' ? customerId : null;
    if (mode === 'customer' && !cid) return setError('Müşteri seçin.');
    if (mode === 'prospect' && !prospectName.trim()) return setError('Aday firma adını yazın.');
    setBusy(true);
    try {
      const s = await api<{ id: string; no: string; sendError?: string }>('/api/samples', {
        method: 'POST',
        body: sampleBody({ customerId: cid, prospectName, prospectPhone, material, sizedOf, lines, deductStock, charged, notes, sendNow }),
      });
      await qc.invalidateQueries({ queryKey: ['/api/samples'] });
      router.replace(`/numune/${s.id}`);
      notify(s.sendError ? 'Kaydedildi, gönderilemedi' : 'Numune kaydedildi', s.sendError ?? s.no);
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Yeni numune' }} />
      <Screen>
        <Section title="Alıcı">
          <Segmented value={mode} onChange={m => { setMode(m); if (m === 'prospect') setCharged(false); }}
            options={[{ value: 'customer', label: 'Kayıtlı müşteri' }, { value: 'prospect', label: 'Aday' }]} />
          {mode === 'customer' ? (
            <Card onPress={() => setPicker({ kind: 'customer' })} testID="sample-pick-customer">
              <T style={{ fontWeight: '600' }} color={customer ? c.text : c.textMuted}>{customer?.name ?? 'Müşteri seçin'}</T>
            </Card>
          ) : (
            <View style={{ gap: 10 }}>
              <Field label="Firma / kişi adı" value={prospectName} onChangeText={setProspectName} testID="sample-prospect-name" />
              <Field label="Telefon" value={prospectPhone} onChangeText={setProspectPhone} keyboardType="phone-pad" testID="sample-prospect-phone" />
            </View>
          )}
        </Section>

        <Section title={`Kalemler · ${totalText}`}>
          {lines.map((l, i) => {
            const p = product(l.productId);
            const unit = unitOf(l), sized = sizedOf(l), decimal = unitDecimals(unit) > 0;
            const sizes = sizesOf({ sizes: p?.sizes, unit });
            const hasSizes = Object.values(l.sizes).some(v => Number(v) > 0);
            return (
              <Card key={i} style={{ gap: 10 }} testID={`sample-line-${i}`}>
                <Pressable onPress={() => setPicker({ kind: 'product', line: i })} testID={`sample-line-${i}-product`}>
                  <T style={{ fontWeight: '600' }} color={p ? c.text : c.primary}>{p ? (p.code ? `${p.code} · ${p.name}` : p.name) : (material ? 'Hammadde / ürün seç' : 'Ürün seç')}</T>
                  {p?.stock != null && p.trackStock !== false ? <T variant="small">Stokta {sampleQty(p.stock, p.unit)}</T> : null}
                </Pressable>
                {!p ? <Field label="Açıklama (ürün seçmediyseniz)" value={l.description} onChangeText={v => setLine(i, { description: v })} testID={`sample-line-${i}-desc`} /> : null}
                {!material ? (
                  <>
                    <PartColorPicker key={l.productId ?? 'none'} colors={p?.colors ?? []} slots={colorSlots(p)} initial={l.color}
                      onChange={v => setLine(i, { color: v })} testID={`sample-line-${i}-color`} />
                    {sized ? <T variant="label">{isPairUnit(unit) ? 'Numara' : 'Beden'} dağılımı ({unit})</T> : null}
                    {sized ? <View style={styles.sizes}>
                      {sizes.map(sz => (
                        <View key={sz} style={{ alignItems: 'center', width: 52 }}>
                          <T variant="small">{sz}</T>
                          <TextInput value={l.sizes[sz] ?? ''} keyboardType="number-pad" testID={`sample-line-${i}-size-${sz}`}
                            onChangeText={v => setLine(i, { sizes: { ...l.sizes, [sz]: v.replace(/\D/g, '') } })}
                            style={[styles.sizeInput, { color: c.text, borderColor: c.border, backgroundColor: c.card }]} />
                        </View>
                      ))}
                    </View> : null}
                  </>
                ) : null}
                {!sized || !hasSizes ? (
                  <Field label={sized ? `Miktar (${unit}, ${isPairUnit(unit) ? 'numarasız' : 'bedensiz'})` : `Miktar (${unit})`} value={l.qty} keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
                    placeholder={decimal ? '0,5' : ''} testID={`sample-line-${i}-qty`}
                    onChangeText={v => setLine(i, { qty: decimal ? formatAmountInput(v, 3) : v.replace(/\D/g, '') })} />
                ) : null}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <T variant="small" testID={`sample-line-${i}-total`}>= {sampleQty(lineQty(l, !sized), unit)}</T>
                  {lines.length > 1 ? <Button title="Kaldır" variant="ghost" icon="trash" onPress={() => setLines(ls => ls.filter((_, n) => n !== i))} /> : null}
                </View>
              </Card>
            );
          })}
          <Button title="Kalem ekle" variant="secondary" icon="plus" onPress={() => setLines(ls => [...ls, emptyLine()])} testID="sample-add-line" />
        </Section>

        <Section title="Seçenekler">
          <Toggle label="Stoktan düş" sub="Gönderilince stok azalır; numune iptal edilirse geri eklenir." value={deductStock && !charged} disabled={charged}
            onChange={setDeductStock} testID="sample-deduct-stock" />
          <Toggle label="Ücretli (cariye işle)" sub={mode === 'customer' ? 'Gönderilince satış faturası kesilir (fiyatı web’den girin).' : 'Aday için kullanılamaz.'}
            value={charged} disabled={mode !== 'customer'} onChange={setCharged} testID="sample-charged" />
          <Field label="Not" value={notes} onChangeText={setNotes} multiline testID="sample-notes" />
        </Section>

        {error ? <T color={c.danger} testID="sample-error">{error}</T> : null}
        <Button title="Kaydet ve gönderildi işaretle" onPress={() => { void save(true); }} loading={busy} testID="sample-save-send" />
        <Button title="Yalnız kaydet (bekliyor)" variant="secondary" onPress={() => { void save(false); }} disabled={busy} testID="sample-save" />
      </Screen>

      <Picker visible={picker?.kind === 'customer'} title="Müşteri" loading={customers.isLoading} onClose={() => setPicker(null)}
        items={(customers.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.phone ?? undefined }))}
        onPick={id => { setCustomerId(id); setPicker(null); }} />
      <Picker visible={picker?.kind === 'product'} title={material ? 'Hammadde / ürün' : 'Ürün'} loading={products.isLoading} onClose={() => setPicker(null)}
        items={(products.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.code ?? undefined, right: x.unit, search: `${x.code ?? ''} ${x.name}` }))}
        onPick={id => { if (picker?.kind === 'product') setLine(picker.line, { productId: id, description: '', sizes: {} }); setPicker(null); }} />
    </>
  );
}

const styles = StyleSheet.create({
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sizeInput: { width: 52, height: 40, borderWidth: 1, borderRadius: 8, textAlign: 'center', fontSize: 16 },
});
