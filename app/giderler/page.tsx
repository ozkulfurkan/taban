'use client';

// Giderler: ay ay liste, kategori toplamları, kategorisiz kasa çıkışları. Kayıtlar kasa hareketidir (lib/expenses.ts).
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import ExpenseModal, { type EditableExpense } from '@/app/components/expense-modal';
import Modal from '@/app/components/modal';
import MonthNav from '@/app/components/month-nav';
import { BarChart3, Loader2, Pencil, Plus, Trash2 } from '@/app/components/icons';
import { canSeePage, hasFullAccess } from '@/lib/access';
import type { Expense, ExpenseList } from '@/lib/expenses';
import { monthRange, thisMonth } from '@/lib/reports/period';
import { fmtMoney } from '@/lib/reports/registry';
import { formatDate } from '@/lib/time';

const editable = (e: Expense): EditableExpense => ({ id: e.id, amount: e.amount, category: e.category, date: e.date, notes: e.notes, accountId: e.account.id });

export default function ExpensesPage() {
  return <Suspense fallback={null}><Expenses /></Suspense>;
}

function Expenses() {
  const user = useSession().data?.user as any;
  const canWrite = !!user && user.role !== 'VIEWER';
  const router = useRouter(), search = useSearchParams();
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<ExpenseList | null>(null);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('');
  const [modal, setModal] = useState<{ expense: EditableExpense | null } | null>(null);
  const [remove, setRemove] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current, { from, to } = monthRange(month);
    setError('');
    try {
      const r = await fetch(`/api/expenses?from=${from}&to=${to}`), j = await r.json();
      if (n !== seq.current) return; // ay hızlı değiştirildiyse eski yanıt atılır
      if (!r.ok) throw new Error(j.error);
      setData(j);
    } catch (e: any) { if (n === seq.current) setError(e?.message || 'Giderler yüklenemedi'); }
  }, [month]);
  useEffect(() => { setData(null); setCategory(''); void load(); }, [load]);
  // "+ Yeni → Gider"
  const wantsNew = search?.get('yeni') === '1';
  useEffect(() => { if (wantsNew && canWrite) { setModal({ expense: null }); router.replace('/giderler'); } }, [wantsNew, canWrite, router]);

  const del = async () => {
    if (!remove) return;
    setBusy(true);
    const r = await fetch(`/api/payments/${remove.id}`, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) setError((await r?.json().catch(() => null))?.error || 'Gider silinemedi');
    setBusy(false); setRemove(null);
    if (r?.ok) await load();
  };

  const items = (data?.items ?? []).filter(i => !category || i.category === category);
  const icon = 'p-2 rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-800';
  const row = (e: Expense, loose = false) => (
    <li key={e.id} className="flex items-center gap-3 px-4 py-3" data-testid={loose ? 'expense-loose' : 'expense-row'}>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink-900 truncate">{e.category ?? (e.notes || 'Para çıkışı')}</p>
        <p className="text-xs text-ink-500 truncate">{formatDate(e.date)} · {e.account.name}{e.category && e.notes ? ` · ${e.notes}` : ''}</p>
      </div>
      <span className="text-sm font-semibold tabular-nums text-ink-900 whitespace-nowrap">{fmtMoney(e.amount, e.currency)}</span>
      {canWrite && (loose
        ? <button onClick={() => setModal({ expense: editable(e) })} className="px-3 py-1.5 rounded-lg border border-ink-200 text-sm text-ink-700 hover:bg-ink-50 whitespace-nowrap" data-testid="expense-assign">Kategori ver</button>
        : <span className="flex -mr-2">
          <button onClick={() => setModal({ expense: editable(e) })} aria-label="Düzenle" className={icon} data-testid="expense-edit"><Pencil className="w-4 h-4" /></button>
          {hasFullAccess(user) && <button onClick={() => setRemove(e)} aria-label="Sil" className={icon} data-testid="expense-delete"><Trash2 className="w-4 h-4" /></button>}
        </span>)}
    </li>
  );

  return (
    <AppShell>
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="page-title">Giderler</h1>
            <p className="text-sm text-ink-500">Kira, elektrik, yakıt gibi kasadan ya da bankadan çıkan masraflar.</p>
          </div>
          {canWrite && <button onClick={() => setModal({ expense: null })} data-testid="expense-new" className="inline-flex items-center gap-2 px-4 min-h-[40px] bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium"><Plus className="w-4 h-4" /> Gider ekle</button>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MonthNav value={month} onChange={setMonth} />
          {canSeePage(user, '/raporlar/kar') && <Link href={`/raporlar/kar?ay=${month}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"><BarChart3 className="w-4 h-4" /> Aylık kâr</Link>}
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {!data ? !error && <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : (
          <>
            {data.totals.map(t => (
              <section key={t.currency} className="card p-4 space-y-3" data-testid={`expense-total-${t.currency}`}>
                <div className="flex items-baseline justify-between"><h2 className="text-sm text-ink-600">Toplam gider</h2><p className="text-xl font-semibold tabular-nums text-ink-900">{fmtMoney(t.amount, t.currency)}</p></div>
                <div className="flex flex-wrap gap-2">
                  {t.categories.map(c => (
                    <button key={c.category} onClick={() => setCategory(x => (x === c.category ? '' : c.category))} aria-pressed={category === c.category}
                      className={`px-3 py-1.5 rounded-full border text-sm ${category === c.category ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-700 hover:bg-ink-50'}`}>
                      {c.category} <span className="tabular-nums text-ink-500">{fmtMoney(c.amount, t.currency)}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {items.length > 0 ? <ul className="card divide-y divide-ink-100">{items.map(i => row(i))}</ul>
              : <p className="card px-4 py-10 text-center text-sm text-ink-500" data-testid="expense-empty">Bu ay gider girilmemiş.</p>}
            {data.uncategorized.length > 0 && (
              <section className="space-y-2" data-testid="expense-uncategorized">
                <h2 className="section-title">Kategorisi olmayan kasa çıkışları</h2>
                <p className="text-sm text-ink-500">Gider toplamına girmez. Masrafsa kategori verin; tutar kasadan ikinci kez düşmez.</p>
                <ul className="card divide-y divide-ink-100">{data.uncategorized.map(i => row(i, true))}</ul>
              </section>
            )}
          </>
        )}
      </div>
      {modal && <ExpenseModal expense={modal.expense} categories={data?.categories} onClose={() => setModal(null)} onSaved={() => void load()} />}
      <Modal isOpen={!!remove} onClose={() => setRemove(null)} title="Gider silinsin mi?">
        <p className="text-sm text-ink-600">{remove?.category} · {remove && fmtMoney(remove.amount, remove.currency)}. Tutar {remove?.account.name} bakiyesine geri eklenir.</p>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => setRemove(null)} className="px-4 py-2 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          <button onClick={() => void del()} disabled={busy} data-testid="expense-delete-ok" className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50">Sil</button>
        </div>
      </Modal>
    </AppShell>
  );
}
