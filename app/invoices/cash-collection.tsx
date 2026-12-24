'use client';

// Satış ekranında "Ödemesi alındı": satışla birlikte tahsilat da kaydedilir (müşteri borçlu görünmez).
import { useEffect, useState } from 'react';
import DecimalInput from '@/app/components/decimal-input';
import { COLLECT_METHODS } from '@/lib/sale-collection-methods';

type Account = { id: string; name: string; type: string; currency: string };

export function useCashCollection() {
  const [on, setOn] = useState(false);
  const [method, setMethod] = useState<string>('Nakit');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  useEffect(() => {
    if (!on || accounts.length) return;
    fetch('/api/accounts').then(r => r.json()).then(d => { if (Array.isArray(d)) setAccounts(d); }).catch(() => {});
  }, [on, accounts.length]);
  const options = accounts.filter(a => !currency || a.currency === currency);
  // Seçilmediyse yönteme uygun ilk hesap: nakitte kasa, diğerlerinde banka
  const isCash = (a: Account) => /kasa|nakit|cash/i.test(a.type);
  const picked = options.find(a => a.id === accountId) ?? options.find(a => isCash(a) === (method === 'Nakit'));
  return {
    on, setOn, method, setMethod: (m: string) => { setMethod(m); setAccountId(''); }, accountId: picked?.id ?? '', setAccountId, amount, setAmount, currency, setCurrency, options,
    /** Sonraki satışta tutar yeniden "tamamı" olur; yöntem ve hesap kalır */
    reset: () => setAmount(''),
    payload: () => (on ? { method, accountId: picked?.id ?? null, ...(amount.trim() ? { amount } : {}) } : undefined),
  };
}

const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white';
const label = 'block text-xs font-medium text-ink-600 mb-1';

export function CashCollectionFields({ form: f }: { form: ReturnType<typeof useCashCollection> }) {
  return (
    <div className="rounded-xl border border-ink-200 p-3 space-y-3" data-testid="cash-collection">
      <label className="flex items-center gap-2 text-sm font-medium text-ink-800 cursor-pointer">
        <input type="checkbox" checked={f.on} onChange={e => f.setOn(e.target.checked)} className="w-4 h-4 accent-brand-700" data-testid="collect-on" />
        Ödemesi alındı
      </label>
      {f.on && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="collect-method">Yöntem</label>
            <select id="collect-method" value={f.method} onChange={e => f.setMethod(e.target.value)} className={input}>
              {COLLECT_METHODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="collect-amount">Tutar</label>
            <DecimalInput id="collect-amount" value={f.amount} onChange={e => f.setAmount(e.target.value)} placeholder="Tamamı" className={input} />
          </div>
          <div className="col-span-2">
            <label className={label} htmlFor="collect-account">Kasa / banka</label>
            <select id="collect-account" value={f.accountId} onChange={e => f.setAccountId(e.target.value)} className={input}>
              {!f.accountId && <option value="">Hesap seçilmedi</option>}
              {f.options.map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
            </select>
            {!f.options.length && <p className="text-xs text-ink-500 mt-1">{f.currency || 'Bu para biriminde'} hesap yok; tahsilat yalnız müşterinin hesabına yazılır.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
