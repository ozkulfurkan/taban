'use client';

// Ödeme hatırlatıcıları (web): ekleme/düzenleme penceresi, ana sayfa widget'ı ve cari detay kartı.
// "Şu gün ödeyeceğim" sözü bir güne bağlanır; o gün TR 10:00'da atanan kişiye bildirim gider (lib/reminders.ts).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import Modal from '@/app/components/modal';
import Picker from '@/app/components/search-picker';
import { Bell, Check, Pencil, Plus, Trash2, Loader2 } from '@/app/components/icons';
import { reminderBucket, reminderDayKey, reminderDayLabel, type ReminderBucket } from '@/lib/reminder-day';
import type { ReminderOut } from '@/lib/reminders';

type Party = { kind: 'customer' | 'supplier'; id: string; name: string; currency?: string | null };

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inputCls = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white';

function tomorrowKey() {
  return reminderDayKey(new Date(Date.now() + 86_400_000));
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'İşlem yapılamadı');
  return data;
}

/** Hatırlatıcı ekleme / düzenleme penceresi. Cari verilmezse isteğe bağlı müşteri seçilir. */
export function ReminderModal({ open, onClose, onSaved, party, reminder }: {
  open: boolean; onClose: () => void; onSaved: () => void; party?: Party; reminder?: ReminderOut | null;
}) {
  const { data: session } = useSession() || {};
  const me = (session?.user as any)?.id as string | undefined;
  const [date, setDate] = useState(tomorrowKey());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [userId, setUserId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [users, setUsers] = useState<{ id: string; name: string | null }[]>([]);
  const [customers, setCustomers] = useState<{ id: string; name: string; currency?: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setDate(reminder ? reminderDayKey(reminder.dueDate) : tomorrowKey());
    setAmount(reminder?.amount ? String(reminder.amount).replace('.', ',') : '');
    setNote(reminder?.note ?? (party?.kind === 'customer' ? 'Ödeme sözü' : ''));
    setUserId(reminder?.userId ?? me ?? '');
    setCustomerId('');
    fetch('/api/reminders?users=1').then(r => r.json()).then(d => setUsers(Array.isArray(d) ? d : [])).catch(() => {});
    if (!party && !reminder) fetch('/api/customers?minimal=true').then(r => r.json()).then(d => setCustomers(Array.isArray(d) ? d : [])).catch(() => {});
  }, [open, reminder, party, me]);

  const currency = party?.currency || reminder?.currency || 'TRY';
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { date, amount: amount.trim() || null, note, userId: userId || undefined };
      if (reminder) await send(`/api/reminders/${reminder.id}`, 'PATCH', body);
      else await send('/api/reminders', 'POST', {
        ...body,
        ...(party?.kind === 'customer' ? { customerId: party.id } : party?.kind === 'supplier' ? { supplierId: party.id } : customerId ? { customerId } : {}),
      });
      onSaved();
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally { setSaving(false); }
  };

  const partyName = party?.name ?? reminder?.partyName;
  return (
    <Modal isOpen={open} onClose={onClose} title={reminder ? 'Hatırlatıcıyı düzenle' : 'Hatırlatıcı ekle'}>
      <div className="space-y-4" data-testid="reminder-modal">
        {partyName ? (
          <p className="text-sm text-ink-600">Cari: <b className="text-ink-800">{partyName}</b></p>
        ) : !reminder && (
          <div>
            <label className="block text-xs font-medium text-ink-600 mb-1">Müşteri (isteğe bağlı)</label>
            <Picker items={customers.map(c => ({ id: c.id, label: c.name }))} value={customerId} onChange={setCustomerId}
              tid="reminder-customer" placeholder="Müşteri adı yazın…" empty="Bu adla müşteri yok." />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink-600 mb-1" htmlFor="reminder-date">Tarih</label>
            <input id="reminder-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} data-testid="reminder-date" />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-600 mb-1" htmlFor="reminder-amount">Tutar ({currency}, isteğe bağlı)</label>
            <input id="reminder-amount" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="ör. 12.500" className={inputCls} data-testid="reminder-amount" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-ink-600 mb-1" htmlFor="reminder-note">Not</label>
          <textarea id="reminder-note" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="ör. Pazartesi havale yapacağını söyledi"
            className={`${inputCls} resize-none`} data-testid="reminder-note" />
        </div>
        {users.length > 1 && (
          <div>
            <label className="block text-xs font-medium text-ink-600 mb-1" htmlFor="reminder-user">Bildirim kime gitsin</label>
            <select id="reminder-user" value={userId} onChange={e => setUserId(e.target.value)} className={inputCls} data-testid="reminder-user">
              {users.map(u => <option key={u.id} value={u.id}>{u.name || 'Kullanıcı'}{u.id === me ? ' (ben)' : ''}</option>)}
            </select>
          </div>
        )}
        <p className="text-xs text-ink-500">O gün saat 10:00&apos;da bildirim gelir; ana sayfada da görünür.</p>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-ink-200 text-sm">Vazgeç</button>
          <button type="button" onClick={save} disabled={saving || !date || !note.trim()} data-testid="reminder-save"
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-sm font-semibold disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Kaydet
          </button>
        </div>
      </div>
    </Modal>
  );
}

function useReminders(query: string) {
  const [list, setList] = useState<ReminderOut[] | null>(null);
  const load = useCallback(() => {
    fetch(`/api/reminders${query}`).then(r => r.json()).then(d => setList(Array.isArray(d) ? d : [])).catch(() => setList([]));
  }, [query]);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}

const BUCKET_LABEL: Record<ReminderBucket, string> = { overdue: 'Geciken', today: 'Bugün', week: 'Önümüzdeki 7 gün', later: 'Daha sonra' };
const BUCKET_CLS: Record<ReminderBucket, string> = { overdue: 'text-red-700', today: 'text-amber-700', week: 'text-ink-500', later: 'text-ink-400' };

function ReminderRow({ r, showParty, showUser, onDone, onEdit, onDelete }: {
  r: ReminderOut; showParty: boolean; showUser: boolean; onDone: () => void; onEdit: () => void; onDelete?: () => void;
}) {
  const b = reminderBucket(r.dueDate);
  const href = r.customerId ? `/customers/${r.customerId}` : r.supplierId ? `/suppliers/${r.supplierId}` : null;
  return (
    <li className="flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1.5 px-4 py-2.5" data-testid="reminder-row" data-bucket={b}>
      <span className={`text-xs font-semibold tabular-nums w-[74px] flex-shrink-0 pt-0.5 ${BUCKET_CLS[b]}`}>{b === 'today' ? 'Bugün' : reminderDayLabel(r.dueDate)}</span>
      <div className="min-w-0 flex-1">
        {showParty && r.partyName && (href ? <Link href={href} className="font-medium text-ink-800 hover:underline">{r.partyName}</Link> : <span className="font-medium text-ink-800">{r.partyName}</span>)}
        <p className="text-sm text-ink-700 break-words">{r.note}</p>
        {(r.amount || (showUser && r.userName)) && (
          <p className="text-xs text-ink-500">
            {r.amount ? <b className="text-ink-700">{fmt(r.amount)} {r.currency || 'TRY'}</b> : null}
            {r.amount && showUser && r.userName ? ' · ' : ''}{showUser && r.userName ? r.userName : ''}
          </p>
        )}
      </div>
      {/* Telefonda eylemler metnin altına iner, metin daralmasın */}
      <div className="flex items-center gap-1 flex-shrink-0 w-full sm:w-auto justify-end">
        <button type="button" onClick={onEdit} aria-label="Düzenle" className="p-1.5 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-ink-100"><Pencil className="w-3.5 h-3.5" /></button>
        {onDelete && <button type="button" onClick={onDelete} aria-label="Sil" className="p-1.5 rounded-lg text-ink-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>}
        <button type="button" onClick={onDone} data-testid="reminder-done"
          className="flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100">
          <Check className="w-3.5 h-3.5" /> Tamamlandı
        </button>
      </div>
    </li>
  );
}

function useActions(load: () => void) {
  const { data: session } = useSession() || {};
  const user = session?.user as any;
  const manager = user?.role === 'ADMIN' || user?.role === 'COMPANY_OWNER';
  const done = async (r: ReminderOut) => { try { await send(`/api/reminders/${r.id}`, 'PATCH', { done: true }); } catch (e: any) { alert(e.message); } load(); };
  const remove = async (r: ReminderOut) => {
    if (!window.confirm('Hatırlatıcı silinsin mi?')) return;
    try { await send(`/api/reminders/${r.id}`, 'DELETE'); } catch (e: any) { alert(e.message); }
    load();
  };
  const canDelete = (r: ReminderOut) => manager || r.createdById === user?.id;
  return { manager, done, remove, canDelete, userId: user?.id as string | undefined };
}

/** Ana sayfa widget'ı: geciken / bugün / önümüzdeki 7 gün. Yönetici "Tümü"nü görebilir. */
export function RemindersWidget() {
  const [all, setAll] = useState(false);
  const { list, load } = useReminders(all ? '?all=1' : '');
  const { manager, done, remove, canDelete } = useActions(load);
  const [modal, setModal] = useState<{ reminder?: ReminderOut } | null>(null);
  const groups = useMemo(() => {
    const g: Record<ReminderBucket, ReminderOut[]> = { overdue: [], today: [], week: [], later: [] };
    for (const r of list ?? []) g[reminderBucket(r.dueDate)].push(r);
    return g;
  }, [list]);
  const shown: ReminderBucket[] = ['overdue', 'today', 'week'];
  const later = groups.later.length;

  return (
    <div data-testid="reminders-widget">
      <div className="flex items-center gap-2 px-4 pt-3 flex-wrap">
        {manager && (
          <div className="inline-flex rounded-lg border border-ink-200 p-0.5 text-xs" role="group" aria-label="Kimin hatırlatıcıları">
            <button type="button" onClick={() => setAll(false)} className={`px-2.5 py-1 rounded-md ${!all ? 'bg-brand-700 text-white' : 'text-ink-600'}`}>Benimkiler</button>
            <button type="button" onClick={() => setAll(true)} data-testid="reminders-all" className={`px-2.5 py-1 rounded-md ${all ? 'bg-brand-700 text-white' : 'text-ink-600'}`}>Tümü</button>
          </div>
        )}
        <span className="flex-1" />
        <button type="button" onClick={() => setModal({})} data-testid="reminder-add"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 border border-brand-200 text-brand-800 text-xs font-semibold hover:bg-brand-100">
          <Plus className="w-3.5 h-3.5" /> Hatırlatıcı
        </button>
      </div>
      {list === null ? (
        <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-ink-300" /></div>
      ) : shown.every(b => !groups[b].length) ? (
        <p className="px-4 py-5 text-sm text-ink-500">
          Önümüzdeki 7 gün için hatırlatıcı yok.{later ? ` Daha sonrası için ${later} hatırlatıcı var.` : ''} Müşteri &ldquo;şu gün ödeyeceğim&rdquo; dediğinde buradan ya da müşteri sayfasından ekleyebilirsiniz.
        </p>
      ) : (
        <div className="pb-2">
          {shown.filter(b => groups[b].length).map(b => (
            <div key={b}>
              <p className={`px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide ${BUCKET_CLS[b]}`}>{BUCKET_LABEL[b]} ({groups[b].length})</p>
              <ul className="divide-y divide-ink-100">
                {groups[b].map(r => (
                  <ReminderRow key={r.id} r={r} showParty showUser={all} onDone={() => done(r)} onEdit={() => setModal({ reminder: r })}
                    onDelete={canDelete(r) ? () => remove(r) : undefined} />
                ))}
              </ul>
            </div>
          ))}
          {later > 0 && <p className="px-4 pt-2 text-xs text-ink-400">+{later} hatırlatıcı daha sonra</p>}
        </div>
      )}
      <ReminderModal open={!!modal} onClose={() => setModal(null)} onSaved={load} reminder={modal?.reminder} />
    </div>
  );
}

/** Cari detayındaki kart: açık hatırlatıcılar ve "Hatırlatıcı ekle" */
export function PartyReminders({ party }: { party: Party }) {
  const { list, load } = useReminders(`?${party.kind === 'customer' ? 'customerId' : 'supplierId'}=${encodeURIComponent(party.id)}`);
  const { done, remove, canDelete } = useActions(load);
  const [modal, setModal] = useState<{ reminder?: ReminderOut } | null>(null);
  return (
    <section className="bg-white rounded-xl border border-ink-200/80 shadow-card" data-testid="party-reminders">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-100">
        <Bell className="w-4 h-4 text-ink-500" />
        <h2 className="font-semibold text-ink-900 text-sm flex-1">Hatırlatıcılar{list?.length ? ` (${list.length})` : ''}</h2>
        <button type="button" onClick={() => setModal({})} data-testid="party-reminder-add"
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-50 border border-brand-200 text-brand-800 text-xs font-semibold hover:bg-brand-100">
          <Plus className="w-3.5 h-3.5" /> Hatırlatıcı ekle
        </button>
      </div>
      {list && list.length > 0 ? (
        <ul className="divide-y divide-ink-100">
          {list.map(r => (
            <ReminderRow key={r.id} r={r} showParty={false} showUser onDone={() => done(r)} onEdit={() => setModal({ reminder: r })}
              onDelete={canDelete(r) ? () => remove(r) : undefined} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-2.5 text-xs text-ink-500">Ödeme sözü ya da arama günü için hatırlatıcı ekleyin; o gün bildirim gelir.</p>
      )}
      <ReminderModal open={!!modal} onClose={() => setModal(null)} onSaved={load} party={party} reminder={modal?.reminder} />
    </section>
  );
}
