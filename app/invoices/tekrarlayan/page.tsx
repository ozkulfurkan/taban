'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import DocTabs from '@/app/invoices/doc-tabs';
import MoreMenu from '@/app/components/more-menu';
import { Loader2, Pencil, Plus, Trash2, X, RotateCcw, Check } from '@/app/components/icons';
import { everyLabel, type RecurringState } from '@/lib/recurring';
import { formatDate } from '@/lib/time';

const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATE: Record<RecurringState, { label: string; color: string }> = {
  due: { label: 'Günü geldi', color: 'bg-amber-100 text-amber-800' },
  waiting: { label: 'Sürüyor', color: 'bg-emerald-100 text-emerald-700' },
  paused: { label: 'Duraklatıldı', color: 'bg-ink-100 text-ink-600' },
  ended: { label: 'Bitti', color: 'bg-ink-100 text-ink-600' },
};

export default function RecurringSalesPage() {
  const router = useRouter();
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<{ id: string; text: string } | null>(null);

  const load = useCallback(() => {
    fetch('/api/recurring-sales').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => setItems(d.items)).catch(() => setError('Kayıtlar yüklenemedi. Sayfayı yenileyin.'));
  }, []);
  useEffect(load, [load]);

  // Hızlı çift tıklamada ikinci istek hiç gitmez
  const sending = useRef(false);
  const send = async (r: any, method: string, path = '', body?: unknown) => {
    if (sending.current) return null;
    sending.current = true;
    setBusy(r.id); setError(''); setDone(null);
    try {
      const res = await fetch(`/api/recurring-sales/${r.id}${path}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setError(`${r.name}: ${d.error || 'İşlem yapılamadı'}`);
      load();
      return res.ok ? d : null;
    } catch { setError('Bağlantı kurulamadı, tekrar deneyin'); return null; } finally { sending.current = false; setBusy(''); }
  };
  const run = async (r: any) => {
    const d = await send(r, 'POST', '/run', { date: r.nextDate });
    if (d?.id) setDone({ id: d.id, text: `${d.invoiceNo} · ${money(d.total)} ${d.currency}` });
  };

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title">Tekrarlayan satışlar</h1>
            <p className="text-ink-500 text-sm">Aylık bakım, kira, abonelik gibi düzenli satışlar</p>
          </div>
          <Link href="/invoices/tekrarlayan/new" data-testid="new-recurring" className="flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium shadow-sm text-sm"><Plus className="w-4 h-4" /> Yeni tekrarlayan satış</Link>
        </div>
        <DocTabs active="recurring" />
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        {done && <p role="status" data-testid="recurring-done" className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">Satış oluşturuldu: {done.text}. <Link href={`/invoices/${done.id}`} className="font-medium underline">Satışı aç</Link></p>}
        {!items ? (!error && <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>)
          : !items.length ? <div className="text-center py-16 px-4 bg-white rounded-xl shadow-card border border-ink-200/80 text-sm text-ink-500">Henüz tekrarlayan satış yok. Her ay aynı müşteriye kestiğiniz satışı bir kez kaydedin; günü gelince tek dokunuşla oluşturun.</div>
          : (
            <ul className="space-y-2">
              {items.map(r => {
                const s = STATE[r.state as RecurringState];
                return (
                  <li key={r.id} data-testid="recurring-row" className={`bg-white rounded-xl shadow-card border p-4 flex flex-wrap items-center gap-3 ${r.state === 'due' ? 'border-amber-300' : 'border-ink-200/80'}`}>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-semibold text-ink-800 flex items-center gap-2 flex-wrap">{r.name}<span className={`px-2 py-0.5 rounded-full text-xs font-medium ${s.color}`}>{s.label}</span></p>
                      <p className="text-sm text-ink-600 truncate"><Link href={`/customers/${r.customer.id}`} className="hover:underline">{r.customer.name}</Link></p>
                      <p className="text-xs text-ink-500">{everyLabel(r.everyMonths)}{r.state !== 'ended' ? ` · sıradaki ${formatDate(r.nextDate)}` : ''}{r.endDate ? ` · bitiş ${formatDate(r.endDate)}` : ''} · {r.autoCreate ? 'kendiliğinden oluşur' : 'onayınızla oluşur'}
                        {r.lastInvoiceId && <> · <Link href={`/invoices/${r.lastInvoiceId}`} className="text-brand-700 hover:underline">son satış</Link></>}</p>
                      {r.lastError && <p className="text-xs text-red-700 mt-1">Oluşturulamadı: {r.lastError}</p>}
                    </div>
                    <p className="font-bold text-ink-800 tabular-nums whitespace-nowrap">{money(r.total)} <span className="text-xs font-normal text-ink-500">{r.currency}</span></p>
                    <div className="flex items-stretch gap-2">
                      {r.state === 'due' && <button type="button" onClick={() => run(r)} disabled={!!busy} data-testid="recurring-run"
                        className="flex items-center gap-2 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">{busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Satışı oluştur</button>}
                      <MoreMenu testId="recurring-more" items={[
                        { label: 'Düzenle', icon: Pencil, onClick: () => router.push(`/invoices/tekrarlayan/${r.id}/edit`) },
                        ...(r.state === 'due' ? [{ label: 'Bu seferi atla', icon: X, onClick: () => { if (window.confirm(`${formatDate(r.nextDate)} tarihli satış atlansın mı?`)) void send(r, 'PATCH', '', { skip: r.nextDate }); } }] : []),
                        ...(r.state !== 'ended' ? [{ label: r.active ? 'Duraklat' : 'Sürdür', icon: RotateCcw, onClick: () => void send(r, 'PATCH', '', { active: !r.active }) }] : []),
                        { label: 'Sil', icon: Trash2, danger: true, onClick: () => { if (window.confirm(`"${r.name}" silinsin mi? Oluşturulmuş satışlar silinmez.`)) void send(r, 'DELETE'); } },
                      ]} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </AppShell>
  );
}
