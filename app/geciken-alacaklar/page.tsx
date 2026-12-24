'use client';

// Geciken alacaklar: vadesi geçen satışlar ve ayrı bölümde vadesi girilmemiş açık tutarlar.
// Tahsilatlar en eski borçtan düşülür (lib/reports/allocation.ts); kalanların toplamı müşterinin bakiyesidir.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import Modal from '@/app/components/modal';
import { ChevronDown, Clock, Loader2, MessageCircle, Search } from '@/app/components/icons';
import { reminderText, type OpenDoc, type OverdueCustomer, type OverdueReport } from '@/lib/overdue';
import { matchesText } from '@/lib/search';
import { formatDate } from '@/lib/time';
import { waUrl } from '@/lib/wa';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function OverduePage() {
  const { data: session } = useSession() || {};
  const readOnly = (session?.user as any)?.role === 'VIEWER';
  const [data, setData] = useState<OverdueReport | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [remind, setRemind] = useState<OverdueCustomer | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/overdue');
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Liste yüklenemedi');
      setData(j);
    } catch (e: any) { setError(e.message || 'Liste yüklenemedi'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => (data?.customers ?? []).filter(c => !q.trim() || matchesText(c.name, q.trim())), [data, q]);
  const late = rows.filter(c => c.overdue > 0), noDue = rows.filter(c => c.noDue > 0);

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="page-title flex items-center gap-2"><Clock className="w-6 h-6" /> Geciken Alacaklar</h1>
          <p className="text-ink-500 text-sm">Vadesi geçen satışlar. Tahsilatlar en eski borçtan düşülür.</p>
        </div>

        {error ? (
          <div className="card p-6 text-sm text-red-700 flex flex-wrap items-center gap-3" role="alert">{error}
            <button onClick={() => void load()} className="px-3 py-1.5 border border-ink-200 rounded-lg text-ink-700 hover:bg-ink-50">Yeniden dene</button>
          </div>
        ) : !data ? (
          <p className="card p-6 text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor…</p>
        ) : data.customers.length === 0 ? (
          <p className="card p-6 text-sm text-ink-500" data-testid="overdue-none">Borcu olan müşteriniz yok.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3" data-testid="overdue-totals">
              {data.totals.map(t => (
                <div key={t.currency} className="card px-4 py-3 sm:p-4 grid grid-cols-[1fr_auto] items-center sm:block" data-testid={`overdue-total-${t.currency}`}>
                  <p className="text-xs font-semibold text-ink-500">Geciken</p>
                  <p className={`row-span-2 sm:mt-1 text-xl sm:text-2xl font-semibold tabular-nums ${t.overdue > 0 ? 'text-red-700' : 'text-ink-900'}`}>{fmt(t.overdue)} {t.currency}</p>
                  <p className="sm:mt-1 text-xs text-ink-500">Toplam alacak {fmt(t.balance)} {t.currency}</p>
                </div>
              ))}
            </div>

            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Müşteri ara" aria-label="Müşteri ara" data-testid="overdue-search"
                className="w-full pl-9 px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600 bg-white" />
            </div>

            <List title="Vadesi geçenler" empty="Vadesi geçmiş alacak yok." rows={late} kind="late" onRemind={setRemind} testId="overdue-late" />
            {(noDue.length > 0 || !q) && data.customers.some(c => c.noDue > 0) && (
              <List title="Vadesi girilmemiş açık satışlar" hint="Vade tarihi olmadığı için gecikmiş sayılmaz. Satışı düzenleyip vade girerseniz yukarıda görünür."
                empty="Kayıt yok." rows={[...noDue].sort((a, b) => b.oldestOpen - a.oldestOpen)} kind="nodue" onRemind={setRemind} testId="overdue-nodue" />
            )}
          </>
        )}
      </div>
      {remind && <RemindModal customer={remind} readOnly={readOnly} onClose={() => setRemind(null)} />}
    </AppShell>
  );
}

function List({ title, hint, empty, rows, kind, onRemind, testId }: {
  title: string; hint?: string; empty: string; rows: OverdueCustomer[]; kind: 'late' | 'nodue'; onRemind: (c: OverdueCustomer) => void; testId: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="space-y-2" data-testid={testId}>
      <h2 className="section-title">{title}</h2>
      {hint && <p className="text-sm text-ink-500">{hint}</p>}
      <ul className="card divide-y divide-ink-100 overflow-hidden">
        {rows.length === 0 && <li className="p-4 text-sm text-ink-500">{empty}</li>}
        {rows.map(c => {
          const on = open === c.id;
          return (
            <li key={c.id} data-testid={`overdue-row-${c.id}`}>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <button onClick={() => setOpen(on ? null : c.id)} aria-expanded={on} className="flex items-center gap-3 flex-1 min-w-0 basis-full sm:basis-0 text-left">
                  <ChevronDown className={`w-4 h-4 text-ink-400 shrink-0 transition-transform ${on ? '' : '-rotate-90'}`} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium text-ink-900 truncate">{c.name}</span>
                    <span className={`block text-xs ${kind === 'late' ? 'text-red-700' : 'text-ink-500'}`}>
                      {kind === 'late' ? `En eskisi ${c.oldestLate} gün gecikti` : c.oldestOpen ? `En eskisi ${c.oldestOpen} gündür açık` : 'Bugün açıldı'}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className={`block font-semibold tabular-nums ${kind === 'late' ? 'text-red-700' : 'text-ink-900'}`}>{fmt(kind === 'late' ? c.overdue : c.noDue)} {c.currency}</span>
                    <span className="block text-xs text-ink-500 tabular-nums">Bakiye {fmt(c.balance)}</span>
                  </span>
                </button>
                <button onClick={() => onRemind(c)} data-testid="overdue-remind"
                  className="ml-7 sm:ml-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 text-emerald-800 text-sm font-medium hover:bg-emerald-50 whitespace-nowrap">
                  <MessageCircle className="w-4 h-4" /> WhatsApp&apos;tan hatırlat
                </button>
              </div>
              {on && <Docs c={c} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function when(d: OpenDoc) {
  if (d.lateDays === null) return d.openDays ? `${d.openDays} gündür açık, vade yok` : 'Bugün, vade yok';
  if (d.lateDays > 0) return `${d.lateDays} gün gecikti`;
  return d.lateDays === 0 ? 'Vadesi bugün' : `Vadesine ${-d.lateDays} gün var`;
}

function Docs({ c }: { c: OverdueCustomer }) {
  return (
    <div className="bg-ink-50 px-4 sm:pl-11 py-3 space-y-2" data-testid="overdue-docs">
      <ul className="divide-y divide-ink-200/70">
        {c.docs.map(d => (
          <li key={d.id} className="flex items-start gap-3 py-2 text-sm">
            <span className="flex-1 min-w-0">
              {d.kind === 'invoice' ? <Link href={`/invoices/${d.id}`} className="font-medium text-brand-800 hover:underline">{d.no}</Link> : <span className="font-medium">{d.no}</span>}
              <span className="block text-xs text-ink-500">{formatDate(d.date)}{d.dueDate ? ` · vade ${formatDate(d.dueDate)}` : ''}</span>
              <span className={`block text-xs ${(d.lateDays ?? 0) > 0 ? 'text-red-700 font-medium' : 'text-ink-500'}`}>{when(d)}</span>
            </span>
            <span className="text-right tabular-nums shrink-0">
              <span className="block font-medium">{fmt(d.remaining)} {c.currency}</span>
              {d.remaining !== d.total && <span className="block text-xs text-ink-500">Toplamı {fmt(d.total)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <Link href={`/customers/${c.id}`} className="inline-block text-sm text-brand-700 hover:underline">Müşteri sayfası →</Link>
    </div>
  );
}

/** Hatırlatma metni düzenlenir, gönderme WhatsApp'ta yapılır. Ekstre linki bu pencere açılınca oluşur (görüntüleyicide yalnız varsa eklenir). */
function RemindModal({ customer, readOnly, onClose }: { customer: OverdueCustomer; readOnly: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      let url: string | null = null;
      try {
        const res = readOnly
          ? await fetch(`/api/statement-links?customerId=${encodeURIComponent(customer.id)}`)
          : await fetch('/api/statement-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId: customer.id }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error();
        url = j.link?.url ?? null;
      } catch { if (alive) setNote('Ekstre linki alınamadı; mesaj linksiz hazırlandı.'); }
      if (alive) { setText(reminderText(customer, url)); setBusy(false); }
    })();
    return () => { alive = false; };
  }, [customer, readOnly]);
  return (
    <Modal isOpen onClose={onClose} title="WhatsApp'tan hatırlat">
      <div className="space-y-3" data-testid="remind-modal">
        <p className="text-sm text-ink-600">Mesajı düzenleyebilirsiniz. Gönderme tuşuna WhatsApp&apos;ta siz basarsınız.</p>
        {busy ? <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div> : (
          <textarea value={text} onChange={e => setText(e.target.value)} rows={7} aria-label="Mesaj" data-testid="remind-text"
            className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
        )}
        {note && <p className="text-sm text-amber-800">{note}</p>}
        {!customer.phone && <p className="text-sm text-amber-800">Müşterinin telefonu kayıtlı değil; kişiyi WhatsApp&apos;ta siz seçersiniz.</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
          {!busy && text.trim() && (
            <a href={waUrl(customer.phone, text)} target="_blank" rel="noopener noreferrer" onClick={onClose} data-testid="remind-send"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white">
              <MessageCircle className="w-4 h-4" /> WhatsApp&apos;ı aç
            </a>
          )}
        </div>
      </div>
    </Modal>
  );
}
