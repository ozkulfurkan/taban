import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { Picker } from '@/components/picker';
import { DateField } from '@/components/date-field';
import { Button, Card, Field, Screen, T } from '@/components/ui';
import { amountToInput, formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { notify } from '@/core/dialog';
import { isoDay, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { convertAmount } from '@shared/fx';
import { CURRENCIES, round2 } from '@shared/money';
import { KUR_DOVIZLER, kurKarsiligi, todayRate } from '@shared/cek-kur';

type Party = { id: string; name: string; currency?: string };

// Müşteriden alınan çek: müşterinin bakiyesinden düşer (çek dövizi farklıysa müşteri dövizindeki karşılığıyla)
export default function NewCek() {
  const c = useTheme();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ customerId?: string }>();
  const [customerId, setCustomerId] = useState<string | null>(params.customerId ?? null);
  const [picking, setPicking] = useState(false);
  const [borclu, setBorclu] = useState('');
  const [cekSahibi, setCekSahibi] = useState('');
  const [faturali, setFaturali] = useState(false);
  const [kurTakip, setKurTakip] = useState(false);
  const [kurDoviz, setKurDoviz] = useState<string>('USD');
  const [kurEdit, setKurEdit] = useState<string | null>(null);
  const [bankasi, setBankasi] = useState('');
  const [seriNo, setSeriNo] = useState('');
  const [tutar, setTutar] = useState('');
  const [currency, setCurrency] = useState<string | null>(null);
  const [vadesi, setVadesi] = useState('');
  const [customerAmountEdit, setCustomerAmountEdit] = useState<string | null>(null);
  const [aciklama, setAciklama] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const customers = useApi<Party[]>('/api/customers', { minimal: 'true' });
  const customer = useApi<Party>(customerId ? `/api/customers/${customerId}` : null);
  const rates = useApi<{ usd: number; eur: number }>('/api/exchange-rates');

  const custCur = customer.data?.currency || 'TRY';
  const cur = currency ?? custCur;
  const cross = !!customer.data && cur !== custCur;
  const amount = parseAmountInput(tutar);
  // Müşteriye yansıyacak tutar: TCMB kuruyla önerilir, düzenlenebilir
  const suggested = cross && amount > 0 && rates.data ? convertAmount(amount, cur, custCur, rates.data) : null;
  const customerAmountText = customerAmountEdit ?? (suggested != null ? amountToInput(suggested) : '');
  const customerAmount = parseAmountInput(customerAmountText);
  // Kur takibi yalnız TL çekte; alış kuru bugünkü TCMB kuruyla önerilir, değiştirilebilir
  const kurOn = kurTakip && cur === 'TRY';
  const kurSuggested = todayRate(rates.data, kurDoviz);
  const kurText = kurEdit ?? (kurSuggested ? amountToInput(kurSuggested, 4) : '');
  const kurNum = parseAmountInput(kurText);

  const save = async () => {
    setError('');
    if (!customerId || !customer.data) return setError('Müşteri seçin.');
    if (!cekSahibi.trim()) return setError('Çek sahibini girin.');
    if (!(amount > 0)) return setError('Çek tutarını girin.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vadesi)) return setError('Vade tarihini seçin.');
    if (cross && !(customerAmount > 0)) return setError(`Müşteriye yansıyacak ${custCur} tutarını girin.`);
    if (kurOn && !(kurNum > 0)) return setError('Alış kurunu girin.');
    setSaving(true);
    try {
      await api('/api/cek', {
        method: 'POST',
        body: {
          customerId,
          borclu: borclu.trim() || customer.data.name,
          cekSahibi: cekSahibi.trim(),
          faturali,
          bankasi: bankasi.trim() || null,
          seriNo: seriNo.trim() || null,
          tutar: round2(amount),
          currency: cur,
          vadesi,
          islemTarihi: isoDay(),
          customerAmount: cross ? round2(customerAmount) : null,
          customerCurrency: cross ? custCur : null,
          aciklama: aciklama.trim() || null,
          ...(kurOn ? { kurTakip: true, kurDoviz, kurAlisKuru: kurNum } : {}),
        },
      });
      await qc.invalidateQueries();
      router.back();
      notify('Çek kaydedildi', `${money(amount, cur)} — ${customer.data.name}`);
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Müşteriden Çek' }} />
      <Screen>
        <Card onPress={() => setPicking(true)} testID="cek-customer">
          <T variant="label">Müşteri</T>
          <T style={{ fontWeight: '600' }} color={customer.data ? c.text : c.primary}>
            {customer.data ? `${customer.data.name} · ${custCur}` : customerId ? 'Yükleniyor…' : 'Seçmek için dokunun'}
          </T>
        </Card>
        <Field label="Borçlu (çeki veren cari)" value={borclu} onChangeText={setBorclu} placeholder={customer.data?.name ?? ''} testID="cek-borclu" />
        <Field label="Çek sahibi *" value={cekSahibi} onChangeText={setCekSahibi} placeholder="Çeki yazan kişi / firma" testID="cek-sahibi" />
        <View style={styles.row}>
          <View style={{ flex: 1 }}><Field label="Banka" value={bankasi} onChangeText={setBankasi} /></View>
          <View style={{ flex: 1 }}><Field label="Seri no" value={seriNo} onChangeText={setSeriNo} autoCapitalize="characters" testID="cek-seri" /></View>
        </View>

        <View style={{ gap: 8 }}>
          <T variant="label">Çekin dövizi</T>
          <View style={styles.row}>
            {CURRENCIES.map(k => {
              const on = k === cur;
              return (
                <Pressable key={k} onPress={() => { setCurrency(k); setCustomerAmountEdit(null); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
                  <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{k}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field label={`Tutar (${cur})`} value={tutar} onChangeText={v => { setTutar(formatAmountInput(v)); setCustomerAmountEdit(null); }}
              keyboardType="decimal-pad" placeholder="0,00" testID="cek-tutar" />
          </View>
          <View style={{ flex: 1 }}>
            <DateField label="Vade" value={vadesi} onChange={setVadesi} testID="cek-vade" />
          </View>
        </View>
        {cross ? (
          <Card>
            <Field label={`Müşteriye yansıyacak (${custCur})`} value={customerAmountText}
              onChangeText={v => setCustomerAmountEdit(formatAmountInput(v))} keyboardType="decimal-pad" testID="cek-customer-amount" />
            <T variant="small">{rates.data ? 'TCMB kuruyla önerildi; değiştirebilirsiniz.' : 'Kur alınamadı; tutarı elle girin.'}</T>
          </Card>
        ) : null}
        <Field label="Açıklama" value={aciklama} onChangeText={setAciklama} placeholder="İsteğe bağlı" />
        <View style={[styles.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '600' }}>Faturalı</T>
            <T variant="small">Makbuz kesilecek çekler listesine düşer</T>
          </View>
          <Switch value={faturali} onValueChange={setFaturali} trackColor={{ true: c.primary }} testID="cek-faturali" />
        </View>
        {cur === 'TRY' ? (
          <View style={[styles.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>Kur takipli</T>
              <T variant="small">Değeri dövize bağlı izlenir; portföyde ayrı listelenir</T>
            </View>
            <Switch value={kurTakip} onValueChange={setKurTakip} trackColor={{ true: c.primary }} testID="cek-kur-takip" />
          </View>
        ) : null}
        {kurOn ? (
          <Card>
            <View style={styles.row}>
              {KUR_DOVIZLER.map(k => {
                const on = k === kurDoviz;
                return (
                  <Pressable key={k} onPress={() => { setKurDoviz(k); setKurEdit(null); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    testID={`cek-kur-${k}`}
                    style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
                    <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{k}</T>
                  </Pressable>
                );
              })}
            </View>
            <Field label={`Alış kuru (1 ${kurDoviz} = ? TL)`} value={kurText} onChangeText={v => setKurEdit(formatAmountInput(v, 4))}
              keyboardType="decimal-pad" testID="cek-kur-alis" />
            <T variant="small">
              {kurNum > 0 && amount > 0 ? `≈ ${money(kurKarsiligi(amount, kurNum) ?? 0, kurDoviz)} · ` : ''}
              {kurSuggested ? 'Bugünkü TCMB kuruyla önerildi.' : 'Kur alınamadı; elle girin.'}
            </T>
          </Card>
        ) : null}
        {error ? <T color={c.danger} testID="cek-error">{error}</T> : null}
        <Button title="Çeki kaydet" onPress={save} loading={saving} testID="cek-save" />
      </Screen>
      <Picker
        visible={picking}
        title="Müşteri seç"
        items={(customers.data ?? []).map(p => ({ id: p.id, title: p.name }))}
        loading={customers.isLoading}
        onPick={id => { setCustomerId(id); setCurrency(null); setCustomerAmountEdit(null); setPicking(false); }}
        onClose={() => setPicking(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8 },
});
