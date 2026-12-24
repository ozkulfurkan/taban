'use client';

// Gider ekle / düzenle; kategorisiz kasa çıkışına kategori ver. Kaydı ve kasa etkisini sunucu yazar (lib/expense-data.ts).
import { useEffect, useState } from 'react';
import Modal from '@/app/components/modal';
import { Loader2 } from '@/app/components/icons';
import { EXPENSE_CATEGORIES, MAX_CATEGORY } from '@/lib/expenses';
import { toDateInputValue } from '@/lib/time';

export type EditableExpense = { id: string; amount: number; category: string | null; date: string; notes: string | null; accountId: string };
type Account = { id: string; name: string; currency: string; balance: number };
const OWN = '__own__';

export default function ExpenseModal({ expense, categories: given, onClose, onSaved }: { expense: EditableExpense | null; categories?: string[]; onClose: () => void; onSaved: () => void }) {
  const [categories, setCategories] = useState<string[]>(given ?? [...EXPENSE_CATEGORIES]);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [form, setForm] = useState({
    category: expense?.category ?? '', own: '', amount: expense ? String(expense.amount).replace('.', ',') : '',
    date: toDateInputValue(expense?.date), accountId: expense?.accountId ?? '', notes: expense?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }));
  useEffect(() => {
    fetch('/api/accounts').then(r => r.json()).then(d => {
      const list: Account[] = Array.isArray(d) ? d : [];
      setAccounts(list);
      // Tek kasa varsa seçili gelir
      if (list.length === 1) setForm(f => (f.accountId ? f : { ...f, accountId: list[0].id }));
    }).catch(() => setError('Hesaplar yüklenemedi'));
    if (!given) fetch('/api/expenses').then(r => r.json()).then(d => Array.isArray(d?.categories) && setCategories(d.categories)).catch(() => {});
  }, [given]);

  const currency = accounts?.find(a => a.id === form.accountId)?.currency;
  const options = form.category && form.category !== OWN && !categories.includes(form.category) ? [...categories, form.category] : categories;
  const save = async () => {
    setBusy(true); setError('');
    const body = { category: form.category === OWN ? form.own : form.category, amount: form.amount, date: form.date, accountId: form.accountId, notes: form.notes };
    try {
      const r = await fetch(expense ? `/api/expenses/${expense.id}` : '/api/expenses', { method: expense ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { onSaved(); onClose(); return; }
      setError(j.error || 'Kaydedilemedi');
    } catch { setError('Kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.'); }
    setBusy(false);
  };

  const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-600';
  const label = 'block text-sm font-medium text-ink-700 mb-1';
  return (
    <Modal isOpen onClose={onClose} title={!expense ? 'Gider ekle' : expense.category ? 'Gideri düzenle' : 'Kategori ver'}>
      <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-4">
        <div>
          <label htmlFor="ex-category" className={label}>Kategori</label>
          <select id="ex-category" value={form.category} onChange={e => set('category', e.target.value)} className={input} required data-testid="expense-category">
            <option value="">Seçin</option>
            {options.map(c => <option key={c}>{c}</option>)}
            <option value={OWN}>Başka bir kategori yaz…</option>
          </select>
          {form.category === OWN && <input value={form.own} onChange={e => set('own', e.target.value)} maxLength={MAX_CATEGORY} autoFocus required placeholder="Kategori adı" aria-label="Kategori adı" className={`${input} mt-2`} data-testid="expense-own" />}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ex-amount" className={label}>Tutar{currency ? ` (${currency})` : ''}</label>
            <input id="ex-amount" value={form.amount} onChange={e => set('amount', e.target.value)} inputMode="decimal" placeholder="0,00" required className={`${input} text-right`} data-testid="expense-amount" />
          </div>
          <div>
            <label htmlFor="ex-date" className={label}>Tarih</label>
            <input id="ex-date" type="date" value={form.date} onChange={e => set('date', e.target.value)} required className={input} data-testid="expense-date" />
          </div>
        </div>
        <div>
          <label htmlFor="ex-account" className={label}>Paranın çıktığı hesap</label>
          <select id="ex-account" value={form.accountId} onChange={e => set('accountId', e.target.value)} required className={input} data-testid="expense-account">
            <option value="">Seçin</option>
            {(accounts ?? []).map(a => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
          </select>
          {accounts?.length === 0 && <p className="text-xs text-amber-800 mt-1">Önce Hesaplarım sayfasından bir kasa ya da banka ekleyin.</p>}
        </div>
        <div>
          <label htmlFor="ex-notes" className={label}>Açıklama <span className="font-normal text-ink-400">(isteğe bağlı)</span></label>
          <input id="ex-notes" value={form.notes} onChange={e => set('notes', e.target.value)} maxLength={1000} className={input} data-testid="expense-notes" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700" data-testid="expense-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          <button type="submit" disabled={busy || !accounts} data-testid="expense-save" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-brand-700 hover:bg-brand-800 text-white disabled:opacity-50">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Kaydet
          </button>
        </div>
      </form>
    </Modal>
  );
}
