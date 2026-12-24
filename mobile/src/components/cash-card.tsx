import { Switch, View } from 'react-native';
import { COLLECT_METHODS } from '@shared/sale-collection-methods';

import type { Account } from '@/core/accounts';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { Chips } from './chips';
import { Card, Field, T } from './ui';

export type CashDraft = { on: boolean; method: string; accountId: string; amount: string };
export const EMPTY_CASH: CashDraft = { on: false, method: COLLECT_METHODS[0], accountId: '', amount: '' };

/** Satışla birlikte gönderilen tahsilat; tutar boşsa satışın tamamı */
export const cashBody = (d: CashDraft) => ({ method: d.method, accountId: d.accountId || null, amount: d.amount ? parseAmountInput(d.amount) : null });
export function cashProblem(d: CashDraft, total: number): string | null {
  if (!d.on || !d.amount) return null;
  const n = parseAmountInput(d.amount);
  return !(n > 0) ? 'Tahsilat tutarını yazın.' : n > total + 0.004 ? 'Tahsilat, satış toplamından büyük olamaz.' : null;
}

/** "Parası alındı": peşin tahsilat satışla birlikte kaydedilir */
export function CashCard({ value: d, onChange, currency, total }: { value: CashDraft; onChange: (d: CashDraft) => void; currency: string; total: number }) {
  const c = useTheme();
  const accounts = useApi<Account[]>(d.on ? '/api/accounts' : null);
  const fit = (accounts.data ?? []).filter(a => a.currency === currency);
  return (
    <Card testID="cash-card" style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>Parası alındı</T>
          <T variant="small">Tahsilat satışla birlikte kaydedilir.</T>
        </View>
        <Switch value={d.on} onValueChange={on => onChange({ ...d, on })} trackColor={{ true: c.primary }} testID="cash-on" />
      </View>
      {d.on ? (
        <>
          <Chips label="Nasıl alındı?" value={d.method} onChange={method => onChange({ ...d, method })} options={COLLECT_METHODS.map(m => ({ value: m, label: m }))} testID="cash-method" />
          {fit.length ? <Chips label="Hangi hesaba?" value={d.accountId} onChange={accountId => onChange({ ...d, accountId })} options={[{ value: '', label: 'Hesap seçme' }, ...fit.map(a => ({ value: a.id, label: a.name }))]} testID="cash-account" /> : null}
          <Field label={`Alınan tutar (${currency})`} value={d.amount} onChangeText={v => onChange({ ...d, amount: formatAmountInput(v) })} keyboardType="decimal-pad" placeholder={`Tamamı: ${money(total, currency)}`} testID="cash-amount" />
        </>
      ) : null}
    </Card>
  );
}
