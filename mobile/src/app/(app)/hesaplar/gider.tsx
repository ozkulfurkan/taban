import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Chips } from '@/components/chips';
import { DateField } from '@/components/date-field';
import { Button, Empty, ErrorState, Field, Loading, Screen, T } from '@/components/ui';
import type { Account } from '@/core/accounts';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { isoDay, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { MAX_CATEGORY, type Expense, type ExpenseList } from '@shared/expenses';
import { round2 } from '@shared/money';

const OWN = '__own__';

// Gider ekle; ?id=&day= ile düzenle ya da kategorisiz kasa çıkışına kategori ver
export default function Gider() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: string }>();
  const canWrite = useCanWrite();
  const accounts = useApi<Account[]>('/api/accounts');
  const list = useApi<ExpenseList>('/api/expenses', id && day ? { from: day, to: day } : undefined);
  const found = id ? [...(list.data?.items ?? []), ...(list.data?.uncategorized ?? [])].find(e => e.id === id) ?? null : null;
  const title = <Stack.Screen options={{ title: !id ? 'Gider ekle' : found && !found.category ? 'Kategori ver' : 'Gideri düzenle' }} />;
  if (accounts.isLoading || list.isLoading) return <>{title}<Loading /></>;
  const failed = accounts.error || list.error;
  if (failed || !accounts.data || !list.data) return <>{title}<ErrorState message={(failed as Error)?.message || 'Yüklenemedi'} onRetry={() => { void accounts.refetch(); void list.refetch(); }} /></>;
  if (!canWrite) return <>{title}<Empty message="Görüntüleyici rolüyle gider eklenemez." /></>;
  if (id && !found) return <>{title}<Empty message="Gider bulunamadı. Silinmiş olabilir." /></>;
  if (!accounts.data.length) return <>{title}<Empty message="Kasa / banka hesabı yok. Web uygulamasından ekleyebilirsiniz." /></>;
  return <>{title}<Form key={id ?? 'yeni'} expense={found} accounts={accounts.data} categories={list.data.categories} /></>;
}

function Form({ expense, accounts, categories }: { expense: Expense | null; accounts: Account[]; categories: string[] }) {
  const c = useTheme();
  const qc = useQueryClient();
  const [category, setCategory] = useState(expense?.category ?? '');
  const [own, setOwn] = useState('');
  const [amount, setAmount] = useState(expense ? formatAmountInput(String(expense.amount).replace('.', ',')) : '');
  const [accountId, setAccountId] = useState(expense?.account.id ?? (accounts.length === 1 ? accounts[0].id : ''));
  const [date, setDate] = useState(expense ? isoDay(new Date(expense.date)) : isoDay());
  const [notes, setNotes] = useState(expense?.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const account = accounts.find(a => a.id === accountId);
  const amt = parseAmountInput(amount);

  const save = async () => {
    setError('');
    const name = category === OWN ? own.trim() : category;
    if (!name) return setError('Kategori seçin.');
    if (!(amt > 0)) return setError('Tutar girin.');
    if (!account) return setError('Paranın çıktığı hesabı seçin.');
    setSaving(true);
    try {
      await api(expense ? `/api/expenses/${expense.id}` : '/api/expenses', { method: expense ? 'PUT' : 'POST', body: { category: name, amount: round2(amt), accountId, date, notes: notes.trim() || null } });
      await qc.invalidateQueries();
      if (expense || !router.canGoBack()) router.dismissTo('/hesaplar/giderler');
      else router.replace('/hesaplar/giderler');
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Chips label="Kategori" value={category} onChange={setCategory} testID="expense-category" options={[...categories.map(k => ({ value: k, label: k })), { value: OWN, label: 'Başka…' }]} />
      {category === OWN ? <Field label="Kategori adı" value={own} onChangeText={setOwn} maxLength={MAX_CATEGORY} autoFocus testID="expense-own" /> : null}
      <Field label={`Tutar${account ? ` (${account.currency})` : ''}`} value={amount} onChangeText={v => setAmount(formatAmountInput(v))} keyboardType="decimal-pad" placeholder="0,00" testID="expense-amount" />
      <Chips label="Paranın çıktığı hesap" value={accountId} onChange={setAccountId} testID="expense-account" options={accounts.map(a => ({ value: a.id, label: `${a.name} (${a.currency})` }))} />
      <DateField label="Tarih" value={date} onChange={setDate} testID="expense-date" />
      <Field label="Açıklama" value={notes} onChangeText={setNotes} placeholder="İsteğe bağlı" testID="expense-notes" />
      {error ? <T color={c.danger} testID="expense-error">{error}</T> : null}
      <Button title={`Kaydet${amt > 0 && account ? ` · ${money(amt, account.currency)}` : ''}`} onPress={() => { void save(); }} loading={saving} testID="expense-save" />
    </Screen>
  );
}
