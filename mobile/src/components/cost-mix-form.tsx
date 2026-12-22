import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { CostPage, CurrencyButton, NumField, RemoveButton, costStyles, num } from '@/components/cost-ui';
import { CostVisual } from '@/components/cost-visual';
import { Button, Card, ErrorState, Field, Loading, Segmented, T } from '@/components/ui';
import { amountToInput, parseAmountInput as p } from '@/core/amount';
import { api } from '@/core/api';
import { useAuth, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { mixLayers } from '@shared/cost-layers';
import { calcResults, unnamedItem } from '@shared/material-calc';
import { matchesText } from '@shared/search';

export type SavedMix = {
  id: string; name: string; notes: string | null; createdAt: string; kurUsd: number; kurEur: number; kdvRate: number; laborPerKg: number; laborCur: string;
  vadeOrani: number; vadeAy: number; items: { name: string; qty: number; currency: string; unitPriceExVat: number }[];
};
// Fiyat tek kutu: KDV hariç / dahil seçimi tüm satırlar için ortaktır (telefonda iki fiyat kutusu yerine)
type Item = { key: number; name: string; qty: string; currency: string; price: string };
let seq = 0;
const inp = (n: number) => (n ? amountToInput(n, 4) : '');
const row = (x: Partial<Item> = {}): Item => ({ key: ++seq, name: '', qty: '', currency: 'TRY', price: '', ...x });

/** Hammaddeci: kg maliyeti (web /hesaplayici ile aynı hesap ve kayıtlar) */
export function MixCostForm({ id }: { id?: string }) {
  const saved = useApi<SavedMix>(id ? `/api/hesaplayici/${id}` : null, undefined, { gcTime: 0, staleTime: Infinity });
  const tcmb = useApi<{ usd: number; eur: number }>(id ? null : '/api/tcmb-rates', undefined, { retry: false, staleTime: 30 * 60 * 1000 });
  // Merkez Bankası kuru alınamazsa firmanın kayıtlı kuru
  const company = useApi<{ usdToTry?: number; eurToTry?: number }>(tcmb.isError ? '/api/company' : null, undefined, { retry: false });
  if (saved.error) return <ErrorState message={(saved.error as Error).message} onRetry={() => { void saved.refetch(); }} />;
  const ratesReady = !!id || !!tcmb.data || (tcmb.isError && (!!company.data || company.isError));
  if (!ratesReady || (id && !saved.data)) return <Loading />;
  const real = (n?: number) => (n && n > 1 ? n : 0);
  return <Form saved={saved.data} usd={tcmb.data?.usd ?? real(company.data?.usdToTry)} eur={tcmb.data?.eur ?? real(company.data?.eurToTry)} />;
}

function Form({ saved, usd, eur }: { saved?: SavedMix; usd: number; eur: number }) {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const { user } = useAuth();
  // Düzenleyici silemez (sunucu da reddeder)
  const canDelete = user?.type === 'staff' && (user.role === 'ADMIN' || user.role === 'COMPANY_OWNER');
  const history = useApi<SavedMix[]>('/api/hesaplayici');
  const names = useMemo(() => Array.from(new Set((history.data ?? []).flatMap(x => x.items.map(i => i.name.trim())).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr')), [history.data]);
  const [f, setF] = useState(() => ({
    name: saved?.name ?? '', notes: saved?.notes ?? '', usd: inp(saved?.kurUsd ?? usd), eur: inp(saved?.kurEur ?? eur), kdv: saved?.kdvRate ?? 0.2,
    labor: inp(saved?.laborPerKg ?? 0), laborCur: saved?.laborCur ?? 'TRY', oran: inp(saved?.vadeOrani ?? 0), ay: saved?.vadeAy ? String(saved.vadeAy) : '',
    items: saved?.items.length ? saved.items.map(i => row({ name: i.name, qty: inp(i.qty), currency: i.currency, price: inp(i.unitPriceExVat) })) : [row()],
  }));
  const [incl, setIncl] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof f>) => { setF(s => ({ ...s, ...patch })); setDirty(true); };
  const setItem = (key: number, patch: Partial<Item>) => set({ items: f.items.map(i => (i.key === key ? { ...i, ...patch } : i)) });

  const items = f.items.map(i => ({ name: i.name, qty: p(i.qty), currency: i.currency, unitPriceExVat: incl ? p(i.price) / (1 + f.kdv) : p(i.price) }));
  const ay = Math.min(60, parseInt(f.ay, 10) || 0);
  const r = calcResults(items, p(f.usd), p(f.eur), f.kdv, p(f.labor), f.laborCur, p(f.oran), ay);
  const uses = (x: string) => (f.laborCur === x && p(f.labor) > 0) || items.some(i => i.currency === x && i.unitPriceExVat > 0);
  const noRate = [uses('USD') && !p(f.usd) ? 'USD' : '', uses('EUR') && !p(f.eur) ? 'EUR' : ''].filter(Boolean);

  // KDV hariç ↔ dahil: yazılmış fiyatlar karşılığına çevrilir, maliyet değişmez
  const toggleVat = (v: boolean) => {
    if (v === incl) return;
    const k = 1 + f.kdv;
    setF(s => ({ ...s, items: s.items.map(i => ({ ...i, price: p(i.price) ? amountToInput(v ? p(i.price) * k : p(i.price) / k, 4) : i.price })) }));
    setIncl(v);
  };

  const save = async () => {
    setError('');
    if (!f.name.trim()) return setError('Hesaplama adını girin.');
    const n = unnamedItem(items);
    if (n) return setError(`${n}. satırda malzeme adı yok. Adını yazın ya da satırı silin.`);
    setSaving(true);
    try {
      const d = await api<{ id: string }>(saved ? `/api/hesaplayici/${saved.id}` : '/api/hesaplayici', {
        method: saved ? 'PUT' : 'POST',
        body: { name: f.name.trim(), notes: f.notes, kurUsd: p(f.usd), kurEur: p(f.eur), kdvRate: f.kdv, laborPerKg: p(f.labor), laborCur: f.laborCur, vadeOrani: p(f.oran), vadeAy: ay, items },
      });
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ['/api/hesaplayici'] });
      notify('Hesaplama kaydedildi', f.name.trim(), 'success');
      if (!saved) setTimeout(() => router.replace(`/maliyet/${d.id}`), 50);
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!saved || !(await confirm('Hesaplama silinsin mi?', saved.name, 'Sil', true))) return;
    try {
      await api(`/api/hesaplayici/${saved.id}`, { method: 'DELETE' });
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ['/api/hesaplayici'] });
      setTimeout(() => router.back(), 50);
    } catch (e: any) { setError(e?.message || 'Silinemedi'); }
  };

  return (
    <CostPage title={saved ? saved.name : 'Yeni maliyet hesabı'} dirty={dirty}
      headerRight={saved && canDelete ? () => <RemoveButton label="Hesaplamayı sil" onPress={() => { void remove(); }} testID="mix-delete" /> : undefined}
      main={{ label: r.vadeli ? `1 kg maliyeti · ${ay} ay vadeli` : '1 kg maliyeti', value: r.vadeli ? r.vadeliPerKgUSD : r.perKgUSD, decimals: 4, suffix: ' $' }}
      sub={{ label: 'TL karşılığı', text: `${num(r.vadeli ? r.vadeliPerKgTL : r.perKgTL)} TL` }}>
      <Card><CostVisual shape="tank" layers={mixLayers(items)} format={v => `${num(v)} kg`} emptyText="Malzeme ve miktar yazdıkça kazan dolar." /></Card>
      {noRate.length ? <Card style={{ backgroundColor: c.warningSoft }}><T color={c.warning}>{noRate.join(' ve ')} kuru boş; bu dövizdeki tutarlar maliyete girmiyor.</T></Card> : null}

      <Field label="Hesaplama adı *" value={f.name} onChangeText={name => set({ name })} placeholder="örn. Beyaz Taban Formülü" testID="mix-name" />

      <T variant="heading">Karışım</T>
      <Segmented value={incl ? 'in' : 'ex'} onChange={v => toggleVat(v === 'in')} options={[{ value: 'ex', label: 'Fiyat KDV hariç' }, { value: 'in', label: 'Fiyat KDV dahil' }]} />
      {f.items.map((i, k) => {
        const hints = focus === i.key ? names.filter(n => n !== i.name && matchesText(n, i.name.trim())).slice(0, 8) : [];
        return (
          <Animated.View key={i.key} entering={FadeInDown.duration(220)} layout={LinearTransition.duration(180)}>
            <Card testID={`mix-item-${k}`}>
              <View style={costStyles.between}>
                <View style={{ flex: 1 }}><Field label={`Malzeme${r.totalWeight > 0 && p(i.qty) > 0 ? ` · %${((p(i.qty) / r.totalWeight) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}` : ''}`}
                  value={i.name} onChangeText={name => setItem(i.key, { name })} onFocus={() => setFocus(i.key)} placeholder="Malzeme adı" testID={`mix-material-${k}`} /></View>
                <RemoveButton label={`${k + 1}. satırı sil`} onPress={() => set({ items: f.items.filter(x => x.key !== i.key) })} />
              </View>
              {hints.length ? (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {hints.map(n => (
                    <Pressable key={n} onPress={() => { setItem(i.key, { name: n }); setFocus(null); }} accessibilityRole="button"
                      style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: c.primarySoft }}><T variant="small" color={c.primary}>{n}</T></Pressable>
                  ))}
                </ScrollView>
              ) : null}
              <View style={costStyles.line}>
                <NumField label="Miktar (kg)" value={i.qty} onChange={qty => setItem(i.key, { qty })} testID={`mix-qty-${k}`} />
                <NumField label="Kg fiyatı" value={i.price} onChange={price => setItem(i.key, { price })} testID={`mix-price-${k}`} />
                <CurrencyButton name={`${k + 1}. satır dövizi`} value={i.currency} onChange={currency => setItem(i.key, { currency })} testID={`mix-cur-${k}`} />
              </View>
            </Card>
          </Animated.View>
        );
      })}
      <Button title="Malzeme ekle" icon="plus" variant="secondary" testID="mix-add" onPress={() => set({ items: [...f.items, row({ currency: f.items[f.items.length - 1]?.currency ?? 'TRY' })] })} />

      <T variant="heading">İşçilik, vade ve kur</T>
      <Card>
        <View style={costStyles.line}>
          <NumField label="kg başına işçilik" value={f.labor} onChange={labor => set({ labor })} testID="mix-labor" />
          <CurrencyButton name="İşçilik dövizi" value={f.laborCur} onChange={laborCur => set({ laborCur })} />
        </View>
        <View style={costStyles.line}>
          <NumField label="Aylık vade farkı (%)" value={f.oran} onChange={oran => set({ oran })} testID="mix-oran" />
          <View style={{ flex: 1 }}><Field label="Vade (ay)" value={f.ay} onChangeText={v => set({ ay: v.replace(/\D/g, '').slice(0, 2) })} keyboardType="number-pad" placeholder="0" testID="mix-ay" /></View>
        </View>
        {r.vadeli ? <T variant="small" testID="mix-carpan">Çarpan {num(r.vadeCarpani)} · peşin {num(r.perKgUSD, 4)} $ → vadeli {num(r.vadeliPerKgUSD, 4)} $</T> : null}
        <View style={costStyles.line}>
          <NumField label="USD kuru" value={f.usd} onChange={v => set({ usd: v })} testID="mix-usd" />
          <NumField label="EUR kuru" value={f.eur} onChange={v => set({ eur: v })} testID="mix-eur" />
        </View>
        <T variant="label">KDV oranı</T>
        <Segmented value={String(f.kdv)} onChange={v => {
          const k = Number(v);
          // KDV dahil yazılmış fiyat, hariç tutarı aynı kalacak şekilde yeni orana taşınır (web ile aynı)
          set({ kdv: k, ...(incl ? { items: f.items.map(i => ({ ...i, price: p(i.price) ? amountToInput((p(i.price) / (1 + f.kdv)) * (1 + k), 4) : i.price })) } : {}) });
        }} options={[0.08, 0.1, 0.18, 0.2].map(k => ({ value: String(k), label: `%${Math.round(k * 100)}` }))} />
      </Card>
      <Card>
        {([['Toplam ağırlık', `${num(r.totalWeight)} kg`], ['Malzeme (KDV hariç)', `${num(r.matCostExVat)} TL`], ['KDV', `${num(r.kdvAmount)} TL`], ['İşçilik', `${num(r.laborTL)} TL`]] as const).map(([a, b]) => (
          <View key={a} style={costStyles.between}><T variant="small">{a}</T><T variant="money">{b}</T></View>
        ))}
      </Card>
      <Field label="Notlar" value={f.notes} onChangeText={notes => set({ notes })} placeholder="İsteğe bağlı" />
      {error ? <T color={c.danger} testID="cost-error">{error}</T> : null}
      {canWrite ? <Button title="Kaydet" onPress={save} loading={saving} testID="cost-save" /> : null}
    </CostPage>
  );
}
