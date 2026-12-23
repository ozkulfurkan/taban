import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { CURRENCIES, CostPage, CurrencyButton, NumField, RemoveButton, costStyles, num } from '@/components/cost-ui';
import { CostVisual } from '@/components/cost-visual';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';
import { Picker } from '@/components/picker';
import { Button, Card, ErrorState, Field, Loading, Segmented, T } from '@/components/ui';
import { amountToInput, parseAmountInput as p } from '@/core/amount';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { notify } from '@/core/dialog';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { soleLayers } from '@shared/cost-layers';
import { convertCurrency } from '@shared/currency-convert';
import { isWeightMaterial } from '@shared/material-units';
import { calcProductCost, marginFromPrice, priceFromMargin } from '@shared/product-cost';

type Mat = { id: string; name: string; pricePerKg: number; currency: string; unit?: string | null };
type Part = { key: number; materialId: string; name: string; grams: string; waste: string };
type Extra = { key: number; name: string; amount: string; currency: string };
type Product = {
  id: string; name: string; currency: string; unitPrice: number; laborCostPerPair: number; laborCurrency: string;
  ciftPerKoli: number; koliFiyati: number; koliCurrency: string;
  parts: { materialId: string | null; name: string; gramsPerPiece: number; wasteRate: number }[]; extraCosts: { name: string; amount: number; currency: string }[];
};
let seq = 0;
const newPart = (x: Partial<Part> = {}): Part => ({ key: ++seq, materialId: '', name: '', grams: '', waste: '', ...x });
const inp = (n: number) => (n ? amountToInput(n, 4) : '');
const MARGINS = [10, 20, 30, 40, 50];

/** Tabancı: canlı maliyet hesabı (web /maliyet ile aynı hesap ve uç). Kaydedince ürün kartına yazılır */
export function SoleCostForm({ id }: { id?: string }) {
  const mats = useApi<Mat[]>('/api/materials');
  const company = useApi<{ usdToTry: number; eurToTry: number }>('/api/company');
  // Eski önbellekle form doldurulmasın: her açılışta tazesi okunur
  const product = useApi<Product>(id ? `/api/products/${id}` : null, undefined, { gcTime: 0, staleTime: Infinity });
  const err = mats.error || company.error || product.error;
  if (err) return <ErrorState message={(err as Error).message} onRetry={() => { void mats.refetch(); void company.refetch(); if (id) void product.refetch(); }} />;
  if (!mats.data || !company.data || (id && !product.data)) return <Loading />;
  return <Form product={product.data} materials={mats.data} rates={{ usdToTry: company.data.usdToTry || 1, eurToTry: company.data.eurToTry || 1 }} />;
}

function Form({ product, materials, rates }: { product?: Product; materials: Mat[]; rates: { usdToTry: number; eurToTry: number } }) {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const [added, setAdded] = useState<Mat[]>([]);
  const all = useMemo(() => [...added.filter(a => !materials.some(m => m.id === a.id)), ...materials], [added, materials]);
  const [f, setF] = useState(() => ({
    name: product?.name ?? '', currency: product?.currency ?? 'TRY',
    labor: inp(product?.laborCostPerPair ?? 0), laborCurrency: product?.laborCurrency ?? 'TRY',
    koli: inp(product?.koliFiyati ?? 0), cift: inp(product?.ciftPerKoli ?? 0), koliCurrency: product?.koliCurrency ?? 'TRY',
    parts: product?.parts.length ? product.parts.map(x => newPart({ materialId: x.materialId ?? '', name: x.name, grams: inp(x.gramsPerPiece), waste: inp(x.wasteRate) })) : [newPart()],
    extras: (product?.extraCosts ?? []).map((e): Extra => ({ key: ++seq, name: e.name, amount: inp(e.amount), currency: e.currency })),
  }));
  // Marj seçildiyse fiyat maliyetle değişir; fiyat elle yazıldıysa sabit kalır, marj değişir
  const [margin, setMargin] = useState<number | null>(product && product.unitPrice > 0 ? null : 20);
  const [price, setPrice] = useState(inp(product?.unitPrice ?? 0));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [newMatFor, setNewMatFor] = useState<number | null>(null);

  const set = (patch: Partial<typeof f>) => { setF(s => ({ ...s, ...patch })); setDirty(true); };
  const setPart = (key: number, patch: Partial<Part>) => { setF(s => ({ ...s, parts: s.parts.map(x => (x.key === key ? { ...x, ...patch } : x)) })); setDirty(true); };
  const setExtra = (key: number, patch: Partial<Extra>) => set({ extras: f.extras.map(x => (x.key === key ? { ...x, ...patch } : x)) });
  const mat = (mid: string) => all.find(m => m.id === mid);

  const cost = calcProductCost({
    currency: f.currency,
    parts: f.parts.map(x => { const m = mat(x.materialId); return { name: x.name || m?.name || '', gramsPerPiece: p(x.grams), wasteRate: p(x.waste), price: m?.pricePerKg ?? 0, priceCurrency: m?.currency ?? f.currency }; }),
    labor: p(f.labor), laborCurrency: f.laborCurrency, ciftPerKoli: p(f.cift), koliFiyati: p(f.koli), koliCurrency: f.koliCurrency,
    extras: f.extras.map(e => ({ name: e.name, amount: p(e.amount), currency: e.currency })),
  }, rates);
  const sale = margin !== null ? priceFromMargin(cost.total, margin) : p(price);
  const saleMargin = cost.total > 0 ? margin ?? marginFromPrice(cost.total, sale) : null;
  const profit = sale > 0 && cost.total > 0 ? sale - cost.total : null;

  const changeCurrency = (to: string) => {
    if (margin === null && sale > 0) {
      const v = convertCurrency(sale, f.currency, to, rates);
      if (Number.isFinite(v)) setPrice(amountToInput(v, 2));
    }
    set({ currency: to });
  };

  const save = async () => {
    setError('');
    if (!f.name.trim()) return setError('Ürün adını girin.');
    setSaving(true);
    try {
      const r = await api<{ id: string }>(product ? `/api/product-costs/${product.id}` : '/api/product-costs', {
        method: product ? 'PUT' : 'POST',
        body: {
          name: f.name.trim(), currency: f.currency, unitPrice: sale, laborCostPerPair: p(f.labor), laborCurrency: f.laborCurrency,
          ciftPerKoli: p(f.cift), koliFiyati: p(f.koli), koliCurrency: f.koliCurrency,
          parts: f.parts.filter(x => x.materialId || x.name.trim() || p(x.grams) > 0)
            .map(x => ({ materialId: x.materialId || null, name: x.name.trim() || mat(x.materialId)?.name || '', gramsPerPiece: p(x.grams), wasteRate: p(x.waste) })),
          extraCosts: f.extras.filter(e => e.name.trim() || p(e.amount) > 0).map(e => ({ name: e.name, amount: p(e.amount), currency: e.currency })),
        },
      });
      setDirty(false);
      for (const k of ['/api/product-costs', '/api/products', '/api/materials']) void qc.invalidateQueries({ queryKey: [k] });
      notify('Maliyet kaydedildi', f.name.trim(), 'success');
      // Kayıt durumu işlensin ki "kaydedilmemiş değişiklik" sorusu çıkmasın
      if (!product) setTimeout(() => router.replace(`/maliyet/${r.id}`), 50);
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); }
    finally { setSaving(false); }
  };

  return (
    <>
      <CostPage title={product ? product.name : 'Yeni maliyet hesabı'} dirty={dirty}
        main={{ label: 'Çift maliyeti', value: cost.total, decimals: 2, suffix: ` ${f.currency}` }}
        sub={{ label: saleMargin === null ? 'Satış' : `Satış · ${saleMargin < 0 ? 'zarar' : 'kâr'} %${Math.abs(saleMargin).toLocaleString('tr-TR')}`, text: `${num(sale)} ${f.currency}` }}>
        <Card><CostVisual shape="sole" layers={soleLayers(cost)} format={v => `${num(v)} ${f.currency}`} emptyText="Hammadde ve gramı yazdıkça taban dolar." /></Card>
        {cost.missingRates.length ? (
          <Card style={{ backgroundColor: c.warningSoft }} testID="cost-rate-warning"><T color={c.warning}>{cost.missingRates.join(' ve ')} kuru girilmemiş; tutarlar çevrilmeden toplanıyor. Kuru web&apos;de Ayarlar&apos;dan girin.</T></Card>
        ) : null}

        <Field label="Ürün adı *" value={f.name} onChangeText={name => set({ name })} placeholder="örn. Campus Taban" testID="cost-name" editable={canWrite} />
        <Segmented value={f.currency} onChange={changeCurrency} options={CURRENCIES.map(x => ({ value: x as string, label: x === 'TRY' ? 'TL' : x }))} />

        <T variant="heading">Hammadde</T>
        {f.parts.map((x, i) => {
          const m = mat(x.materialId);
          return (
            <Animated.View key={x.key} entering={FadeInDown.duration(220)} layout={LinearTransition.duration(180)}>
              <Card testID={`cost-part-${i}`}>
                <Pressable onPress={() => setPickFor(x.key)} accessibilityRole="button" testID={`cost-material-${i}`} style={[styles.pick, { borderColor: m ? c.border : c.primary, backgroundColor: m ? c.card : c.primarySoft }]}>
                  <T style={{ fontWeight: '600', flex: 1 }} color={m ? c.text : c.primary} numberOfLines={1}>{m?.name ?? 'Hammadde seçin'}</T>
                  {m ? <T variant="small">{num(m.pricePerKg)} {m.currency}/kg</T> : null}
                </Pressable>
                <View style={costStyles.line}>
                  <NumField label="Net gram" value={x.grams} onChange={grams => setPart(x.key, { grams })} testID={`cost-grams-${i}`} />
                  <NumField label="Fire %" value={x.waste} onChange={waste => setPart(x.key, { waste })} testID={`cost-waste-${i}`} />
                </View>
                <Field label="Parça adı (isteğe bağlı)" value={x.name} onChangeText={name => setPart(x.key, { name })} placeholder={m?.name ?? 'örn. Topuk'} />
                <View style={costStyles.between}>
                  <T variant="money" testID={`cost-part-cost-${i}`}>{num(cost.parts[i].cost)} {f.currency}</T>
                  <RemoveButton label={`${i + 1}. parçayı sil`} onPress={() => set({ parts: f.parts.filter(y => y.key !== x.key) })} testID={`cost-remove-${i}`} />
                </View>
              </Card>
            </Animated.View>
          );
        })}
        <Button title="Parça ekle" icon="plus" variant="secondary" onPress={() => set({ parts: [...f.parts, newPart()] })} testID="cost-add-part" />

        <T variant="heading">İşçilik ve diğer</T>
        <Card>
          <View style={costStyles.line}>
            <NumField label="İşçilik (çift başına)" value={f.labor} onChange={labor => set({ labor })} testID="cost-labor" />
            <CurrencyButton name="İşçilik dövizi" value={f.laborCurrency} onChange={laborCurrency => set({ laborCurrency })} />
          </View>
          <View style={costStyles.line}>
            <NumField label="Koli fiyatı" value={f.koli} onChange={koli => set({ koli })} testID="cost-koli" />
            <NumField label="Koli içi çift" value={f.cift} onChange={cift => set({ cift })} testID="cost-cift" />
            <CurrencyButton name="Koli dövizi" value={f.koliCurrency} onChange={koliCurrency => set({ koliCurrency })} />
          </View>
          {p(f.koli) > 0 && !p(f.cift) ? <T variant="small" color={c.warning}>Koli içi çift sayısını da yazın; yoksa koli maliyete girmez.</T> : null}
        </Card>
        {f.extras.map((e, i) => (
          <Animated.View key={e.key} entering={FadeInDown.duration(220)}>
            <Card>
              <View style={costStyles.between}>
                <View style={{ flex: 1 }}><Field label="Ek maliyet" value={e.name} onChangeText={name => setExtra(e.key, { name })} placeholder="örn. Boya, nakliye" testID={`cost-extra-name-${i}`} /></View>
                <RemoveButton label={`${i + 1}. ek maliyeti sil`} onPress={() => set({ extras: f.extras.filter(y => y.key !== e.key) })} />
              </View>
              <View style={costStyles.line}>
                <NumField label="Tutar (çift başına)" value={e.amount} onChange={amount => setExtra(e.key, { amount })} testID={`cost-extra-${i}`} />
                <CurrencyButton name="Ek maliyet dövizi" value={e.currency} onChange={currency => setExtra(e.key, { currency })} />
              </View>
            </Card>
          </Animated.View>
        ))}
        <Button title="Ek maliyet ekle" icon="plus" variant="ghost" onPress={() => set({ extras: [...f.extras, { key: ++seq, name: '', amount: '', currency: f.currency }] })} testID="cost-add-extra" />

        <T variant="heading">Satış fiyatı</T>
        <Card>
          <T variant="label">Kâr marjı (satış üzerinden)</T>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {MARGINS.map(m => {
              const on = saleMargin === m;
              return (
                <Pressable key={m} onPress={() => { setMargin(m); setDirty(true); }} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`cost-margin-${m}`}
                  style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primary : c.card }]}>
                  <T color={on ? c.primaryText : c.text} style={{ fontWeight: '700' }}>%{m}</T>
                </Pressable>
              );
            })}
          </View>
          <NumField label={`Fiyat (${f.currency})`} value={margin !== null ? inp(sale) : price} onChange={v => { setMargin(null); setPrice(v); setDirty(true); }} testID="cost-price" />
          {profit !== null ? <T color={profit < 0 ? c.danger : c.success} style={{ fontWeight: '600' }} testID="cost-profit">{profit < 0 ? 'Zarar' : 'Kâr'}: çift başına {num(Math.abs(profit))} {f.currency}</T> : null}
        </Card>
        {error ? <T color={c.danger} testID="cost-error">{error}</T> : null}
        {canWrite ? <Button title={product ? 'Kaydet' : 'Ürün olarak kaydet'} onPress={save} loading={saving} testID="cost-save" /> : null}
      </CostPage>
      <Picker visible={pickFor !== null} title="Hammadde" onClose={() => setPickFor(null)}
        items={[...(canWrite ? [{ id: '+', title: '+ Yeni hammadde ekle' }] : []), ...all.filter(m => isWeightMaterial(m)).map(m => ({ id: m.id, title: m.name, right: `${num(m.pricePerKg)} ${m.currency}/kg` }))]}
        onPick={mid => {
          const key = pickFor;
          setPickFor(null);
          if (key === null) return;
          // iOS kapanan pencerenin üstüne yenisini açmaz; kısa bekleme gerekir
          if (mid === '+') setTimeout(() => setNewMatFor(key), 450);
          else setPart(key, { materialId: mid });
        }} />
      {newMatFor !== null ? <NewMaterial onClose={() => setNewMatFor(null)} onCreated={m => { setAdded(a => [m, ...a]); setPart(newMatFor, { materialId: m.id }); setNewMatFor(null); }} /> : null}
    </>
  );
}

function NewMaterial({ onClose, onCreated }: { onClose: () => void; onCreated: (m: Mat) => void }) {
  const c = useTheme();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!name.trim() || !(p(price) > 0)) return setError('Ad ve kg fiyatını girin.');
    setBusy(true); setError('');
    try { onCreated(await api<Mat>('/api/materials', { method: 'POST', body: { name: name.trim(), pricePerKg: p(price), currency, unit: 'kg' } })); }
    catch (e: any) { setError(e?.message || 'Kaydedilemedi'); setBusy(false); }
  };
  return (
    <KeyboardSheet onClose={onClose}>
      <KeyboardScroll contentContainerStyle={{ gap: 12 }}>
        <T variant="heading">Yeni hammadde</T>
        <Field label="Hammadde adı" value={name} onChangeText={setName} placeholder="örn. TPU 60 Shore" testID="cost-mat-name" />
        <View style={costStyles.line}>
          <NumField label="Kg fiyatı" value={price} onChange={setPrice} testID="cost-mat-price" />
          <CurrencyButton name="Hammadde dövizi" value={currency} onChange={setCurrency} testID="cost-mat-currency" />
        </View>
        {error ? <T color={c.danger}>{error}</T> : null}
        <Button title="Hammaddeyi ekle" onPress={save} loading={busy} testID="cost-mat-save" />
      </KeyboardScroll>
    </KeyboardSheet>
  );
}

const styles = StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 },
  chip: { flex: 1, alignItems: 'center', borderWidth: 1.5, borderRadius: 12, paddingVertical: 9 },
});
