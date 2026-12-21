import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Icon } from '@/components/icon';
import { Button, Card, ErrorState, Field, Loading, Screen, T } from '@/components/ui';
import { useCanDelete } from '@/core/auth';
import { api } from '@/core/api';
import { confirm, notify } from '@/core/dialog';
import { amountToInput, crossAmounts, formatAmountInput, parseAmountInput } from '@/core/amount';
import { fmt, isoDay, money } from '@/core/format';
import { useApi } from '@/core/query';
import { shareReceiptPdf } from '@/core/receipts';
import type { PartyKind } from '@/core/statement';
import { useTheme } from '@/hooks/use-theme';
import { crossRate } from '@shared/fx';
import { round2 } from '@shared/money';

type Account = { id: string; name: string; type: string; currency: string; balance: number };
type Payment = {
  id: string; amount: number; currency?: string | null; method?: string | null; notes?: string | null; date: string;
  accountId?: string | null; originalAmount?: number | null; originalCurrency?: string | null; exchangeRate?: number | null;
};
type Party = { id: string; name: string; currency: string; balance: number; payments?: Payment[] };

// Tahsilat (müşteri) / ödeme (tedarikçi). Hesap dövizi carinin dövizinden farklıysa
// kur girilir ve cariye carinin dövizinde kaydedilir (web ile aynı kural ve not biçimi).
// Cariye kaydedilecek tutar elle de girilebilir; kur ondan hesaplanır (G-18).
// ?paymentId=… ile mevcut kayıt düzenlenir / silinir (G-10); çek ve transferde yalnız tarih ve açıklama.
export default function Hareket() {
  const { kind, id, paymentId } = useLocalSearchParams<{ kind: PartyKind; id: string; paymentId?: string }>();
  const k: PartyKind = kind === 'supplier' ? 'supplier' : 'customer';
  const party = useApi<Party>(`/api/${k === 'customer' ? 'customers' : 'suppliers'}/${id}`);
  const accounts = useApi<Account[]>('/api/accounts');
  const title = paymentId ? 'Kaydı düzenle' : k === 'customer' ? 'Tahsilat' : 'Ödeme';
  if (party.isLoading || accounts.isLoading) return <><Stack.Screen options={{ title }} /><Loading /></>;
  if (party.error || accounts.error) return <><Stack.Screen options={{ title }} /><ErrorState message={((party.error || accounts.error) as Error).message} /></>;
  const editing = paymentId ? party.data!.payments?.find(p => p.id === paymentId) ?? null : null;
  if (paymentId && !editing) return <><Stack.Screen options={{ title }} /><ErrorState message="Kayıt bulunamadı" /></>;
  return <HareketForm k={k} id={id} party={party.data!} accounts={accounts.data ?? []} editing={editing} />;
}

function HareketForm({ k, id, party, accounts, editing }: { k: PartyKind; id: string; party: Party; accounts: Account[]; editing: Payment | null }) {
  const c = useTheme();
  const qc = useQueryClient();
  const canDelete = useCanDelete();
  const rates = useApi<{ usd: number; eur: number }>('/api/exchange-rates');
  // Çek ve hesaplar arası transfer: yalnız tarih ve açıklama (sunucu kuralı)
  const limited = !!editing && (editing.method === 'Çek' || editing.method === 'Transfer');
  // Kasasız kayıt (alacak / borç fişi): hesap seçilmez
  const noAccount = !!editing && !editing.accountId;

  const [pickedAccountId, setAccountId] = useState<string | null>(editing?.accountId ?? null);
  const [accountsOpen, setAccountsOpen] = useState(false);
  // Makbuz da kes: kayıttan sonra bu ödeme için makbuz kesilir ve PDF paylaşım menüsü açılır
  const [receiptAlso, setReceiptAlso] = useState(false);
  const [amount, setAmount] = useState(editing ? amountToInput(editing.originalAmount ?? editing.amount) : '');
  // Elle girilen kur, hangi hesap için girildiğiyle birlikte tutulur (hesap değişince öneriye döner)
  const [rateEdit, setRateEdit] = useState<{ accountId: string; value: string } | null>(
    editing?.exchangeRate && editing.accountId ? { accountId: editing.accountId, value: amountToInput(editing.exchangeRate, 4) } : null);
  // Elle girilen cari tutarı (G-18); kur ondan hesaplanır
  const [recordedEdit, setRecordedEdit] = useState<{ accountId: string; value: string } | null>(null);
  const [date, setDate] = useState(editing ? isoDay(new Date(editing.date)) : isoDay());
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const cur = party.currency || 'TRY';
  // Varsayılan hesap: carinin dövizindeki ilk hesap
  const accountId = noAccount ? null : pickedAccountId ?? (accounts.find(a => a.currency === cur) ?? accounts[0])?.id ?? null;
  const account = accounts.find(a => a.id === accountId) ?? null;
  const cross = !!account && account.currency !== cur;
  // Farklı dövizde TCMB kuruyla öneri (1 cari dövizi = X hesap dövizi), düzenlenebilir
  const suggested = cross && rates.data ? crossRate(cur, account!.currency, rates.data) : null;
  const rateInput = !cross ? '' : rateEdit && rateEdit.accountId === account!.id
    ? rateEdit.value
    : suggested ? amountToInput(suggested, 4) : '';

  const amt = parseAmountInput(amount);
  const recEditOn = cross && !!recordedEdit && recordedEdit.accountId === account!.id;
  const x = useMemo(() => crossAmounts(amt, parseAmountInput(rateInput), recEditOn ? recordedEdit!.value : null), [amt, rateInput, recEditOn, recordedEdit]);
  const recorded = cross ? x.recorded : round2(amt);
  const r = cross ? x.rate : 0;
  const rateShown = recEditOn ? (r > 0 ? amountToInput(r, 4) : '') : rateInput;
  const recordedShown = recEditOn ? recordedEdit!.value : x.recorded > 0 ? amountToInput(x.recorded) : '';
  const setRate = (v: string) => { if (account) { setRateEdit({ accountId: account.id, value: v }); setRecordedEdit(null); } };
  const setRecorded = (v: string) => { if (account) setRecordedEdit({ accountId: account.id, value: v }); };
  // Kasa tutarı değişince cari tutarı yeniden kurdan hesaplanır (web ile aynı): elle cari tutarı kura çevrilir
  const changeAmount = (v: string) => {
    if (recEditOn && account) { setRateEdit({ accountId: account.id, value: rateShown }); setRecordedEdit(null); }
    setAmount(formatAmountInput(v));
  };

  const title = editing ? 'Kaydı düzenle' : k === 'customer' ? 'Tahsilat' : 'Ödeme';

  const remove = async () => {
    if (!editing) return;
    if (!(await confirm('Kayıt silinsin mi?', `${money(editing.amount, editing.currency || cur)} · ${party.name}\nKasa ve cari bakiyesi geri alınır.${editing.method === 'Çek' ? ' Çek portföye döner.' : ''}`, 'Sil', true))) return;
    setDeleting(true);
    try {
      await api(`/api/payments/${editing.id}`, { method: 'DELETE' });
      await qc.invalidateQueries();
      router.back();
      notify('Kayıt silindi');
    } catch (e: any) {
      notify('Silinemedi', e?.message || '');
    } finally {
      setDeleting(false);
    }
  };

  const save = async () => {
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Tarih seçin.');
    if (editing) {
      if (!limited && !noAccount && !account) return setError('Kasa / banka hesabı seçin.');
      if (!limited && !(amt > 0)) return setError('Tutar girin.');
      if (!limited && cross && !(recorded > 0 && r > 0)) return setError('Kur ya da cariye kaydedilecek tutarı girin.');
      setSaving(true);
      try {
        const body: Record<string, unknown> = { date, notes: notes.trim() || null };
        if (!limited) {
          body.amount = recorded;
          if (!noAccount) body.accountId = account!.id;
          body.originalAmount = cross ? round2(amt) : null;
          body.originalCurrency = cross ? account!.currency : null;
          body.exchangeRate = cross ? r : null;
        }
        await api(`/api/payments/${editing.id}`, { method: 'PUT', body });
        await qc.invalidateQueries();
        router.back();
        notify('Kayıt güncellendi');
      } catch (e: any) {
        setError(e?.message || 'Kaydedilemedi');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!account) return setError('Kasa / banka hesabı seçin.');
    if (!(amt > 0)) return setError('Tutar girin.');
    if (cross && !(recorded > 0 && r > 0)) return setError('Kur ya da cariye kaydedilecek tutarı girin.');
    setSaving(true);
    try {
      const rateNote = cross ? `${fmt(amt)} ${account.currency} | Kur: 1 ${cur} = ${amountToInput(r, 4)} ${account.currency}` : '';
      const created = await api<{ id: string }>('/api/payments', {
        method: 'POST',
        body: {
          [k === 'customer' ? 'customerId' : 'supplierId']: id,
          accountId: account.id,
          amount: recorded,
          currency: cur,
          originalAmount: cross ? round2(amt) : null,
          originalCurrency: cross ? account.currency : null,
          exchangeRate: cross ? r : null,
          date,
          notes: [notes.trim(), rateNote].filter(Boolean).join(' | ') || null,
        },
      });
      let receiptId: string | null = null;
      if (receiptAlso) {
        try {
          const r = await api<{ id: string }>('/api/receipts', {
            method: 'POST',
            body: { type: k === 'customer' ? 'TAHSILAT' : 'TEDIYE', [k === 'customer' ? 'customerId' : 'supplierId']: id, paymentIds: [created.id], cekIds: [], date },
          });
          receiptId = r.id;
        } catch (e: any) {
          notify('Makbuz kesilemedi', `${e?.message || ''}\nKayıt yapıldı; makbuzu cari → Makbuzlar ekranından kesebilirsiniz.`);
        }
      }
      await qc.invalidateQueries();
      router.back();
      if (receiptId) await shareReceiptPdf(receiptId).catch(() => {});
      else notify(`${title} kaydedildi`, `${money(recorded, cur)} — ${party.name}`);
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Native modal olarak sunulmaz: ayar veri yüklendikten sonra geldiği için ekran açıkken
          sayfadan modala dönüyor ve dokunuşlarda yeniden çiziliyordu */}
      <Stack.Screen options={{ title }} />
      <Screen>
        <T variant="heading">{party.name}</T>
        <T variant="small">Güncel bakiye: {money(party.balance, cur)}</T>
        {editing ? <T variant="small">{editing.method || 'Ödeme'} · kayıtlı {money(editing.amount, editing.currency || cur)}</T> : null}
        {limited ? (
          <T variant="small" color={c.warning} testID="payment-limited">
            {editing!.method === 'Transfer' ? 'Hesaplar arası transferde' : 'Çek ile yapılan kayıtta'} yalnız tarih ve açıklama değiştirilebilir. Tutarı değiştirmek için kaydı silip yeniden girin.
          </T>
        ) : null}

        {limited || noAccount ? null : <View style={{ gap: 8 }}>
          <T variant="label">{k === 'customer' ? 'Paranın girdiği hesap' : 'Paranın çıktığı hesap'}</T>
          {accounts.length === 0 ? (
            <T variant="small">Kasa / banka hesabı yok. Web uygulamasından ekleyebilirsiniz.</T>
          ) : (
            // Açılır liste: seçili hesap gösterilir, dokununca kasa ve banka hesapları açılır
            <View style={[styles.dropdown, { borderColor: accountsOpen ? c.primary : c.border, backgroundColor: c.card }]}>
              <Pressable
                onPress={() => setAccountsOpen(o => !o)}
                accessibilityRole="button"
                accessibilityState={{ expanded: accountsOpen }}
                style={styles.dropdownHead}
                testID="payment-account"
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={{ fontWeight: '600' }} numberOfLines={1}>{account ? account.name : 'Hesap seçin'}</T>
                  {account ? <T variant="small">{account.type} · {account.currency}</T> : null}
                </View>
                <T color={c.primary} style={{ fontSize: 16 }}>{accountsOpen ? '▲' : '▼'}</T>
              </Pressable>
              {accountsOpen ? [...accounts].sort((a, b) => Number(b.currency === cur) - Number(a.currency === cur)).map(a => {
                const on = a.id === accountId;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => { setAccountId(a.id); setAccountsOpen(false); }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={({ pressed }) => [styles.option, { borderTopColor: c.border, backgroundColor: on ? c.primarySoft : 'transparent' }, pressed && { opacity: 0.6 }]}
                    testID={`payment-account-${a.id}`}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={{ fontWeight: on ? '700' : '500' }} color={on ? c.primary : c.text} numberOfLines={1}>{a.name}</T>
                      <T variant="small">{a.type} · {a.currency}</T>
                    </View>
                    <T variant="small">{money(a.balance, a.currency)}</T>
                  </Pressable>
                );
              }) : null}
            </View>
          )}
        </View>}

        {limited ? null : (
          <Field label={`Tutar${account ? ` (${account.currency})` : noAccount ? ` (${cur})` : ''}`} value={amount} onChangeText={changeAmount}
            keyboardType="decimal-pad" placeholder="0,00" testID="payment-amount" />
        )}

        {cross && !limited ? (
          <Card>
            <Field label={`Kur: 1 ${cur} = ? ${account!.currency}`} value={rateShown} onChangeText={v => setRate(formatAmountInput(v, 4))} keyboardType="decimal-pad" testID="payment-rate" />
            <Field label={`Cariye kaydedilecek (${cur})`} value={recordedShown} onChangeText={v => setRecorded(formatAmountInput(v))}
              keyboardType="decimal-pad" placeholder="0,00" testID="payment-recorded" />
            <T variant="small">
              Kuru ya da cariye kaydedilecek tutarı değiştirebilirsiniz; biri diğerini hesaplar.
              {rates.data ? '' : ' (TCMB kuru alınamadı, kuru elle girin)'}
            </T>
          </Card>
        ) : null}

        <DateField label="Tarih" value={date} onChange={setDate} />
        <Field label="Açıklama" value={notes} onChangeText={setNotes} placeholder="İsteğe bağlı" multiline style={{ minHeight: 70, paddingTop: 12 }} />

        {editing ? null : (
          <Pressable onPress={() => setReceiptAlso(v => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: receiptAlso }}
            style={styles.check} testID="payment-receipt-also">
            <Icon name={receiptAlso ? 'checkbox' : 'circle'} size={22} color={receiptAlso ? c.primary : c.textMuted} />
            <T>Makbuz da kes</T>
            <T variant="small">(PDF olarak paylaşılır)</T>
          </Pressable>
        )}

        {error ? <T color={c.danger} testID="payment-error">{error}</T> : null}
        <Button title={editing ? 'Değişiklikleri kaydet' : `${k === 'customer' ? 'Tahsilatı' : 'Ödemeyi'} kaydet${recorded > 0 ? ` · ${fmt(recorded)} ${cur}` : ''}`} onPress={save} loading={saving} testID="payment-save" />
        {editing && canDelete ? <Button title="Kaydı sil" icon="trash" variant="ghost" onPress={() => { void remove(); }} loading={deleting} testID="payment-delete" /> : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  dropdown: { borderWidth: 1.5, borderRadius: 12, overflow: 'hidden' },
  dropdownHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
