// Geciken alacaklar: saf hesap ve hatırlatma metni (web ve mobil ortak). Veri: lib/overdue-data.ts
import { openDebts, type Debit } from './reports/allocation';

export type OpenDoc = {
  id: string; kind: 'invoice' | 'debit'; no: string; date: string; dueDate: string | null;
  total: number; remaining: number;
  /** Vadesi geçen gün (vade günü 0, gelmemişse eksi); vadesi yoksa null */
  lateDays: number | null;
  /** Belge tarihinden bu yana gün */
  openDays: number;
};
export type OverdueCustomer = {
  id: string; name: string; phone: string | null; currency: string; balance: number;
  overdue: number; oldestLate: number;
  /** Vadesi girilmemiş açık borç: gecikmiş sayılmaz */
  noDue: number; oldestOpen: number;
  docs: OpenDoc[];
};
export type OverdueReport = {
  totals: Array<{ currency: string; overdue: number; noDue: number; balance: number }>;
  customers: OverdueCustomer[];
};

const DAY = 86_400_000;
const TR = 3 * 3_600_000;
/** İstanbul takvim günü farkı (saat önemsiz) */
export const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() + TR) / DAY) - Math.floor((from.getTime() + TR) / DAY);
const sum = (docs: OpenDoc[]) => docs.reduce((s, d) => s + Math.round(d.remaining * 100), 0) / 100;

/** Borç fişindeki vade ("Vade:2026-05-01 | not") */
export function noteDueDate(notes: string | null | undefined): Date | null {
  const m = /^Vade:(\d{4}-\d{2}-\d{2})(?=\s|\||$)/.exec(notes ?? '');
  const d = m ? new Date(`${m[1]}T00:00:00+03:00`) : null;
  return d && Number.isFinite(d.getTime()) ? d : null;
}

type Party = { id: string; name: string; phone: string | null; currency: string };
export type DebitIn = Debit & { kind: OpenDoc['kind']; no: string };

/** Bir müşterinin açık borçları; borcu yoksa null */
export function overdueOf(party: Party, debits: DebitIn[], balance: number, now = new Date()): OverdueCustomer | null {
  const docs = openDebts(debits, balance).map((d): OpenDoc => ({
    id: d.id, kind: d.kind, no: d.no, date: d.date.toISOString(), dueDate: d.dueDate?.toISOString() ?? null,
    total: Math.round(d.amount * 100) / 100, remaining: d.remaining,
    lateDays: d.dueDate ? daysBetween(d.dueDate, now) : null, openDays: Math.max(0, daysBetween(d.date, now)),
  }));
  if (!docs.length) return null;
  const late = docs.filter(d => (d.lateDays ?? 0) > 0), noDue = docs.filter(d => d.lateDays === null);
  return {
    ...party, balance,
    overdue: sum(late), oldestLate: Math.max(0, ...late.map(d => d.lateDays!)),
    noDue: sum(noDue), oldestOpen: Math.max(0, ...noDue.map(d => d.openDays)),
    docs,
  };
}

/** Döviz başına toplamlar; dövizler birbirine eklenmez */
export function overdueReport(customers: OverdueCustomer[]): OverdueReport {
  const totals = new Map<string, { overdue: number; noDue: number; balance: number }>();
  for (const c of customers) {
    const t = totals.get(c.currency) ?? { overdue: 0, noDue: 0, balance: 0 };
    for (const k of ['overdue', 'noDue', 'balance'] as const) t[k] = Math.round((t[k] + c[k]) * 100) / 100;
    totals.set(c.currency, t);
  }
  const rank = ['TRY', 'USD', 'EUR'];
  return {
    totals: Array.from(totals, ([currency, t]) => ({ currency, ...t })).sort((a, b) => rank.indexOf(a.currency) - rank.indexOf(b.currency)),
    customers: [...customers].sort((a, b) => b.oldestLate - a.oldestLate || b.oldestOpen - a.oldestOpen || a.name.localeCompare(b.name, 'tr')),
  };
}

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** WhatsApp hatırlatma metni; gönderilmeden önce kullanıcı düzenleyebilir */
export function reminderText(c: Pick<OverdueCustomer, 'name' | 'currency' | 'overdue' | 'oldestLate' | 'noDue'>, url?: string | null) {
  const what = c.overdue > 0
    ? `vadesi geçmiş ${fmt(c.overdue)} ${c.currency} ödeme görünüyor (${c.oldestLate} gün).`
    : `${fmt(c.noDue)} ${c.currency} açık tutar görünüyor.`;
  return [`Sayın ${c.name}, hesabınızda ${what}`, url ? `Hesap ekstreniz: ${url}` : '', 'Ödemeyi yaptıysanız bu mesajı dikkate almayın. Teşekkür ederiz.']
    .filter(Boolean).join('\n');
}
