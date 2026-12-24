'use client';

import { useEffect, useRef, useState } from 'react';
import AppShell from '@/app/components/app-shell';
import { useLanguage } from '@/lib/i18n/language-context';
import { Plus, ChevronDown, Loader2, Pencil, Trash2, X, Save, Landmark, CreditCard, ArrowDownCircle, ArrowUpCircle, AlertTriangle } from '@/app/components/icons';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import DecimalInput from '@/app/components/decimal-input';
import { saveRecord } from '@/lib/post-record';

const ACCOUNT_TYPES = ['Kasa', 'Banka', 'POS'];
const CURRENCIES = ['TRY', 'USD', 'EUR'];
const COLORS = [
  { labelTr: 'Mavi',    labelEn: 'Blue',   value: '#8A2438' },
  { labelTr: 'Yeşil',   labelEn: 'Green',  value: '#10B981' },
  { labelTr: 'Turuncu', labelEn: 'Orange', value: '#F59E0B' },
  { labelTr: 'Kırmızı', labelEn: 'Red',    value: '#EF4444' },
  { labelTr: 'Mor',     labelEn: 'Purple', value: '#A8455A' },
  { labelTr: 'Gri',     labelEn: 'Gray',   value: '#6B7280' },
];

type Account = {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: number;
  color: string;
};

function AccountModal({
  initial,
  typeOverride,
  onClose,
  onSaved,
  t,
  isEn,
}: {
  initial?: Account | null;
  typeOverride?: string;
  onClose: () => void;
  onSaved: () => void;
  t: (s: string, k: string) => string;
  isEn: boolean;
}) {
  const isEdit = !!initial;
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    type: initial?.type ?? typeOverride ?? 'Kasa',
    currency: initial?.currency ?? 'TRY',
    balance: initial != null ? String(initial.balance) : '0',
    color: initial?.color ?? '#8A2438',
  });
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');
  const [saveError, setSaveError] = useState('');

  const set = (f: string, v: string) => setForm(p => ({ ...p, [f]: v }));

  const handleSave = async () => {
    if (!form.name.trim()) { setNameError('Hesap adı zorunludur.'); return; }
    setNameError('');
    setSaving(true);
    setSaveError('');
    const r = await saveRecord(isEdit ? `/api/accounts/${initial!.id}` : '/api/accounts', form, isEdit ? 'PUT' : 'POST');
    setSaving(false);
    if (!r.ok) { setSaveError(r.error); return; }
    onSaved();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-ink-200/80">
        <div className="rounded-t-2xl px-5 py-4 flex items-center justify-between" style={{ backgroundColor: form.color }}>
          <h3 className="text-white font-semibold">{isEdit ? t('accounts', 'editTitle') : `${form.type} ${t('accounts', 'add')}`}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('accounts', 'description')} <span className="text-red-500">*</span></label>
            <input value={form.name}
              onChange={e => { set('name', e.target.value); if (e.target.value.trim()) setNameError(''); }}
              placeholder="Örn. TL Kasa, Garanti TL"
              className={`w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none ${nameError ? 'border-red-400 ring-1 ring-red-400' : 'border-ink-200'}`} />
            {nameError && <p className="mt-1 text-xs text-red-500">{nameError}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-1">{t('accounts', 'accountType')}</label>
            <select value={form.type} onChange={e => set('type', e.target.value)} disabled={!!typeOverride && !isEdit}
              className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white disabled:bg-ink-50 disabled:text-ink-500">
              {ACCOUNT_TYPES.map(tp => <option key={tp}>{tp}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">{t('common', 'currency')}</label>
              <select value={form.currency} onChange={e => set('currency', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                {CURRENCIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">{t('accounts', 'currentBalance')}</label>
              <DecimalInput step="0.01" value={form.balance} onChange={e => set('balance', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none text-right" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-500 mb-2">
              {t('accounts', 'labelColor')}
              {COLORS.find(c => c.value === form.color) && (
                <span className="ml-2 font-normal text-ink-400">
                  — {isEn ? COLORS.find(c => c.value === form.color)!.labelEn : COLORS.find(c => c.value === form.color)!.labelTr}
                </span>
              )}
            </label>
            <div className="flex gap-2 flex-wrap">
              {COLORS.map(c => (
                <button key={c.value} type="button" onClick={() => set('color', c.value)}
                  title={isEn ? c.labelEn : c.labelTr}
                  className="w-10 h-10 rounded-full border-2 transition-all"
                  style={{
                    backgroundColor: c.value,
                    borderColor: form.color === c.value ? '#342E28' : 'transparent',
                    transform: form.color === c.value ? 'scale(1.2)' : 'scale(1)',
                  }} />
              ))}
            </div>
          </div>
          {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">{t('common', 'cancel')}</button>
            <button onClick={handleSave} disabled={saving || !form.name.trim()}
              className="flex-1 py-2 bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {t('common', 'save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AccountCard({ account, onEdit, onDelete, t }: { account: Account; onEdit: () => void; onDelete: () => void; t: (s: string, k: string) => string }) {
  const router = useRouter();
  const [showMenu, setShowMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setShowMenu(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const formatted = account.balance.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div ref={ref} className="relative bg-white rounded-xl shadow-card border-l-4 p-4 cursor-pointer hover:shadow-md transition-shadow-card"
      style={{ borderLeftColor: account.color }}
      onClick={() => router.push(`/accounts/${account.id}`)}>
      <p className="text-sm font-semibold text-ink-700 truncate">{account.name}</p>
      <p className="text-base font-bold mt-1" style={{ color: account.color }}>
        {account.currency} {formatted}
      </p>
      <div className="absolute right-2 top-2">
        <button
          onClick={(e) => { e.stopPropagation(); setShowMenu(s => !s); }}
          aria-label={`Hesap işlemleri: ${account.name}`} title="İşlemler"
          className="p-2 -m-1 rounded hover:bg-ink-100 text-ink-400 hover:text-ink-600">
          <ChevronDown className="w-4 h-4" />
        </button>
        {showMenu && (
          <div className="absolute right-0 top-full mt-1 bg-white border border-ink-200 rounded-lg shadow-lg z-10 py-1 min-w-[120px]">
            <button onClick={(e) => { e.stopPropagation(); onEdit(); setShowMenu(false); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-ink-700 hover:bg-ink-50">
              <Pencil className="w-3.5 h-3.5" /> {t('common', 'edit')}
            </button>
            <button onClick={(e) => { e.stopPropagation(); onDelete(); setShowMenu(false); }}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50">
              <Trash2 className="w-3.5 h-3.5" /> {t('common', 'delete')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function groupTotals(accounts: Account[], type: string) {
  const filtered = accounts.filter(a => a.type === type);
  const byCurrency: Record<string, number> = {};
  filtered.forEach(a => { byCurrency[a.currency] = (byCurrency[a.currency] || 0) + a.balance; });
  return Object.entries(byCurrency).map(([cur, bal]) =>
    `${cur} ${bal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  ).join(' · ');
}

export default function AccountsPage() {
  const { t, language } = useLanguage();
  const isEn = language === 'en';
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; edit?: Account | null; typeOverride?: string }>({ open: false });
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);

  const load = () => {
    setLoading(true);
    fetch('/api/accounts').then(r => r.json()).then(d => setAccounts(Array.isArray(d) ? d : [])).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (dropRef.current && !dropRef.current.contains(e.target as Node)) setDropdownOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const togglePayments = () => {
    const next = !paymentsOpen;
    setPaymentsOpen(next);
    if (next && payments.length === 0) {
      setPaymentsLoading(true);
      fetch('/api/payments?page=1&limit=100').then(r => r.json()).then(d => setPayments(Array.isArray(d?.items) ? d.items : [])).finally(() => setPaymentsLoading(false));
    }
  };

  const handleDelete = async (id: string) => {
    setConfirmModal({ message: t('accounts', 'deleteConfirm'), onConfirm: async () => {
      await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
      load();
    }});
  };

  const openAdd = (type: string) => { setDropdownOpen(false); setModal({ open: true, edit: null, typeOverride: type }); };

  const sections: { type: string; label: string }[] = [
    { type: 'Kasa', label: t('accounts', 'cash') },
    { type: 'Banka', label: t('accounts', 'bank') },
    { type: 'POS', label: t('accounts', 'pos') },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title">{t('accounts', 'title')}</h1>
            <p className="text-ink-500 text-sm">{accounts.length} {isEn ? 'accounts' : 'hesap'}</p>
          </div>
          <div ref={dropRef} className="relative">
            <button onClick={() => setDropdownOpen(d => !d)}
              className="flex items-center gap-2 px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium transition-colors shadow-sm">
              <Plus className="w-4 h-4" /> {t('accounts', 'newAccount')} <ChevronDown className="w-4 h-4" />
            </button>
            {dropdownOpen && (
              <div className="absolute right-0 top-full mt-1 bg-white border border-ink-200 rounded-xl shadow-lg z-20 py-1 min-w-[180px]">
                {ACCOUNT_TYPES.map(tp => (
                  <button key={tp} onClick={() => openAdd(tp)}
                    className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-ink-700 hover:bg-ink-50 text-left">
                    <Landmark className="w-4 h-4 text-ink-400" /> {tp} {t('accounts', 'add')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
        ) : (
          <div className="space-y-8">
            {sections.map(({ type, label }) => {
              const items = accounts.filter(a => a.type === type);
              if (items.length === 0) return null;
              const totals = groupTotals(accounts, type);
              return (
                <div key={type}>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-xs font-bold text-ink-500 uppercase tracking-widest">{label}</h2>
                    {totals && <span className="text-xs text-ink-500 font-medium">{totals}</span>}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {items.map(a => (
                      <AccountCard key={a.id} account={a} t={t}
                        onEdit={() => setModal({ open: true, edit: a })}
                        onDelete={() => handleDelete(a.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
            {accounts.length === 0 && (
              <div className="text-center py-20 bg-white rounded-xl shadow-card border border-ink-200/80">
                <Landmark className="w-12 h-12 text-ink-300 mx-auto mb-3" />
                <p className="text-ink-400">{t('accounts', 'empty')}</p>
                <p className="text-sm text-ink-400 mt-1">{t('accounts', 'emptyHint')}</p>
              </div>
            )}
          </div>
        )}

        {/* Payments collapsible */}
        <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
        <button
          onClick={togglePayments}
          className="w-full flex items-center justify-between px-5 py-4 hover:bg-ink-50 transition-colors"
        >
          <span className="flex items-center gap-2 font-semibold text-ink-700">
            <CreditCard className="w-4 h-4 text-ink-400" /> Ödemeler
          </span>
          <ChevronDown className={`w-4 h-4 text-ink-400 transition-transform ${paymentsOpen ? 'rotate-180' : ''}`} />
        </button>
        {paymentsOpen && (
          <div className="border-t border-ink-100">
            {paymentsLoading ? (
              <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-brand-700" /></div>
            ) : payments.length === 0 ? (
              <div className="text-center py-10 text-ink-400 text-sm">Henüz ödeme yok</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-ink-50 border-b text-xs font-semibold text-ink-500 uppercase tracking-wide">
                      <th className="px-4 py-3 text-left">Tarih</th>
                      <th className="px-4 py-3 text-left">Tür</th>
                      <th className="px-4 py-3 text-left">Müşteri / Tedarikçi</th>
                      <th className="px-4 py-3 text-left">Fatura No</th>
                      <th className="px-4 py-3 text-left">Yöntem</th>
                      <th className="px-4 py-3 text-right">Tutar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {payments.map((p: any) => (
                      <tr key={p.id} className="hover:bg-ink-50/50">
                        <td className="px-4 py-3 text-ink-500">{new Date(p.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-4 py-3">
                          {p.type === 'RECEIVED' ? (
                            <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium">
                              <ArrowDownCircle className="w-3.5 h-3.5" /> Tahsilat
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-red-500 text-xs font-medium">
                              <ArrowUpCircle className="w-3.5 h-3.5" /> Ödeme
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-700">{p.customer?.name ?? p.supplier?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-ink-500 text-xs">{p.invoice?.invoiceNo ?? '—'}</td>
                        <td className="px-4 py-3 text-ink-500">{p.method}</td>
                        <td className="px-4 py-3 text-right font-semibold">
                          <span className={p.type === 'RECEIVED' ? 'text-emerald-600' : 'text-red-500'}>
                            {p.type === 'RECEIVED' ? '+' : '-'}{p.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            <span className="text-xs font-normal text-ink-400 ml-1">{p.currency}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {payments.length >= 100 && (
                  <p className="px-4 py-2.5 text-xs text-ink-500 border-t border-ink-100">
                    Son 100 hareket gösteriliyor. Tamamı için <Link href="/payments" className="text-brand-700 underline">Ödemeler</Link> sayfasına gidin.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      {modal.open && (
        <AccountModal
          initial={modal.edit}
          typeOverride={modal.typeOverride}
          onClose={() => setModal({ open: false })}
          onSaved={load}
          t={t}
          isEn={isEn}
        />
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
