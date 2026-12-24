'use client';

import { amountInput, rateInput } from '@/lib/money';
import PaymentEditModal, { type EditablePayment } from '@/app/components/payment-edit-modal';
import ExpenseModal, { type EditableExpense } from '@/app/components/expense-modal';
import { useEffect, useState, useCallback } from 'react';
import { postJson, showSaveError } from '@/app/components/post-json';
import { useParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import { formatDate, toDateInputValue } from '@/lib/time';
import { Loader2, Pencil, Edit2, TrendingDown, TrendingUp, ArrowLeftRight, ChevronDown, Trash2, X, Save, AlertTriangle, Tag } from '@/app/components/icons';
import { matchesText } from '@/lib/search';
import DecimalInput from '@/app/components/decimal-input';
import BackLink from '@/app/components/back-link';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = formatDate;

const ISLEM_LABEL: Record<string, string> = {
  'Para Girişi': 'Para Girişi',
  'Para Çıkışı': 'Para Çıkışı',
  'Transfer': 'Transfer',
  'Nakit': 'Nakit',
  'Havale/EFT': 'Havale/EFT',
  'Çek': 'Çek',
  'Senet': 'Senet',
  'Kredi Kartı': 'Kredi Kartı',
  'POS': 'POS',
};

/** Carisiz kasa çıkışı: gider kategorisi verilebilir */
const canBeExpense = (p: any) => p.type === 'PAID' && !p.customer && !p.supplier && p.method === 'Para Çıkışı';

function getIslemLabel(p: any) {
  if (p.expenseCategory) return `Gider · ${p.expenseCategory}`;
  if (p.method === 'Para Girişi' || p.method === 'Para Çıkışı' || p.method === 'Transfer') return p.method;
  if (p.customer) return 'Tahsilat';
  if (p.supplier) return 'Ödeme';
  return p.method || 'İşlem';
}

// ── Modal: Para Girişi / Para Çıkışı ──────────────────────────────────────────
function HesapIslemModal({
  accountId, type, onClose, onSaved,
}: { accountId: string; type: 'GİRİŞ' | 'ÇIKIŞ'; onClose: () => void; onSaved: () => void }) {
  const isGiris = type === 'GİRİŞ';
  const [form, setForm] = useState({ amount: '', date: toDateInputValue(), notes: '' });
  const [saving, setSaving] = useState(false);
  const set = (f: string, v: string) => setForm(p => ({ ...p, [f]: v }));

  const handleSave = async () => {
    if (!form.amount || parseFloat(form.amount) <= 0) return;
    setSaving(true);
    try {
      await postJson('/api/payments', {
          accountId,
          amount: form.amount,
          date: form.date,
          notes: form.notes || null,
          method: isGiris ? 'Para Girişi' : 'Para Çıkışı',
          // Para girişi → type RECEIVED (bakiye artar), çıkış → PAID (bakiye azalır)
          // type, /api/payments POST içinde customerId/supplierId'ye göre otomatik belirlenir
          // Ama burada ikisi de yok → customerId yoksa type=PAID olur, bu yanlış olur
          // Para Girişi için customerId='__giris__' gibi sahte bir şey kullanamayız
          // Bu yüzden type'ı direkt gönderelim (API'yi genişleteceğiz)
          _type: isGiris ? 'RECEIVED' : 'PAID',
        });
      onSaved();
      onClose();
    } catch (e) { showSaveError(e); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm border border-ink-200/80">
        <div className={`rounded-t-2xl px-5 py-4 flex items-center justify-between ${isGiris ? 'bg-emerald-600' : 'bg-red-600'}`}>
          <h3 className="text-white font-semibold">{isGiris ? 'Hesaba Para Girişi' : 'Hesaptan Para Çıkışı'}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Tutar</label>
            <DecimalInput step="0.01" value={form.amount} onChange={e => set('amount', e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Tarih</label>
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Açıklama</label>
            <input value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Opsiyonel"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">İptal</button>
            <button onClick={handleSave} disabled={saving || !form.amount}
              className={`flex-1 py-2 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 ${isGiris ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}`}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Modal: Hesaplar Arası Transfer ────────────────────────────────────────────
function TransferModal({
  sourceAccount, allAccounts, preselectedTargetId, onClose, onSaved,
}: { sourceAccount: any; allAccounts: any[]; preselectedTargetId?: string; onClose: () => void; onSaved: () => void }) {
  const others = allAccounts.filter(a => a.id !== sourceAccount.id);
  const [form, setForm] = useState({
    targetId: preselectedTargetId || others[0]?.id || '',
    amount: '',
    exchangeRate: '',
    targetAmount: '',
    date: toDateInputValue(),
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const targetAccount = allAccounts.find(a => a.id === form.targetId);
  const isCrossCurrency = targetAccount && targetAccount.currency !== sourceAccount.currency;

  const handleAmountChange = (v: string) => {
    const amt = parseFloat(v);
    const rate = parseFloat(form.exchangeRate);
    const newTargetAmount = amt > 0 && rate > 0 ? amountInput(amt / rate) : '';
    setForm(p => ({ ...p, amount: v, targetAmount: newTargetAmount }));
  };

  const handleExchangeRateChange = (v: string) => {
    const amt = parseFloat(form.amount);
    const rate = parseFloat(v);
    const newTargetAmount = amt > 0 && rate > 0 ? amountInput(amt / rate) : '';
    setForm(p => ({ ...p, exchangeRate: v, targetAmount: newTargetAmount }));
  };

  const handleTargetAmountChange = (v: string) => {
    const amt = parseFloat(form.amount);
    const tgt = parseFloat(v);
    const newRate = amt > 0 && tgt > 0 ? rateInput(amt / tgt) : '';
    setForm(p => ({ ...p, targetAmount: v, exchangeRate: newRate }));
  };

  const handleSave = async () => {
    if (!form.amount || parseFloat(form.amount) <= 0 || !form.targetId) return;
    if (isCrossCurrency && (!form.targetAmount || parseFloat(form.targetAmount) <= 0)) return;
    setSaving(true);
    try {
      const notesBase = form.notes ? `Transfer — ${form.notes}` : 'Transfer';
      const sourceAmountVal = parseFloat(form.amount);
      const destAmountVal = isCrossCurrency ? parseFloat(form.targetAmount) : sourceAmountVal;

      await postJson('/api/payments', {
          accountId: sourceAccount.id,
          amount: sourceAmountVal,
          date: form.date,
          method: 'Transfer',
          notes: `${notesBase} → ${targetAccount?.name || ''}`,
          _type: 'PAID',
        });
      await postJson('/api/payments', {
          accountId: form.targetId,
          amount: destAmountVal,
          date: form.date,
          method: 'Transfer',
          notes: `${notesBase} ← ${sourceAccount.name || ''}`,
          _type: 'RECEIVED',
        });
      onSaved();
      onClose();
    } catch (e) { showSaveError(e); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm border border-ink-200/80">
        <div className="rounded-t-2xl px-5 py-4 flex items-center justify-between bg-brand-600">
          <h3 className="text-white font-semibold">Başka Hesaba Transfer</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">İşlem Tarihi</label>
            <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Gönderilecek Hesap</label>
            <div className="w-full px-3 py-2 border border-ink-100 rounded-lg text-sm bg-ink-50 text-ink-700 font-medium">
              {targetAccount ? `${targetAccount.name} (${targetAccount.balance.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${targetAccount.currency})` : '—'}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-700 font-bold mb-1">Gönderilen Tutar</label>
            <DecimalInput step="0.01" value={form.amount} onChange={e => handleAmountChange(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right font-medium" />
          </div>
          {isCrossCurrency && (
            <>
              <div>
                <label className="block text-xs font-medium text-ink-500 mb-1">
                  Döviz Kuru <span className="text-ink-400">({sourceAccount.currency} / {targetAccount.currency})</span>
                </label>
                <DecimalInput step="0.0001" value={form.exchangeRate} onChange={e => handleExchangeRateChange(e.target.value)}
                  placeholder="0,0000"
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right" />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-700 font-bold mb-1">
                  Karşı Hesaba Geçen Tutar <span className="text-ink-400 font-normal">({targetAccount.currency})</span>
                </label>
                <DecimalInput step="0.0001" value={form.targetAmount} onChange={e => handleTargetAmountChange(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right font-medium" />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Açıklama</label>
            <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Opsiyonel" rows={2}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">İptal</button>
            <button onClick={handleSave}
              disabled={saving || !form.amount || !form.targetId || (isCrossCurrency && !form.targetAmount)}
              className="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Transfer Yap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Modal: Hesap Düzenle ──────────────────────────────────────────────────────
function EditAccountModal({
  account, onClose, onSaved,
}: { account: any; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: account.name,
    currency: account.currency,
    balance: String(account.balance),
    color: account.color,
  });
  const [saving, setSaving] = useState(false);
  const set = (f: string, v: string) => setForm(p => ({ ...p, [f]: v }));
  const COLORS = ['#8A2438','#10B981','#F59E0B','#EF4444','#A8455A','#6B7280'];

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch(`/api/accounts/${account.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      onSaved();
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm border border-ink-200/80">
        <div className="rounded-t-2xl px-5 py-4 flex items-center justify-between" style={{ backgroundColor: form.color }}>
          <h3 className="text-white font-semibold">Hesabı Güncelle</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">Hesap Adı</label>
            <input value={form.name} onChange={e => set('name', e.target.value)}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">Para Birimi</label>
              <select value={form.currency} onChange={e => set('currency', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white outline-none">
                {['TRY','USD','EUR'].map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">Bakiye</label>
              <DecimalInput step="0.01" value={form.balance} onChange={e => set('balance', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none text-right" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-2">Renk</label>
            <div className="flex gap-2">
              {COLORS.map(c => (
                <button key={c} type="button" onClick={() => set('color', c)}
                  className="w-8 h-8 rounded-full border-2 transition-all"
                  style={{ backgroundColor: c, borderColor: form.color === c ? '#342E28' : 'transparent', transform: form.color === c ? 'scale(1.2)' : 'scale(1)' }} />
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">İptal</button>
            <button onClick={handleSave} disabled={saving}
              className="flex-1 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Güncelle
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Ana Sayfa ─────────────────────────────────────────────────────────────────
export default function AccountEkstrePage() {
  const params = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  const [editPayment, setEditPayment] = useState<EditablePayment | null>(null);
  const [expense, setExpense] = useState<EditableExpense | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [transferDropdown, setTransferDropdown] = useState(false);
  const [modal, setModal] = useState<'giris' | 'cikis' | 'transfer' | 'edit' | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [transferTargetId, setTransferTargetId] = useState<string>('');

  const load = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/accounts/${params.id}/ekstre`);
      setData(await res.json());
    } finally { setLoading(false); }
  }, [params?.id]);

  useEffect(() => { load(); }, [load]);

  const handleDeletePayment = async (id: string) => {
    setConfirmModal({ message: 'Bu işlem silinecek.', onConfirm: async () => {
      setOpenRowMenu(null);
      setMenuPos(null);
      { const res = await fetch(`/api/payments/${id}`, { method: 'DELETE' }); if (!res.ok) alert((await res.json().catch(() => ({})))?.error || 'Silinemedi'); }
      load();
    }});
  };

  const account = data?.account;
  const expenseOf = (p: any): EditableExpense => ({ id: p.id, amount: p.originalAmount ?? p.amount, category: p.expenseCategory ?? null, date: p.date, notes: p.notes ?? null, accountId: p.accountId });
  const allAccounts = data?.allAccounts || [];
  const payments: any[] = data?.payments || [];

  // Running balance — start from offset so last row matches account.balance
  const totalFromPayments = payments.reduce((sum: number, p: any) => {
    const isIn = p.type === 'RECEIVED';
    const accountAmt = p.originalAmount ?? p.amount;
    return sum + (isIn ? accountAmt : -accountAmt);
  }, 0);
  const initialBalance = account ? account.balance - totalFromPayments : 0;

  const rows: any[] = [];
  let balance = initialBalance;
  // payments are sorted oldest-first from API → compute running balance in order
  [...payments]
    .sort((a: any, b: any) => {
      const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (dateDiff !== 0) return dateDiff;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .forEach((p: any) => {
      const isIn = p.type === 'RECEIVED';
      const accountAmt = p.originalAmount ?? p.amount;
      balance += isIn ? accountAmt : -accountAmt;
      rows.push({ ...p, displayAmount: accountAmt, runningBalance: balance });
    });
  const displayRows = [...rows].reverse(); // newest first (same-day: latest createdAt on top)

  const filtered = search
    ? displayRows.filter(r =>
        matchesText(r.method, search.toLowerCase()) ||
        matchesText(r.notes, search.toLowerCase()) ||
        matchesText(r.expenseCategory, search.toLowerCase()) ||
        matchesText(r.customer?.name, search.toLowerCase()) ||
        matchesText(r.supplier?.name, search.toLowerCase())
      )
    : displayRows;

  return (
    <AppShell>
      <div className="space-y-4">
        <BackLink href="/accounts" label="Hesaplarım" />

        {/* Header */}
        {account && (
          <div className="rounded-xl px-6 py-4 flex items-center gap-4"
            style={{ backgroundColor: account.color }}>
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
              <span className="text-white font-bold text-lg">₺</span>
            </div>
            <div>
              <h1 className="text-white font-bold text-lg">{account.name}</h1>
              <p className="text-white/80 text-sm">Bakiye : {fmt(account.balance)}</p>
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setModal('edit')}
            className="flex items-center gap-2 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium transition-colors">
            <Pencil className="w-4 h-4" /> Güncelle
          </button>
          <button onClick={() => setModal('giris')}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors">
            <TrendingDown className="w-4 h-4" /> Hesaba Para Girişi Yap
          </button>
          <button onClick={() => setModal('cikis')}
            className="flex items-center gap-2 px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm font-medium transition-colors">
            <TrendingUp className="w-4 h-4" /> Hesaptan Para Çıkışı Yap
          </button>
          <div className="relative">
            <button onClick={() => setTransferDropdown(d => !d)}
              className="flex items-center gap-2 px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-lg text-sm font-medium transition-colors">
              <ArrowLeftRight className="w-4 h-4" /> Hesaplar Arası Transfer <ChevronDown className="w-3 h-3" />
            </button>
            {transferDropdown && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTransferDropdown(false)} />
                <div className="absolute left-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-ink-100 z-20 min-w-[220px] overflow-hidden">
                  {allAccounts.filter((a: any) => a.id !== params?.id).map((a: any) => (
                    <button key={a.id}
                      onClick={() => { setTransferDropdown(false); setTransferTargetId(a.id); setModal('transfer'); }}
                      className="w-full text-left px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: a.color }} />
                      {a.name}
                    </button>
                  ))}
                  {allAccounts.filter((a: any) => a.id !== params?.id).length === 0 && (
                    <p className="px-4 py-3 text-sm text-ink-400">Başka hesap yok</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
          <div className="px-4 py-3 border-b border-ink-200 bg-ink-50">
            <h2 className="section-title">HESAP HAREKETLERİ</h2>
          </div>

          {/* Search */}
          <div className="px-4 py-3 border-b border-ink-100 flex items-center gap-3 justify-end">
            <span className="text-sm text-ink-500 font-medium">Bul:</span>
            <input value={search} onChange={e => setSearch(e.target.value)}
              className="px-3 py-1.5 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500 w-64" />
          </div>

          {loading ? (
            <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-ink-400 text-sm">İşlem bulunamadı</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[850px]">
                <thead>
                  <tr className="text-xs font-semibold text-ink-600 border-b bg-emerald-50">
                    <th className="px-3 py-2.5 text-left cursor-pointer hover:text-ink-800">Tarih ▼</th>
                    <th className="px-3 py-2.5 text-left">İşlem</th>
                    <th className="px-3 py-2.5 text-left">Hesap</th>
                    <th className="px-3 py-2.5 text-left">Açıklama</th>
                    <th className="px-3 py-2.5 text-right">Borç</th>
                    <th className="px-3 py-2.5 text-right">Alacak</th>
                    <th className="px-3 py-2.5 text-right">Bakiye</th>
                    <th className="px-3 py-2.5 text-center"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(row => {
                    const isIn = row.type === 'RECEIVED';
                    const hesap = row.customer?.name || row.supplier?.name || '';
                    const islemLabel = getIslemLabel(row);
                    return (
                      <tr key={row.id} className="border-b border-ink-100 hover:bg-ink-50/50">
                        <td className="px-3 py-2.5 text-ink-500 whitespace-nowrap">{fmtDate(row.date)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            islemLabel === 'Para Girişi' || islemLabel === 'Tahsilat' ? 'bg-emerald-100 text-emerald-700' :
                            row.expenseCategory || islemLabel === 'Para Çıkışı' || islemLabel === 'Ödeme' ? 'bg-red-100 text-red-700' :
                            islemLabel === 'Transfer' ? 'bg-amber-100 text-amber-700' :
                            'bg-ink-100 text-ink-600'
                          }`}>{islemLabel}</span>
                        </td>
                        <td className="px-3 py-2.5 text-ink-600 whitespace-nowrap">{hesap || '—'}</td>
                        <td className="px-3 py-2.5 text-ink-500 max-w-[220px] truncate">{row.notes || ''}</td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                          {isIn ? fmt(row.displayAmount) : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-red-600">
                          {!isIn ? fmt(row.displayAmount) : ''}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${row.runningBalance < 0 ? 'text-red-600' : 'text-ink-800'}`}>
                          {fmt(row.runningBalance)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            onClick={(e) => {
                              if (openRowMenu === row.id) {
                                setOpenRowMenu(null);
                                setMenuPos(null);
                              } else {
                                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                setMenuPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
                                setOpenRowMenu(row.id);
                              }
                            }}
                            className="px-3 py-1 bg-ink-500 hover:bg-ink-600 text-white text-xs rounded-lg">
                            İşlem ▾
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Row dropdown menu — fixed so overflow-x-auto doesn't clip it */}
      {openRowMenu && menuPos && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => { setOpenRowMenu(null); setMenuPos(null); }} />
          <div style={{ position: 'fixed', top: menuPos.top, right: menuPos.right }} className="bg-white rounded-xl shadow-lg border border-ink-100 z-40 min-w-[140px] overflow-hidden">
            <button
              onClick={() => { const p = payments.find((x: any) => x.id === openRowMenu); setOpenRowMenu(null); setMenuPos(null); if (p?.expenseCategory) setExpense(expenseOf(p)); else if (p) setEditPayment(p); }}
              data-testid="payment-edit"
              className="w-full text-left px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50 flex items-center gap-2">
              <Edit2 className="w-3.5 h-3.5" /> Düzenle
            </button>
            {(() => { const p = payments.find((x: any) => x.id === openRowMenu); return p && !p.expenseCategory && canBeExpense(p) && (
              <button onClick={() => { setOpenRowMenu(null); setMenuPos(null); setExpense(expenseOf(p)); }} data-testid="payment-expense"
                className="w-full text-left px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50 flex items-center gap-2 whitespace-nowrap">
                <Tag className="w-3.5 h-3.5" /> Gider kategorisi ver
              </button>
            ); })()}
            <button
              onClick={() => handleDeletePayment(openRowMenu)}
              className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2">
              <Trash2 className="w-3.5 h-3.5" /> Sil
            </button>
          </div>
        </>
      )}

      {/* Modals */}
      {expense && <ExpenseModal expense={expense} onClose={() => setExpense(null)} onSaved={load} />}
      {editPayment && <PaymentEditModal payment={editPayment} onClose={() => setEditPayment(null)} onSaved={load} />}
      {modal === 'edit' && account && (
        <EditAccountModal account={account} onClose={() => setModal(null)} onSaved={load} />
      )}
      {modal === 'giris' && account && (
        <HesapIslemModal accountId={account.id} type="GİRİŞ" onClose={() => setModal(null)} onSaved={load} />
      )}
      {modal === 'cikis' && account && (
        <HesapIslemModal accountId={account.id} type="ÇIKIŞ" onClose={() => setModal(null)} onSaved={load} />
      )}
      {modal === 'transfer' && account && (
        <TransferModal sourceAccount={account} allAccounts={allAccounts} preselectedTargetId={transferTargetId} onClose={() => setModal(null)} onSaved={load} />
      )}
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
              <button onClick={() => setConfirmModal(null)} className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">İptal</button>
              <button onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }} className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium">Tamam</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
