// Ekstre linkinin sade açılış sayfası: aynı ekstre satırları (lib/statement-rows) türüne göre bölümlere ayrılır.
// Tutar ve yön hesabı burada yapılmaz; ayrıntılı ekstreyle aynı kayıtlar, en yenisi üstte.
import { hareketGroup } from './statement-colors';
import { buildCustomerRows, buildSupplierRows, type StatementRow } from './statement-rows';
import type { TotalRow } from './doc-totals-rows';

export type SimpleEntry = {
  id: string;
  date: string;
  /** Belge no, ödeme şekli ya da fiş türü */
  label: string;
  note?: string;
  amount: number;
  currency: string;
  /** Asıl ödenen döviz farklıysa hesaba geçen karşılığı */
  counted?: number;
  /** Diğer hareketler: bakiyeyi azaltan kayıt */
  minus?: boolean;
  items: StatementRow[];
  totals: TotalRow[];
};
export type SimpleSection = { key: 'sales' | 'returns' | 'payments' | 'other'; title: string; empty?: string; entries: SimpleEntry[] };

export function simpleSections(data: any): SimpleSection[] {
  const customer = data.kind === 'customer';
  const cur: string = data.party?.currency || 'TRY';
  const { rows } = customer ? buildCustomerRows(data) : buildSupplierRows(data);
  const byId = new Map<string, any>();
  for (const d of [...(data.invoices || []), ...(data.purchases || []), ...(data.payments || [])]) byId.set(d.id, d);
  for (const c of data.cekler || []) byId.set(`cek-${c.id}`, c);

  const items = new Map<string, StatementRow[]>();
  const lists: Record<SimpleSection['key'], SimpleEntry[]> = { sales: [], returns: [], payments: [], other: [] };
  for (const r of rows) {
    if (r.isSubRow) {
      if (r.parentId) items.set(r.parentId, [...(items.get(r.parentId) ?? []), r]);
      continue;
    }
    const src = byId.get(r.id) ?? {};
    const group = hareketGroup(r.hareket);
    const entry: SimpleEntry = { id: r.id, date: r.date, label: r.belgeNo || '', amount: r.borc || r.alacak, currency: cur, items: [], totals: src.totals ?? [] };
    if (group === 'satis' || group === 'alis') lists.sales.push(entry);
    else if (group === 'iade') lists.returns.push({ ...entry, label: r.belgeNo || src.method || 'İade' });
    else if (r.hareket === 'Çek') {
      const foreign = src.customerAmount != null && src.currency !== cur;
      lists.payments.push({
        ...entry, label: r.belgeNo ? `Çek · ${r.belgeNo}` : 'Çek', note: r.dueDate,
        ...(foreign ? { amount: src.tutar, currency: src.currency, counted: r.alacak } : {}),
      });
    } else if (group === 'tahsilat' || group === 'odeme') {
      const foreign = src.originalAmount > 0 && src.originalCurrency && src.originalCurrency !== cur;
      lists.payments.push({
        ...entry, label: src.method || r.hareket,
        ...(foreign ? { amount: src.originalAmount, currency: src.originalCurrency, counted: r.alacak } : {}),
      });
    } else lists.other.push({ ...entry, label: r.hareket, note: r.aciklama || undefined, minus: r.alacak > 0 });
  }
  for (const e of [...lists.sales, ...lists.returns]) e.items = items.get(e.id) ?? [];

  const sections: SimpleSection[] = [
    { key: 'sales', title: customer ? 'Önceki satışlar' : 'Önceki alışlar', empty: customer ? 'Henüz satış yok' : 'Henüz alış yok', entries: lists.sales },
    { key: 'returns', title: 'İadeler', entries: lists.returns },
    { key: 'payments', title: 'Önceki ödemeler', empty: 'Henüz ödeme yok', entries: lists.payments },
    { key: 'other', title: 'Diğer hareketler', entries: lists.other },
  ];
  // Satırlar eskiden yeniye gelir; en yeni üstte gösterilir
  return sections.filter(s => s.empty || s.entries.length).map(s => ({ ...s, entries: [...s.entries].reverse() }));
}

/** Bakiyenin yönü, linki açan kişinin gözünden */
export function balanceNote(kind: 'customer' | 'supplier', balance: number): string {
  if (Math.abs(balance) < 0.005) return 'Hesap kapalı';
  return (kind === 'customer') === (balance > 0) ? 'Firmaya borcunuz' : 'Firmadan alacağınız';
}
