'use client';

// Satış detayında "Tahsilat gir", alış detayında "Ödeme yap" formu. Kayıt belgeye değil carinin hesabına işlenir.
import { useState } from 'react';
import { Loader2, CreditCard } from '@/app/components/icons';
import DecimalInput from '@/app/components/decimal-input';
import { toDateInputValue } from '@/lib/time';
import { parseAmount } from '@/lib/money';
import { postPayment } from '@/lib/post-payment';

const METHODS = ['Nakit', 'Havale/EFT', 'Çek', 'Kredi Kartı', 'POS'];
const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickPayment({ party, currency, balance, onClose, onSaved }: {
  party: { customerId: string } | { supplierId: string };
  currency: string;
  /** Carinin güncel bakiyesi; tutar kutusunda ipucu olarak görünür */
  balance: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({ amount: '', method: 'Nakit', date: toDateInputValue(), notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm(p => ({ ...p, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(parseAmount(form.amount) > 0)) { setError('Tutarı yazın'); return; }
    setSaving(true); setError('');
    try {
      const r = await postPayment({ ...party, currency, ...form });
      if (!r.ok) { if (r.error) setError(r.error); return; }
      onSaved();
    } finally { setSaving(false); }
  };

  const field = 'px-3 py-2 border border-ink-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-400 bg-white';
  const label = 'block text-xs font-medium text-ink-600 mb-1';
  return (
    <form onSubmit={submit} className="bg-white border border-ink-200/80 shadow-card rounded-xl p-4 flex flex-wrap gap-3 items-end" data-testid="quick-payment">
      <div>
        <label className={label} htmlFor="qp-amount">Tutar ({currency})</label>
        <DecimalInput id="qp-amount" autoFocus step="0.01" value={form.amount} onChange={set('amount')}
          placeholder={balance != null && balance > 0 ? `Bakiye: ${fmt(balance)}` : '0,00'} className={`w-40 ${field}`} />
      </div>
      <div>
        <label className={label} htmlFor="qp-method">Yöntem</label>
        <select id="qp-method" value={form.method} onChange={set('method')} className={field}>{METHODS.map(m => <option key={m}>{m}</option>)}</select>
      </div>
      <div>
        <label className={label} htmlFor="qp-date">Tarih</label>
        <input id="qp-date" type="date" value={form.date} onChange={set('date')} className={field} />
      </div>
      <div className="flex-1 min-w-[140px]">
        <label className={label} htmlFor="qp-notes">Not (isteğe bağlı)</label>
        <input id="qp-notes" value={form.notes} onChange={set('notes')} className={`w-full ${field}`} />
      </div>
      <button type="submit" disabled={saving} className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-60">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />} Kaydet
      </button>
      <button type="button" onClick={onClose} className="px-3 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
      {error && <p role="alert" className="basis-full text-sm text-red-600">{error}</p>}
    </form>
  );
}
