'use client';

import RelatedSamples from '@/app/samples/related-samples';
import { RiskBar } from '@/app/components/customer-insights';
import { PartyReminders } from '@/app/components/reminders';
import { CustomerUnbilledDispatches } from '@/app/components/unbilled-despatches';
import { amountInput, rateInput, round2, round4 } from '@/lib/money';
const fmtMoney = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import PaymentEditModal, { type EditablePayment } from '@/app/components/payment-edit-modal';
import { useEffect, useState } from 'react';
import { postJson, showSaveError } from '@/app/components/post-json';
import { useParams, useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import { Loader2, Pencil, FileText, ShoppingCart, Download, RotateCcw, Phone, Mail, MapPin, Hash, Save, X, User, ChevronRight, Building2, CheckCircle2, Banknote, ChevronDown, PlusCircle, Trash2, CreditCard, AlertTriangle , Printer } from '@/app/components/icons';
import Link from 'next/link';
import { formatDate, toDateInputValue } from '@/lib/time';
import ReceiptModal from '@/app/components/receipt-modal';
import PartyReceipts from '@/app/components/party-receipts';
import CekEditModal, { type EditableCek } from '@/app/components/cek-edit-modal';
import { useLanguage } from '@/lib/i18n/language-context';
import FitText from '@/app/components/fit-text';
import MoreMenu from '@/app/components/more-menu';
import DecimalInput from '@/app/components/decimal-input';
import BackLink from '@/app/components/back-link';
import { CustomerNetworkCard } from '@/app/components/network';
import { totalsByCurrency } from '@/lib/cek';
import { COUNTRIES } from '@/lib/countries';
import { addJsPdfFooter } from '@/lib/pdf-footer';

function nowIstanbulISO(): string {
  const now = new Date();
  const istanbul = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return istanbul.toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM Istanbul time
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'bg-ink-100 text-ink-600',
  PENDING: 'bg-amber-100 text-amber-700',
  PARTIAL: 'bg-yellow-100 text-yellow-700',
  PAID: 'bg-emerald-100 text-emerald-700',
  CANCELLED: 'bg-red-100 text-red-600',
};
const METHODS = ['Nakit', 'Havale/EFT', 'Çek', 'Kredi Kartı'];
const CURRENCIES = ['TRY', 'USD', 'EUR'];

function TahsilatModal({ customer, onClose, onSaved }: { customer: any; onClose: () => void; onSaved: (amount: number) => void }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    accountId: '',
    paymentCurrency: customer.currency || 'TRY',
    amount: '',
    exchangeRate: '',
    recordedAmount: '',
    notes: '',
    date: toDateInputValue(),
  });
  const [accounts, setAccounts] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const set = (f: string, v: string) => setForm(p => ({ ...p, [f]: v }));

  useEffect(() => {
    fetch('/api/accounts').then(r => r.json()).then(d => {
      const list = Array.isArray(d) ? d : [];
      setAccounts(list);
      // Müşterinin para birimindeki ilk kasa/hesap otomatik seçilir (B-5); kullanıcı değiştirebilir
      const cur = customer.currency || 'TRY';
      const match = list.find((a: any) => (a.currency || 'TRY') === cur);
      if (match) setForm(p => (p.accountId ? p : { ...p, accountId: match.id }));
    });
  }, [customer.currency]);

  // When account changes → update paymentCurrency to match account currency
  useEffect(() => {
    if (!form.accountId) return;
    const acc = accounts.find(a => a.id === form.accountId);
    if (!acc) return;
    const accCurrency = acc.currency || 'TRY';
    setForm(p => ({ ...p, paymentCurrency: accCurrency, exchangeRate: '', recordedAmount: '' }));
  }, [form.accountId, accounts]);

  // When paymentCurrency changes and differs from record currency → prefill rate from settings
  // Rate = 1 customer.currency = X paymentCurrency (e.g. 1 USD = 44.5 TRY)
  useEffect(() => {
    if (form.paymentCurrency === (customer.currency || 'TRY')) {
      setForm(p => ({ ...p, exchangeRate: '', recordedAmount: '' }));
      return;
    }
    fetch('/api/company').then(r => r.json()).then(d => {
      let rate = '';
      if (customer.currency === 'USD' && d.usdToTry) rate = String(d.usdToTry);
      else if (customer.currency === 'EUR' && d.eurToTry) rate = String(d.eurToTry);
      if (rate) {
        const a = parseFloat(form.amount) || 0;
        const r = parseFloat(rate) || 0;
        setForm(p => ({ ...p, exchangeRate: rateInput(parseFloat(rate)), recordedAmount: (a > 0 && r > 0) ? amountInput(a / r) : '' }));
      }
    }).catch(() => {});
  }, [form.paymentCurrency]);

  const isSameCurrency = form.paymentCurrency === (customer.currency || 'TRY');
  const amt = parseFloat(form.amount) || 0;
  const finalRecorded = isSameCurrency ? amt : (parseFloat(form.recordedAmount) || 0);

  // Tutar (account currency, e.g. TRY) changes → recompute Kaydedilecek (customer currency, e.g. USD)
  // recordedAmount = amount / rate
  const handleAmountChange = (v: string) => {
    const a = parseFloat(v) || 0;
    const r = parseFloat(form.exchangeRate) || 0;
    setForm(p => ({ ...p, amount: v, recordedAmount: (!isSameCurrency && r > 0 && a > 0) ? amountInput(a / r) : p.recordedAmount }));
  };

  // Kur (1 customer_currency = X account_currency) changes → recompute Kaydedilecek
  const handleRateChange = (v: string) => {
    const r = parseFloat(v) || 0;
    setForm(p => ({ ...p, exchangeRate: v, recordedAmount: (amt > 0 && r > 0) ? amountInput(amt / r) : p.recordedAmount }));
  };

  // Kaydedilecek Tutar changes → recompute Kur
  const handleRecordedChange = (v: string) => {
    const rec = parseFloat(v) || 0;
    setForm(p => ({ ...p, recordedAmount: v, exchangeRate: (amt > 0 && rec > 0) ? rateInput(amt / rec) : p.exchangeRate }));
  };

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.accountId || amt <= 0 || (!isSameCurrency && finalRecorded <= 0)) return;
    setSaving(true);
    try {
      const savedAmt = round2(isSameCurrency ? amt : finalRecorded);
      let notes = form.notes || null;
      if (!isSameCurrency) {
        const rateNote = `${fmtMoney(amt)} ${form.paymentCurrency} | Kur: 1 ${customer.currency} = ${round4(parseFloat(form.exchangeRate) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 4 })} ${form.paymentCurrency}`;
        notes = notes ? `${notes} | ${rateNote}` : rateNote;
      }
      await postJson('/api/payments', {
          customerId: customer.id,
          accountId: form.accountId,
          amount: savedAmt,
          currency: customer.currency || 'TRY',
          originalAmount: isSameCurrency ? null : round2(amt),
          originalCurrency: isSameCurrency ? null : form.paymentCurrency,
          exchangeRate: isSameCurrency ? null : (parseFloat(form.exchangeRate) ? round4(parseFloat(form.exchangeRate)) : null),
          date: form.date || nowIstanbulISO(),
          notes,
        });
      onSaved(savedAmt);
    } catch (e) { showSaveError(e); }
    finally { setSaving(false); }
  };

  const canSave = !!form.accountId && amt > 0 && (isSameCurrency || finalRecorded > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 className="text-white font-semibold">{t('customerDetail', 'collect')}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handle} className="p-5 space-y-3">
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-sm text-emerald-800 font-medium truncate">
            {customer.name}
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('modal', 'account')}</label>
            <select required value={form.accountId} onChange={e => set('accountId', e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none bg-white ${!form.accountId ? 'border-amber-300 bg-amber-50' : 'border-ink-200'}`}>
              <option value="">{t('modal', 'selectAccount')}</option>
              {accounts.map(a => (
                <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('modal', 'amount')} {form.paymentCurrency ? `(${form.paymentCurrency})` : ''}</label>
            <DecimalInput required step="0.01" min="0.01" value={form.amount} onChange={e => handleAmountChange(e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none text-right" />
          </div>
          {!isSameCurrency && (
            <div className="bg-brand-50 border border-brand-200 rounded-xl p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-brand-800 mb-1">
                    {t('modal', 'rate')} (1 {customer.currency || 'TRY'}={form.paymentCurrency})
                  </label>
                  <DecimalInput step="0.0001" min="0.0001" value={form.exchangeRate}
                    onChange={e => handleRateChange(e.target.value)} placeholder="0.0000"
                    className="w-full px-2 py-2 border border-brand-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-brand-800 mb-1">
                    {t('modal', 'recordedAmount')} ({customer.currency || 'TRY'}) *
                  </label>
                  <DecimalInput step="0.01" min="0.01" value={form.recordedAmount}
                    onChange={e => handleRecordedChange(e.target.value)} placeholder="0.00"
                    className="w-full px-2 py-2 border border-brand-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right bg-white font-semibold" />
                </div>
              </div>
              <p className="text-xs text-brand-600">{t('modal', 'rateHint')}</p>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Tarih</label>
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('modal', 'notes')}</label>
            <input value={form.notes} onChange={e => set('notes', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
          </div>
          {!canSave && (
            <p className="text-xs text-ink-500" data-testid="tahsilat-why">
              {!form.accountId ? 'Kasa / hesap seçin.' : !(amt > 0) ? 'Tutar 0\'dan büyük olmalı.' : 'Cariye kaydedilecek tutarı girin.'}
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">{t('common', 'cancel')}</button>
            <button type="submit" disabled={saving || !canSave}
              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />} {t('common', 'save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function IadeModal({ customer, onClose, onSaved }: { customer: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({ amount: '', method: 'Nakit', notes: 'İade' });
  const [saving, setSaving] = useState(false);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || parseFloat(form.amount) <= 0) return;
    setSaving(true);
    try {
      await postJson('/api/payments', {
          customerId: customer.id,
          amount: form.amount,
          currency: customer.currency || 'TRY',
          date: nowIstanbulISO(),
          method: form.method,
          notes: form.notes,
        });
      onSaved();
      onClose();
    } catch (e) { showSaveError(e); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 className="text-white font-semibold">{t('modal', 'returnTitle')}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handle} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('modal', 'amount')} ({customer.currency || 'TRY'})</label>
            <DecimalInput required step="0.01" min="0.01" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('customerDetail', 'method')}</label>
            <select value={form.method} onChange={e => setForm(p => ({ ...p, method: e.target.value }))}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none bg-white">
              {METHODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('modal', 'notes')}</label>
            <input value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none" />
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50 transition-colors">{t('common', 'cancel')}</button>
            <button type="submit" disabled={saving} className="flex-1 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {t('common', 'save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BorcAlacakFisModal({ customer, onClose, onSaved }: { customer: any; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    tip: 'Alacak Fişi',
    dueDate: toDateInputValue(),
    amount: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (f: string, v: string) => setForm(p => ({ ...p, [f]: v }));

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || parseFloat(form.amount) <= 0) return;
    setSaving(true);
    try {
      const notesArr = [form.dueDate ? `Vade:${form.dueDate}` : '', form.notes].filter(Boolean);
      await postJson('/api/payments', {
          customerId: customer.id,
          amount: parseFloat(form.amount),
          currency: customer.currency || 'TRY',
          date: nowIstanbulISO(),
          method: form.tip,
          notes: notesArr.join(' | ') || null,
        });
      onSaved();
      onClose();
    } catch (err) { showSaveError(err); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 className="text-white font-semibold">Borç-Alacak Fişleri</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handle} className="p-5 space-y-3">
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 text-xs text-yellow-800">
            Herhangi bir tahsilat, ödeme, satış ya da iade işlemi olmadan müşterinizin bakiyesini değiştirmek için borç ya da alacak fişi kaydı oluşturabilirsiniz. Müşterinizin güncel borç bakiyesi burada gireceğiniz tutar kadar değişecek ve ekstresine yansıyacaktır.
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">İşlem Tipi</label>
            <select value={form.tip} onChange={e => set('tip', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
              <option>Alacak Fişi</option>
              <option>Borç Fişi</option>
            </select>
            <p className="text-xs mt-1 text-ink-400">
              {form.tip === 'Borç Fişi' ? 'müşteri borçlanacak' : 'müşteri alacaklanacak'}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Vade Tarihi</label>
            <input type="date" value={form.dueDate} onChange={e => set('dueDate', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Tutar ({customer.currency || 'TRY'})</label>
            <DecimalInput required step="0.01" min="0.01" value={form.amount} onChange={e => set('amount', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Açıklama</label>
            <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={3}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
          </div>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-semibold transition-colors">
              ✕ Vazgeç
            </button>
            <button type="submit" disabled={saving || !form.amount || parseFloat(form.amount) <= 0}
              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null} ✓ Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BakiyeDuzeltModal({ customer, currentBalance, onClose, onSaved }: {
  customer: any; currentBalance: number; onClose: () => void; onSaved: () => void;
}) {
  const [targetBalance, setTargetBalance] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const target = parseFloat(targetBalance);
  const delta = isNaN(target) ? null : target - currentBalance;

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (delta === null || delta === 0) return;
    setSaving(true);
    try {
      const direction = delta > 0 ? '+' : '-';
      await postJson('/api/payments', {
          customerId: customer.id,
          amount: Math.abs(delta),
          currency: customer.currency || 'TRY',
          date: nowIstanbulISO(),
          method: 'Bakiye Düzeltme',
          notes: direction + (notes ? ' | ' + notes : ''),
      });
      onSaved();
      onClose();
    } catch (err) { showSaveError(err); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 className="text-white font-semibold">Bakiye Değiştirme</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handle} className="p-5 space-y-4">
          <div className="bg-ink-50 border border-ink-200 rounded-lg px-3 py-2 text-sm text-ink-600">
            Mevcut Bakiye: <span className="font-semibold text-ink-800">
              {currentBalance.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {customer.currency || 'TRY'}
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">
              Yeni Bakiye ({customer.currency || 'TL'})
            </label>
            <DecimalInput required step="0.01" value={targetBalance} onChange={e => setTargetBalance(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right" />
            {delta !== null && delta !== 0 && (
              <p className={`text-xs mt-1 ${delta > 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                {delta > 0 ? `+${delta.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} borç eklenir` : `${Math.abs(delta).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} borç silinir`}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Açıklama</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving || delta === null || delta === 0}
              className="px-6 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-50 transition-colors">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : '💾'} Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const ISLEM_OPTIONS = [
  'Müşteriden Alınan Çek Kaydı',
  'Müşteriye Verilen Çek Kaydı',
  'Diğer',
];

const BANKS = [
  'Akbank', 'Garanti BBVA', 'İş Bankası', 'Yapı Kredi', 'Ziraat Bankası',
  'Halkbank', 'VakıfBank', 'DenizBank', 'QNB Finansbank', 'Türkiye Finansbank',
  'Fibabanka', 'TEB', 'HSBC', 'ING', 'Şekerbank', 'Odeabank',
  'Kuveyt Türk', 'Albaraka Türk', 'Ziraat Katılım', 'Vakıf Katılım', 'Diğer',
];

const fmtDate = formatDate;
const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function calcAvgVade(checks: any[]) {
  const total = checks.reduce((s, c) => s + Number(c.tutar), 0);
  if (!total) return null;
  const today = Date.now();
  const weightedDays = checks.reduce((s, c) => {
    const daysToVade = (new Date(c.vadesi).getTime() - today) / 86400000;
    return s + Number(c.tutar) * daysToVade;
  }, 0);
  const avgDays = Math.round(weightedDays / total);
  const avgDate = new Date(today + avgDays * 86400000);
  return { date: avgDate, days: avgDays };
}

function CekTanimModal({ borclu: defaultBorclu, customerCurrency, onClose, onAdd }: { borclu: string; customerCurrency: string; onClose: () => void; onAdd: (cek: any) => void }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    borclu: defaultBorclu,
    cekSahibi: '',
    faturali: false,
    islemTarihi: nowIstanbulISO(),
    vadesi: '',
    tutar: '',
    currency: 'TRY',
    customerAmount: '',
    seriNo: '',
    bankasi: '',
  });

  const set = (k: string, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));
  const isCrossCurrency = form.currency !== customerCurrency;
  const ready = !!form.vadesi && !!form.tutar && !!form.cekSahibi.trim() && (!isCrossCurrency || !!form.customerAmount);

  const handleAdd = () => {
    if (!ready) return;
    if (isCrossCurrency && !form.customerAmount) return;
    onAdd({
      ...form,
      customerAmount: isCrossCurrency ? parseFloat(form.customerAmount) : null,
      customerCurrency: isCrossCurrency ? customerCurrency : null,
      id: Math.random().toString(36).slice(2),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-6 py-4 flex items-center justify-between">
          <h3 className="text-white font-bold text-base">Çek Tanımı</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-ink-500 mb-1 block">İşlem Tarihi & Saati</label>
              <input type="datetime-local" value={form.islemTarihi} onChange={e => set('islemTarihi', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
            </div>
            <div>
              <label className="text-xs font-medium text-ink-500 mb-1 block">Vadesi *</label>
              <input type="date" value={form.vadesi} onChange={e => set('vadesi', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-500 mb-1 block">Borçlu (çeki veren cari)</label>
            <input value={form.borclu} onChange={e => set('borclu', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
          </div>
          <div>
            <label htmlFor="cek-sahibi" className="text-xs font-medium text-ink-500 mb-1 block">Çek Sahibi *</label>
            <input id="cek-sahibi" value={form.cekSahibi} onChange={e => set('cekSahibi', e.target.value)} required
              placeholder="Çeki yazan kişi / firma" data-testid="cek-sahibi"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-500 mb-1 block">Tutar *</label>
            <div className="flex gap-2">
              <DecimalInput placeholder="0.00" value={form.tutar} onChange={e => set('tutar', e.target.value)}
                className="flex-1 px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
              <select value={form.currency} onChange={e => set('currency', e.target.value)}
                className="px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600">
                <option>TRY</option><option>USD</option><option>EUR</option>
              </select>
            </div>
          </div>
          {isCrossCurrency && (
            <div className="bg-brand-50 border border-brand-200 rounded-xl p-3 space-y-1">
              <label className="text-xs font-medium text-brand-800 block">
                Müşteri Para Birimi Karşılığı ({customerCurrency}) *
              </label>
              <DecimalInput
                required
               
                step="0.01"
                min="0.01"
                value={form.customerAmount}
                onChange={e => set('customerAmount', e.target.value)}
                placeholder={`Bu çekin ${customerCurrency} karşılığı`}
                className="w-full px-3 py-2 border border-brand-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 text-right font-semibold bg-white"
              />
              <p className="text-xs text-brand-600">Çek {form.currency} üzerinden, müşteri hesabı {customerCurrency} — bakiyeye bu tutar yansıyacak</p>
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-ink-500 mb-1 block">Seri No</label>
            <input value={form.seriNo} onChange={e => set('seriNo', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-500 mb-1 block">Bankası</label>
            <select value={form.bankasi} onChange={e => set('bankasi', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600">
              <option value="">Seçin</option>
              {BANKS.map(b => <option key={b}>{b}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-700 cursor-pointer">
            <input type="checkbox" checked={form.faturali} onChange={e => set('faturali', e.target.checked)}
              className="w-4 h-4 accent-brand-700" data-testid="cek-faturali" />
            Faturalı <span className="text-xs text-ink-400">(makbuz kesilecek çekler listesine düşer)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-ink-600 border border-ink-200 rounded-lg hover:bg-ink-50">{t('common', 'cancel')}</button>
            <button onClick={handleAdd} disabled={!ready} data-testid="cek-tanim-ok"
              className="px-4 py-2 text-sm bg-brand-700 hover:bg-brand-800 text-white rounded-lg disabled:opacity-50">Tamam</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CekKayitModal({ customer, onClose, onSaved }: { customer: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useLanguage();
  const [islem, setIslem] = useState(ISLEM_OPTIONS[0]);
  const [aciklama, setAciklama] = useState('');
  const [checks, setChecks] = useState<any[]>([]);
  const [showTanim, setShowTanim] = useState(false);
  const [saving, setSaving] = useState(false);

  const avgVade = calcAvgVade(checks);

  const handleSave = async () => {
    if (!checks.length) return;
    setSaving(true);
    try {
      // lineNo: aynı içerikli iki çek (aynı borçlu/vade/tutar) mükerrer sayılmasın (lib/request-dedup.ts)
      await Promise.all(checks.map((c, lineNo) =>
        postJson('/api/cek', {
            lineNo,
            customerId: customer.id,
            borclu: c.borclu,
            cekSahibi: c.cekSahibi.trim(),
            faturali: !!c.faturali,
            islem,
            aciklama: aciklama || null,
            islemTarihi: c.islemTarihi,
            vadesi: c.vadesi,
            tutar: parseFloat(c.tutar),
            currency: c.currency,
            customerAmount: c.customerAmount ?? null,
            customerCurrency: c.customerCurrency ?? null,
            seriNo: c.seriNo || null,
            bankasi: c.bankasi || null,
          })
      ));
      onSaved();
    } catch (e) { showSaveError(e); } finally { setSaving(false); }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col border border-ink-200/80">
          <div className="bg-brand-700 rounded-t-2xl px-6 py-4 flex items-center justify-between flex-shrink-0">
            <h2 className="text-white font-bold text-base flex items-center gap-2">
              <CreditCard className="w-5 h-5" /> Çek Kaydı — {customer.name}
            </h2>
            <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
          </div>

          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            {/* İşlem + Açıklama */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-ink-500 mb-1 block">İşlem</label>
                <select value={islem} onChange={e => setIslem(e.target.value)}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600">
                  {ISLEM_OPTIONS.map(o => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-ink-500 mb-1 block">Açıklama</label>
                <input value={aciklama} onChange={e => setAciklama(e.target.value)} placeholder="İsteğe bağlı"
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
              </div>
            </div>

            {/* Yeni Çek Ekle */}
            <button onClick={() => setShowTanim(true)}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium">
              <PlusCircle className="w-4 h-4" /> {t('customerDetail', 'addCheck')}
            </button>

            {/* Check list */}
            {checks.length > 0 && (
              <div className="border border-ink-200 rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-ink-50 text-xs font-semibold text-ink-500">
                    <tr>
                      <th className="px-3 py-2 text-left">{t('customerDetail', 'amount')}</th>
                      <th className="px-3 py-2 text-left">Sahibi</th>
                      <th className="px-3 py-2 text-left">Vade</th>
                      <th className="px-3 py-2 text-left">Banka</th>
                      <th className="px-3 py-2 text-left">No</th>
                      <th className="px-3 py-2 text-center">Sil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map(c => (
                      <tr key={c.id} className="border-t border-ink-100">
                        <td className="px-3 py-2 font-medium">{fmt(parseFloat(c.tutar))} {c.currency}</td>
                        <td className="px-3 py-2 text-ink-700 max-w-[140px] truncate" title={c.cekSahibi}>{c.cekSahibi}{c.faturali && <span className="ml-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Faturalı</span>}</td>
                        <td className="px-3 py-2 text-ink-500">{fmtDate(c.vadesi)}</td>
                        <td className="px-3 py-2 text-ink-500">{c.bankasi || '—'}</td>
                        <td className="px-3 py-2 text-ink-500">{c.seriNo || '—'}</td>
                        <td className="px-3 py-2 text-center">
                          <button onClick={() => setChecks(prev => prev.filter(x => x.id !== c.id))}
                            className="text-red-400 hover:text-red-600">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* Totals */}
                <div className="bg-ink-50 px-4 py-3 border-t border-ink-200 flex flex-wrap gap-6 text-sm">
                  <div><span className="text-ink-500 font-medium">Toplam Tutar: </span><span className="font-bold">{totalsByCurrency(checks.map(c => ({ tutar: parseFloat(c.tutar) || 0, currency: c.currency }))).map(x => `${fmt(x.total)} ${x.currency}`).join(' + ')}</span></div>
                  {avgVade && (
                    <div>
                      <span className="text-ink-500 font-medium">Ortalama Vade: </span>
                      <span className="font-bold">{fmtDate(avgVade.date)} ({avgVade.days} gün)</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {checks.length === 0 && (
              <div className="bg-amber-50 rounded-lg px-4 py-3 text-sm text-amber-700">
                Çek eklemek için yukarıdaki düğmeye tıklayın
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 px-6 py-4 border-t border-ink-100 flex-shrink-0">
            <button onClick={onClose} className="px-4 py-2 text-sm text-ink-600 border border-ink-200 rounded-lg hover:bg-ink-50">{t('common', 'cancel')}</button>
            <button data-submit onClick={handleSave} disabled={saving || checks.length === 0}
              className="px-5 py-2 text-sm bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium disabled:opacity-50 flex items-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} {t('common', 'save')}
            </button>
          </div>
        </div>
      </div>

      {showTanim && (
        <CekTanimModal
          borclu={customer.name}
          customerCurrency={customer.currency || 'TRY'}
          onClose={() => setShowTanim(false)}
          onAdd={cek => { setChecks(prev => [...prev, cek]); }}
        />
      )}
    </>
  );
}

export default function CustomerDetailPage() {
  const { t } = useLanguage();
  const params = useParams();
  const router = useRouter();
  const [customer, setCustomer] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteWarning, setDeleteWarning] = useState('');
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [editPayment, setEditPayment] = useState<EditablePayment | null>(null);
  const [editCek, setEditCek] = useState<EditableCek | null>(null);
  const [showIade, setShowIade] = useState(false);
  const [showTahsilat, setShowTahsilat] = useState(false);
  const [showCek, setShowCek] = useState(false);
  const [showBorcFis, setShowBorcFis] = useState(false);
  const [showBakiyeDuzelt, setShowBakiyeDuzelt] = useState(false);
  const [tahsilatDropdown, setTahsilatDropdown] = useState(false);
  const [successAmount, setSuccessAmount] = useState<number | null>(null);
  const [cekPortfoyToast, setCekPortfoyToast] = useState(false);
  const [invoicesShown, setInvoicesShown] = useState(10);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [paymentsShown, setPaymentsShown] = useState(10);
  const [cekler, setCekler] = useState<any[]>([]);

  const STATUS_LABEL: Record<string, string> = {
    DRAFT: t('invoices', 'statusDraft'),
    PENDING: t('invoices', 'statusPending'),
    PARTIAL: t('invoices', 'statusPartial'),
    PAID: t('invoices', 'statusPaid'),
    CANCELLED: t('invoices', 'statusCancelled'),
  };

  const [showReceipt, setShowReceipt] = useState(false);
  const load = () => {
    if (!params?.id) return;
    setLoading(true);
    Promise.all([
      fetch(`/api/customers/${params.id}`).then(r => r.json()),
      fetch(`/api/cek?customerId=${params.id}&all=true`).then(r => r.json()),
    ])
      .then(([d, cekData]) => {
        setCustomer(d);
        setForm(d);
        setCekler(cekData.cekler || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [params?.id]);

  const handleSave = async () => {
    setSaving(true);
    const res = await fetch(`/api/customers/${params.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      alert(e.error || 'Kaydedilemedi');
      setSaving(false);
      return;
    }
    setCustomer((prev: any) => ({ ...prev, ...form }));
    setEditing(false);
    setSaving(false);
    load(); // risk limiti ve risk çubuğu sunucudan güncellenir
  };

  const handleDeleteCustomer = async () => {
    if (Math.abs(customer.balance ?? 0) > 0.01) {
      setDeleteWarning(`Bu müşterinin ${customer.balance?.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${customer.currency} açık bakiyesi var. Silmeden önce bakiyeyi sıfırlayın.`);
      return;
    }
    // Silme aslında arşivleme: müşteri listelerden kalkar, faturaları ve ödemeleri korunur
    const docCount = (customer.invoices?.length ?? 0) + (customer.returns?.length ?? 0);
    setConfirmModal({ message: `"${customer.name}" arşivlenecek ve müşteri listelerinden kaldırılacak.${docCount ? ` ${docCount} faturası ve ödemeleri silinmez; raporlarda ve ekstrede görünmeye devam eder.` : ''}`, onConfirm: async () => {
      setDeleting(true);
      const res = await fetch(`/api/customers/${customer.id}`, { method: 'DELETE' });
      setDeleting(false);
      if (res.ok) {
        router.replace('/customers');
      } else {
        const data = await res.json().catch(() => ({}));
        setDeleteWarning(data.error ?? 'Müşteri silinemedi.');
      }
    }});
  };

  const handleDeletePayment = async (id: string, method?: string) => {
    const isCek = method === 'Çek';
    const msg = isCek
      ? 'Bu çek ödemesi silinecek ve çek portföye geri dönecek. Emin misiniz?'
      : 'Bu ödeme silinecek. Emin misiniz?';
    setConfirmModal({ message: msg, onConfirm: async () => {
      { const res = await fetch(`/api/payments/${id}`, { method: 'DELETE' }); if (!res.ok) alert((await res.json().catch(() => ({})))?.error || 'Silinemedi'); }
      if (isCek) {
        setCekPortfoyToast(true);
        setTimeout(() => setCekPortfoyToast(false), 3500);
      }
      load();
    }});
  };

  const handleExtrePdf = async () => {
    const { default: jsPDF } = await import('jspdf');
    if (!customer) return;

    const tr = (s: string) => (s || '').toString()
      .replace(/ğ/g,'g').replace(/Ğ/g,'G').replace(/ü/g,'u').replace(/Ü/g,'U')
      .replace(/ş/g,'s').replace(/Ş/g,'S').replace(/ı/g,'i').replace(/İ/g,'I')
      .replace(/ö/g,'o').replace(/Ö/g,'O').replace(/ç/g,'c').replace(/Ç/g,'C');

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210; const M = 15;
    let y = M;

    doc.setFillColor(37, 99, 235);
    doc.rect(0, 0, W, 22, 'F');
    doc.setTextColor(255,255,255); doc.setFontSize(14); doc.setFont('helvetica','bold');
    doc.text(tr(customer.name), M, 10);
    doc.setFontSize(9); doc.setFont('helvetica','normal');
    doc.text('HESAP EKSTRESI', M, 17);
    doc.text(new Date().toLocaleDateString('tr-TR'), W - M, 17, { align: 'right' });

    y = 32;
    doc.setTextColor(30,30,30);

    // Build combined transactions sorted by date
    const txns: any[] = [
      ...(customer.invoices || []).map((inv: any) => ({ date: inv.date, label: `Fatura: ${inv.invoiceNo}`, debit: inv.total, credit: 0, status: STATUS_LABEL[inv.status] })),
      ...(customer.payments || []).map((p: any) => ({ date: p.date, label: `Odeme: ${p.method}${p.notes ? ' - ' + p.notes : ''}`, debit: 0, credit: p.amount })),
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Table header
    doc.setFillColor(241,245,249);
    doc.rect(M, y - 4, W - 2*M, 8, 'F');
    doc.setFontSize(8); doc.setFont('helvetica','bold'); doc.setTextColor(80,80,80);
    doc.text('TARIH', M+1, y); doc.text('ISLEM', M+25, y);
    doc.text('BORC', W-M-50, y, { align: 'right' });
    doc.text('ALACAK', W-M-20, y, { align: 'right' });
    doc.text('BAKIYE', W-M, y, { align: 'right' });
    y += 6;

    doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(30,30,30);
    let balance = 0;
    txns.forEach(tx => {
      balance += tx.debit - tx.credit;
      doc.text(new Date(tx.date).toLocaleDateString('tr-TR'), M+1, y);
      const label = tr(tx.label).substring(0, 40);
      doc.text(label, M+25, y);
      if (tx.debit > 0) doc.text(tx.debit.toLocaleString('tr-TR',{minimumFractionDigits:2}), W-M-50, y, {align:'right'});
      if (tx.credit > 0) doc.text(tx.credit.toLocaleString('tr-TR',{minimumFractionDigits:2}), W-M-20, y, {align:'right'});
      doc.text(balance.toLocaleString('tr-TR',{minimumFractionDigits:2}), W-M, y, {align:'right'});
      y += 6;
      doc.setDrawColor(230,230,230); doc.line(M, y-1, W-M, y-1);
      if (y > 270) { doc.addPage(); y = 20; }
    });

    y += 4;
    doc.setFont('helvetica','bold'); doc.setFontSize(10);
    doc.setFillColor(241,245,249);
    doc.rect(W-M-80, y-4, 80, 8, 'F');
    doc.text('NET BAKIYE:', W-M-60, y);
    doc.text(balance.toLocaleString('tr-TR',{minimumFractionDigits:2}), W-M, y, {align:'right'});

    addJsPdfFooter(doc);
    doc.save(`${tr(customer.name)}_Hesap_Ekstresi.pdf`);
  };

  if (loading) return <AppShell><div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div></AppShell>;
  if (!customer || customer.error) return <AppShell><div className="text-center py-12 text-ink-400">Müşteri bulunamadı</div></AppShell>;

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Back */}
        <BackLink href="/customers" label="Müşteriler" />

        {/* Customer Info Card (BizimHesap style) */}
        <div className="card p-5 flex items-start gap-4">
          <div className="w-16 h-16 rounded-full bg-ink-300 flex items-center justify-center flex-shrink-0">
            <User className="w-8 h-8 text-ink-500" />
          </div>
          <div className="flex-1 min-w-0">
            {editing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm text-ink-700">
                    <input type="checkbox" checked={!!form.isForeign} onChange={e => setForm((p: any) => ({ ...p, isForeign: e.target.checked, country: e.target.checked ? (p.country && p.country !== 'Türkiye' ? p.country : '') : 'Türkiye' }))} data-testid="cust-foreign" />
                    Yurt dışı müşteri (ihracat)
                  </label>
                  {form.isForeign && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-ink-600" htmlFor="cust-country">Ülke</label>
                      <input id="cust-country" list="country-list" value={form.country ?? ''} onChange={e => setForm((p: any) => ({ ...p, country: e.target.value }))}
                        placeholder="ör. Almanya" className="px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none bg-white" data-testid="cust-country" />
                      <datalist id="country-list">{COUNTRIES.filter(c => c.code !== 'TR').map(c => <option key={c.code} value={c.name} />)}</datalist>
                    </div>
                  )}
                </div>
                {(form.isForeign
                  ? [['name','Firma Adı'], ['taxId','Vergi / şirket no (yabancı)'], ['phone','Telefon'], ['email','E-posta'], ['city','Şehir'], ['district','Bölge / eyalet'], ['postalCode','Posta Kodu']]
                  : [['name','Firma Adı'], ['taxId','VKN'], ['taxOffice','Vergi Dairesi'], ['phone','Telefon'], ['email','E-posta'], ['city','İl'], ['district','İlçe'], ['postalCode','Posta Kodu']]).map(([f, l]) => (
                  <div key={f}>
                    <label className="block text-xs font-medium text-ink-600 mb-1">{l}</label>
                    <input value={form[f] ?? ''} onChange={e => setForm((p: any) => ({...p, [f]: e.target.value}))}
                      className="w-full px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none bg-white" />
                  </div>
                ))}
                <div>
                  <label className="block text-xs font-medium text-ink-600 mb-1">Para Birimi</label>
                  <div className="flex items-center gap-2 px-3 py-1.5 border border-ink-200 rounded-lg bg-ink-50">
                    <span className="text-sm font-semibold text-ink-700">{customer.currency || 'TRY'}</span>
                    <span className="text-xs text-ink-400">(değiştirilemez)</span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-600 mb-1" htmlFor="cust-risk">Risk limiti ({customer.currency || 'TRY'})</label>
                  <input id="cust-risk" inputMode="decimal" value={form.riskLimit ?? ''} onChange={e => setForm((p: any) => ({ ...p, riskLimit: e.target.value }))}
                    placeholder="Boş: limit yok" data-testid="cust-risk-limit"
                    className="w-full px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none bg-white" />
                  <p className="mt-0.5 text-[11px] text-ink-400">Bakiye + tahsil edilmemiş çekler limiti aşınca uyarı verilir; satış engellenmez.</p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-600 mb-1">Adres</label>
                  <textarea value={form.address ?? ''} onChange={e => setForm((p: any) => ({...p, address: e.target.value}))}
                    rows={2} className="w-full px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none resize-none bg-white" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-600 mb-1">Notlar</label>
                  <textarea value={form.notes ?? ''} onChange={e => setForm((p: any) => ({...p, notes: e.target.value}))}
                    rows={2} className="w-full px-3 py-1.5 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-400 outline-none resize-none bg-white" />
                </div>
                <div className="sm:col-span-2 flex gap-2">
                  <button onClick={() => setEditing(false)} className="px-4 py-1.5 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">{t('common', 'cancel')}</button>
                  <button data-submit onClick={handleSave} disabled={saving} className="flex items-center gap-1.5 px-4 py-1.5 bg-brand-700 text-white rounded-lg text-sm font-medium disabled:opacity-60">
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} {t('common', 'save')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 className="page-title mb-1">{customer.name}</h1>
                <div className="space-y-1 text-sm text-ink-600">
                  {customer.currency && <div className="flex items-center gap-2"><span className="text-xs font-semibold bg-brand-100 text-brand-800 px-2 py-0.5 rounded">{customer.currency}</span></div>}
                  {customer.email && <div className="flex items-center gap-2"><Mail className="w-4 h-4 text-ink-400" />{customer.email}</div>}
                  {(customer.address || customer.city) && <div className="flex items-center gap-2"><MapPin className="w-4 h-4 text-ink-400 flex-shrink-0" />{[customer.address, [customer.postalCode, customer.district, customer.city, customer.isForeign ? customer.country : null].filter(Boolean).join(' / ')].filter(Boolean).join(' · ')}</div>}
                  {customer.isForeign && <div className="flex items-center gap-2"><span className="text-xs font-semibold bg-sky-100 text-sky-800 px-2 py-0.5 rounded" data-testid="cust-foreign-badge">Yurt dışı · {customer.country}</span></div>}
                  {(customer.taxId || customer.taxOffice) && (
                    <div className="flex items-center gap-2">
                      <Hash className="w-4 h-4 text-ink-400" />
                      {customer.taxId && <span>{customer.isForeign ? 'Tax No' : 'VKN'}: {customer.taxId}</span>}
                      {customer.taxOffice && <span className="flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-ink-400" />{customer.taxOffice}</span>}
                    </div>
                  )}
                  {customer.phone && <div className="flex items-center gap-2"><Phone className="w-4 h-4 text-ink-400" />{customer.phone}</div>}
                  {!customer.isForeign && <EInvoiceUserBadge customer={customer} onChange={patch => setCustomer((c: any) => ({ ...c, ...patch }))} />}
                  {customer.notes && <p className="text-xs text-ink-400 italic mt-1">{customer.notes}</p>}
                </div>
              </>
            )}
          </div>
          {!editing && (
            <button onClick={() => setEditing(true)} className="p-2 hover:bg-amber-100 rounded-lg transition-colors flex-shrink-0">
              <Pencil className="w-4 h-4 text-ink-500" />
            </button>
          )}
        </div>

        <CustomerNetworkCard customerId={params.id as string} />

        {customer.riskLimit ? (
          <div className="bg-white rounded-xl border border-ink-200/80 shadow-card px-4 py-3">
            <RiskBar limit={customer.riskLimit} risk={customer.risk ?? customer.balance ?? 0} currency={customer.currency || 'TRY'} pendingCheques={customer.pendingCheques} />
          </div>
        ) : null}

        <PartyReminders party={{ kind: 'customer', id: customer.id, name: customer.name, currency: customer.currency }} />
        {/* Cari yeniden yüklenince (yeni makbuz, iptal) liste de yenilenir */}
        <PartyReceipts customerId={customer.id} refreshKey={customer} onChanged={load} />

        {/* Balance Cards */}
        {(() => {
          const cekBakiye = cekler
            .filter(c => c.durum === 'PORTFOY' || c.durum === 'BANKAYA_VERILDI')
            .reduce((s, c) => s + c.tutar, 0);
          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="rounded-xl p-4 text-white bg-brand-700 shadow-card">
                <p className="text-xs font-medium opacity-80 mb-1">{t('customerDetail', 'balance')}</p>
                <FitText className="font-display text-2xl tabular-nums">{(customer.balance || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</FitText>
                <p className="text-xs opacity-70 mt-0.5">{customer.currency || 'TRY'}</p>
              </div>
              <div className="rounded-xl p-4 text-ink-900 bg-white border border-ink-200/80 shadow-card">
                <p className="text-xs font-medium opacity-80 mb-1">{t('customerDetail', 'totalInvoiced')}</p>
                <FitText className="font-display text-2xl tabular-nums">{(customer.totalInvoiced || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</FitText>
                <p className="text-xs opacity-70 mt-0.5">{(customer.invoices || []).length} fatura</p>
              </div>
              <div className="rounded-xl p-4 text-ink-900 bg-white border border-ink-200/80 shadow-card">
                <p className="text-xs font-medium opacity-80 mb-1">{t('customerDetail', 'totalPaid')}</p>
                <FitText className="font-display text-2xl tabular-nums">{(customer.totalPaid || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</FitText>
                <p className="text-xs opacity-70 mt-0.5">{(customer.payments || []).length} ödeme</p>
              </div>
              <div className="rounded-xl p-4 text-ink-900 bg-white border border-ink-200/80 shadow-card">
                <p className="text-xs font-medium opacity-80 mb-1">Çek Bakiyesi</p>
                <FitText className="font-display text-2xl tabular-nums">{cekBakiye.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</FitText>
                <p className="text-xs opacity-70 mt-0.5">{cekler.filter(c => c.durum === 'PORTFOY' || c.durum === 'BANKAYA_VERILDI').length} çek</p>
              </div>
            </div>
          );
        })()}

        {/* Çek portföy toast */}
        {cekPortfoyToast && (
          <div className="fixed bottom-6 right-6 z-50 bg-brand-700 text-white rounded-xl shadow-xl px-5 py-3 flex items-center gap-3 animate-in slide-in-from-bottom duration-300">
            <span className="text-lg">✓</span>
            <div>
              <p className="font-semibold text-sm">Çek Portföye Döndürüldü</p>
              <p className="text-xs text-brand-100">Çek portföy ekranında görüntülenebilir</p>
            </div>
          </div>
        )}

        {/* Success overlay */}
        {successAmount !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <div className="bg-white rounded-2xl shadow-2xl px-8 py-6 flex flex-col items-center gap-3 pointer-events-auto border border-emerald-200 animate-in fade-in zoom-in duration-200">
              <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              </div>
              <p className="text-lg font-bold text-ink-800">Ödeme Tamamlandı</p>
              <p className="text-ink-600 text-sm">
                <span className="font-semibold">{successAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {customer.currency || 'TRY'}</span> tahsil edildi
              </p>

              <button onClick={() => setSuccessAmount(null)} className="mt-1 px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium">
                Tamam
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-1.5 flex-wrap">
          <Link
            href={`/invoices/new?customerId=${customer.id}`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-xs font-medium transition-colors shadow-sm"
          >
            <ShoppingCart className="w-3.5 h-3.5" /> {t('customerDetail', 'newSale')}
          </Link>
          <Link
            href={`/quotes/new?customerId=${customer.id}`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-xs font-medium transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-ink-500" /> Teklif Hazırla
          </Link>
          <Link
            href={`/invoices/return?customerId=${customer.id}`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-xs font-medium transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-red-500" /> {t('customerDetail', 'returnInvoice')}
          </Link>
          {/* Tahsilat Al: nakit / havale, çek, fiş ve bakiye düzeltme tek açılır menüde */}
          <div className="relative">
            <button onClick={() => setTahsilatDropdown(d => !d)} data-testid="tahsilat-al" aria-haspopup="menu" aria-expanded={tahsilatDropdown}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors shadow-sm">
              <Banknote className="w-3.5 h-3.5" /> Tahsilat Al <ChevronDown className="w-3 h-3" />
            </button>
            {tahsilatDropdown && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTahsilatDropdown(false)} />
                <div role="menu" className="absolute left-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-ink-100 z-20 min-w-[200px] overflow-hidden">
                  <button className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50" data-testid="tahsilat-nakit"
                    onClick={() => { setShowTahsilat(true); setTahsilatDropdown(false); }}>
                    <Banknote className="w-4 h-4 text-emerald-600" /> Nakit / Havale / Kart
                  </button>
                  <button className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50" data-testid="tahsilat-cek"
                    onClick={() => { setShowCek(true); setTahsilatDropdown(false); }}>
                    <CreditCard className="w-4 h-4 text-brand-600" /> Çek ile tahsilat
                  </button>
                  <button className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50" data-testid="tahsilat-fis"
                    onClick={() => { setShowBorcFis(true); setTahsilatDropdown(false); }}>
                    <FileText className="w-4 h-4 text-brand-600" /> Borç/Alacak Fişi
                  </button>
                  <button className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50" data-testid="tahsilat-duzelt"
                    onClick={() => { setShowBakiyeDuzelt(true); setTahsilatDropdown(false); }}>
                    <PlusCircle className="w-4 h-4 text-ink-500" /> Bakiye Düzelt
                  </button>
                </div>
              </>
            )}
          </div>
          <button onClick={() => setShowReceipt(true)} data-testid="receipt-open"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-xs font-medium transition-colors">
            <Printer className="w-3.5 h-3.5 text-ink-500" /> Tahsilat Makbuzu
          </button>
          {showReceipt && customer && (
            <ReceiptModal type="TAHSILAT" customerId={customer.id} partyName={customer.name} onClose={() => setShowReceipt(false)} onDone={load} />
          )}
          <Link href={`/customers/${params.id}/ekstre`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg text-xs font-medium transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-ink-500" /> {t('customerDetail', 'accountStatement')}
          </Link>
          <MoreMenu align="left" items={[{ label: deleting ? 'Siliniyor...' : 'Müşteriyi Sil', icon: Trash2, danger: true, disabled: deleting, onClick: handleDeleteCustomer }]} />
        </div>

        {/* Delete warning modal */}
        {deleteWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteWarning('')} />
            <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                  <Trash2 className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-ink-800 mb-1">Müşteri Silinemiyor</h3>
                  <p className="text-sm text-ink-600">{deleteWarning}</p>
                </div>
              </div>
              <button onClick={() => setDeleteWarning('')}
                className="w-full py-2 bg-ink-700 hover:bg-ink-800 text-white rounded-lg text-sm font-medium">
                Tamam
              </button>
            </div>
          </div>
        )}

        <RelatedSamples customerId={customer.id} />

        <CustomerUnbilledDispatches customerId={customer.id} />

        {/* Previous Sales + Previous Payments (side by side) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
            <div className="flex items-center justify-between px-5 py-3 bg-ink-50 border-b border-ink-200">
              <h2 className="section-title">{t('customerDetail', 'previousSales')}</h2>
              <Link href={`/invoices?customerId=${customer.id}`} className="text-brand-700 hover:text-brand-800 text-xs font-medium transition-colors">Tümünü gör →</Link>
            </div>
            {!customer.invoices?.length ? (
              <div className="py-8 text-center text-ink-400 text-sm">{t('customerDetail', 'noSales')}</div>
            ) : (
              <>
              <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-ink-500 font-medium border-b bg-ink-50">
                    <th className="w-8 px-2 py-2"></th>
                    <th className="px-2 sm:px-4 py-2 text-left">{t('customerDetail', 'date')}</th>
                    <th className="px-2 sm:px-4 py-2 text-left">No</th>
                    <th className="px-2 sm:px-4 py-2 text-right">{t('customerDetail', 'amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {customer.invoices.slice(0, invoicesShown).map((inv: any) => {
                    const isOpen = expandedInvoiceId === inv.id;
                    return (
                      <>
                        <tr key={inv.id}
                          onClick={() => setExpandedInvoiceId(isOpen ? null : inv.id)}
                          className={`border-b border-ink-100 cursor-pointer transition-colors ${isOpen ? 'bg-ink-50' : 'hover:bg-brand-50/30'}`}>
                          <td className="px-2 py-2.5 text-center">
                            <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full border-2 text-xs font-bold ${isOpen ? 'border-ink-500 text-ink-600 bg-ink-100' : 'border-ink-400 text-ink-500'}`}>
                              {isOpen ? '−' : '+'}
                            </span>
                          </td>
                          <td className="px-2 sm:px-4 py-2.5 text-ink-500 whitespace-nowrap">
                            {new Date(inv.date).toLocaleDateString('tr-TR')}
                          </td>
                          <td className="px-2 sm:px-4 py-2.5 font-medium text-brand-700 whitespace-nowrap">{inv.invoiceNo}</td>
                          <td className="px-2 sm:px-4 py-2.5 text-right font-semibold text-ink-800 whitespace-nowrap">
                            {inv.total.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            <span className="text-xs font-normal text-ink-400 ml-1">{inv.currency}</span>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr key={`${inv.id}-exp`} className="border-b border-ink-200">
                            <td colSpan={4} className="px-4 py-3 bg-ink-50">
                              {inv.items && inv.items.length > 0 && (
                                <table className="w-full text-xs border border-ink-200 rounded-lg overflow-hidden mb-3">
                                  <thead>
                                    <tr className="bg-white border-b border-ink-200">
                                      <th className="px-3 py-2 text-left font-semibold text-ink-600">Ürün/Hizmet</th>
                                      <th className="px-3 py-2 text-right font-semibold text-ink-600">Fiyat</th>
                                      <th className="px-3 py-2 text-right font-semibold text-ink-600">Tutar (KDV Dahil)</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-ink-100 bg-white">
                                    {inv.items.map((item: any) => (
                                      <tr key={item.id}>
                                        <td className="px-3 py-2 text-ink-700">
                                          {item.quantity > 0 && <span className="text-ink-400 mr-1">{item.quantity} x</span>}
                                          {item.product?.code && <span className="text-ink-400 font-mono mr-1 text-xs">[{item.product.code}]</span>}
                                          {item.description}
                                        </td>
                                        <td className="px-3 py-2 text-right text-ink-600">
                                          {item.unitPrice.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-3 py-2 text-right font-medium text-ink-800">
                                          {item.total.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                              {inv.createdBy?.name && (
                                <p className="text-xs text-ink-500 bg-white border border-ink-100 rounded px-3 py-1.5 inline-block mb-3">
                                  Kullanıcı : {inv.createdBy.name}
                                </p>
                              )}
                              <div className="flex gap-2 flex-wrap">
                                <Link href={`/invoices/${inv.id}`} onClick={e => e.stopPropagation()}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-medium transition-colors">
                                  Satış ekranına git ↗
                                </Link>
                                <Link href={`/invoices/${inv.id}`} onClick={e => e.stopPropagation()}
                                  className="flex items-center gap-1 px-3 py-1.5 bg-brand-500 hover:bg-brand-600 text-white rounded-lg text-xs font-medium transition-colors">
                                  Yazdır
                                </Link>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
              </div>
              {customer.invoices.length > invoicesShown && (
                <div className="px-4 py-3 border-t text-center">
                  <button onClick={() => setInvoicesShown(p => p + 10)}
                    className="text-sm text-brand-700 hover:text-brand-800 font-medium">
                    Daha Fazla Göster ({customer.invoices.length - invoicesShown} adet daha)
                  </button>
                </div>
              )}
              </>
            )}
          </div>

          {/* Previous Payments (merged with checks) */}
          {(() => {
            const DURUM_LABEL: Record<string, string> = {
              PORTFOY: 'Portföyde', BANKAYA_VERILDI: 'Bankaya Verildi',
              TEDARIKCI_VERILDI: 'Tedarikçiye Verildi', ODENDI: 'Tahsil Edildi',
              KARSILIKS: 'Karşılıksız', IPTAL: 'İptal', IADE: 'İade Edildi',
            };
            const paymentRows = (customer.payments || []).map((p: any) => ({
              _type: 'payment', _date: new Date(p.date), ...p,
            }));
            const cekRows = cekler.map((c: any) => ({
              _type: 'cek', _date: new Date(c.islemTarihi), ...c,
            }));
            const merged = [...paymentRows, ...cekRows].sort((a, b) => b._date.getTime() - a._date.getTime());
            const shown = merged.slice(0, paymentsShown);

            const getPaymentRowBg = (row: any) => {
              if (row.method === 'Borç Fişi' || row.method === 'Alacak Fişi') return 'bg-ink-100/60';
              if (row.method === 'Bakiye Düzeltme') return 'bg-yellow-50/60';
              return '';
            };

            const getPaymentTipBadge = (row: any) => {
              if (row.method === 'Borç Fişi') return <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-ink-200 text-ink-600">Borç Fişi</span>;
              if (row.method === 'Alacak Fişi') return <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-ink-200 text-ink-600">Alacak Fişi</span>;
              if (row.method === 'Bakiye Düzeltme') return <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-yellow-100 text-yellow-700">Bakiye Düzeltme</span>;
              return <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Tahsilat</span>;
            };

            return (
              <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
                <div className="flex items-center justify-between px-5 py-3 bg-ink-50 border-b border-ink-200">
                  <h2 className="section-title">{t('customerDetail', 'previousPayments')}</h2>
                </div>
                {!merged.length ? (
                  <div className="py-8 text-center text-ink-400 text-sm">{t('customerDetail', 'noPayments')}</div>
                ) : (
                  <>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-ink-500 font-medium border-b bg-ink-50">
                          <th className="px-2 sm:px-4 py-2 text-left">{t('customerDetail', 'date')}</th>
                          <th className="px-2 sm:px-4 py-2 text-left">Tip</th>
                          <th className="px-2 sm:px-4 py-2 text-right">{t('customerDetail', 'amount')}</th>
                          <th className="px-2 sm:px-4 py-2 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-100">
                        {shown.map((row: any) => row._type === 'payment' ? (
                          <tr key={row.id} className={`group ${getPaymentRowBg(row)}`}>
                            <td className="px-2 sm:px-4 py-2.5 text-ink-500">{row._date.toLocaleDateString('tr-TR')}</td>
                            <td className="px-4 py-2.5">{getPaymentTipBadge(row)}</td>
                            <td className="px-2 sm:px-4 py-2.5 text-right font-semibold text-emerald-600">
                              {row.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              <span className="text-xs font-normal text-ink-400 ml-1">{row.currency}</span>
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <button onClick={() => setEditPayment(row)} aria-label="Düzenle" data-testid="payment-edit"
                                className="opacity-0 group-hover:opacity-100 p-1 rounded text-ink-400 hover:text-brand-700 hover:bg-brand-50 transition-all">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                              </button>
                              <button onClick={() => handleDeletePayment(row.id, row.method)}
                                className="opacity-0 group-hover:opacity-100 p-1 rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-all">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                              </button>
                            </td>
                          </tr>
                        ) : (
                          <tr key={row.id} className="bg-brand-50/40 group">
                            <td className="px-2 sm:px-4 py-2.5 text-ink-500">{row._date.toLocaleDateString('tr-TR')}</td>
                            <td className="px-4 py-2.5">
                              <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-brand-100 text-brand-800">Çek</span>
                            </td>
                            <td className="px-2 sm:px-4 py-2.5 text-right font-semibold text-brand-800">
                              {row.customerAmount != null ? (
                                <>
                                  {row.customerAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  <span className="text-xs font-normal text-ink-400 ml-1">{customer.currency}</span>
                                  <span className="text-xs text-ink-400 ml-1">
                                    ({row.tutar.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {row.currency})
                                  </span>
                                </>
                              ) : (
                                <>
                                  {row.tutar.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  <span className="text-xs font-normal text-ink-400 ml-1">{row.currency}</span>
                                </>
                              )}
                            </td>
                            <td className="px-2 py-2.5 text-center whitespace-nowrap">
                              <button onClick={() => setEditCek(row)} aria-label="Çeki düzenle" data-testid="cek-edit"
                                className="opacity-0 group-hover:opacity-100 p-1 rounded text-ink-400 hover:text-brand-700 hover:bg-brand-50 transition-all">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={async () => {
                                  setConfirmModal({ message: 'Bu çek kaydı silinecek ve portföyden çıkarılacak.', onConfirm: async () => { const res = await fetch(`/api/cek/${row.id}`, { method: 'DELETE' }); if (!res.ok) alert((await res.json().catch(() => ({})))?.error || 'Silinemedi'); load(); } });
                                }}
                                className="opacity-0 group-hover:opacity-100 p-1 rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-all">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {merged.length > paymentsShown && (
                      <div className="px-4 py-3 border-t text-center">
                        <button onClick={() => setPaymentsShown(p => p + 10)}
                          className="text-sm text-brand-700 hover:text-brand-800 font-medium">
                          Daha Fazla Göster ({merged.length - paymentsShown} adet daha)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}
        </div>

        {/* Return Invoices */}
        {customer.returns?.length > 0 && (
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
            <div className="flex items-center justify-between px-5 py-3 bg-red-700">
              <h2 className="section-title">{t('customerDetail', 'returns')}</h2>
              <span className="text-red-200 text-xs">{customer.returns.length} iade</span>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-ink-500 font-medium border-b bg-ink-50">
                  <th className="px-4 py-2 text-left">{t('customerDetail', 'date')}</th>
                  <th className="px-4 py-2 text-left">{t('customerDetail', 'invoiceNo')}</th>
                  <th className="px-4 py-2 text-right">{t('customerDetail', 'amount')}</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {customer.returns.map((inv: any) => (
                  <tr key={inv.id} className="bg-red-50/50 hover:bg-red-50 cursor-pointer transition-colors"
                    onClick={() => router.push(`/invoices/${inv.id}`)}>
                    <td className="px-4 py-2.5 text-ink-500">
                      <div>{new Date(inv.date).toLocaleDateString('tr-TR')}</div>
                      <div className="text-xs text-ink-400">{new Date(inv.date).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</div>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-red-700 whitespace-nowrap">{inv.invoiceNo}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-red-600">
                      {Math.abs(inv.total).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      <span className="text-xs font-normal text-ink-400 ml-1">{inv.currency}</span>
                    </td>
                    <td className="pr-3 text-ink-300">
                      <ChevronRight className="w-4 h-4" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showIade && (
        <IadeModal customer={customer} onClose={() => setShowIade(false)} onSaved={load} />
      )}
      {showTahsilat && (
        <TahsilatModal
          customer={customer}
          onClose={() => setShowTahsilat(false)}
          onSaved={(amount) => {
            setShowTahsilat(false);
            setSuccessAmount(amount);
            load();
            setTimeout(() => setSuccessAmount(null), 4000);
          }}
        />
      )}
      {showCek && (
        <CekKayitModal
          customer={customer}
          onClose={() => setShowCek(false)}
          onSaved={() => { setShowCek(false); load(); }}
        />
      )}
      {showBorcFis && (
        <BorcAlacakFisModal
          customer={customer}
          onClose={() => setShowBorcFis(false)}
          onSaved={() => { setShowBorcFis(false); load(); }}
        />
      )}
      {showBakiyeDuzelt && (
        <BakiyeDuzeltModal
          customer={customer}
          currentBalance={customer.balance ?? 0}
          onClose={() => setShowBakiyeDuzelt(false)}
          onSaved={() => { setShowBakiyeDuzelt(false); load(); }}
        />
      )}
      {editPayment && <PaymentEditModal payment={editPayment} onClose={() => setEditPayment(null)} onSaved={load} />}
      {editCek && <CekEditModal cek={editCek} onClose={() => setEditCek(null)} onSaved={load} />}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Emin misiniz?</h3>
                <p className="text-sm text-ink-600 whitespace-pre-line">{confirmModal.message}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal(null)}
                className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">İptal</button>
              <button onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium">Tamam</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}


// e-Fatura mükellef sorgusu: sonuç müşteriye kaydedilir; fatura gönderiminde e-Fatura / e-Arşiv seçimi buna göre yapılır
function EInvoiceUserBadge({ customer, onChange }: { customer: any; onChange: (p: any) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!customer.taxId) return null;
  const check = async () => {
    setBusy(true); setErr('');
    const r = await fetch('/api/einvoice/check-user', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId: customer.id }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setErr(d.error || 'Sorgulanamadı'); return; }
    onChange(d);
  };
  const state = customer.einvoiceUser === true ? 'e-Fatura mükellefi' : customer.einvoiceUser === false ? 'e-Fatura mükellefi değil (e-Arşiv)' : null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="einvoice-user">
      {state && <span className={`text-xs font-medium px-2 py-0.5 rounded ${customer.einvoiceUser ? 'bg-emerald-50 text-emerald-700' : 'bg-ink-100 text-ink-600'}`} data-testid="einvoice-user-state">{state}</span>}
      <button type="button" onClick={check} disabled={busy} className="text-xs text-brand-700 hover:underline disabled:opacity-60" data-testid="einvoice-user-check">
        {busy ? 'Sorgulanıyor…' : state ? 'Yeniden sorgula' : 'e-Fatura mükellefi mi? Sorgula'}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}
