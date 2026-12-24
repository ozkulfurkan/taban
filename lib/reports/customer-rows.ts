// Müşteri satış ve kârlılığı raporunun saf kısmı (sunucu ve ekran ortak). Tutarlar TL, KDV'siz, iade düşülmüş.
import { round2 } from '@/lib/money';

export type CustomerLine = { partyId: string; partyName: string; net: number; /** Kalemin bugünkü maliyeti; bilinmiyorsa null */ cost: number | null };
export type CustomerRow = {
  id: string; name: string;
  net: number; share: number; prevNet: number;
  /** Yüzde değişim; önceki dönemde satış yoksa null */
  change: number | null;
  docs: number; prevDocs: number;
  /** Son satış günü (seçilen dönemle sınırlı değil), YYYY-MM-DD */
  lastSale: string | null;
  /** Maliyeti bilinmeyen satış; kâra katılmaz */
  unknown: number;
  /** null: hiçbir satışın maliyeti bilinmiyor */
  profit: number | null; margin: number | null;
};
export type CustomerReport = {
  from: string; to: string; prevFrom: string; prevTo: string;
  total: { net: number; prevNet: number; change: number | null; profit: number; unknown: number; buyers: number; prevBuyers: number };
  rows: CustomerRow[]; rateFallback: boolean;
};
export type CustomerProduct = { key: string; productId: string | null; name: string; unit: string; qty: number; sales: number; cost: number | null; profit: number | null };

const pct = (part: number, whole: number) => Math.round((part / whole) * 1000) / 10;
export const changePct = (now: number, before: number) => (before > 0 ? pct(now - before, before) : null);

type Period = { net: number; docs: number };
export function buildCustomerRows(lines: CustomerLine[], now: Map<string, Period>, before: Map<string, Period & { name: string }>, lastSale: Map<string, string>): CustomerRow[] {
  const acc = new Map<string, { name: string; net: number; known: number; cost: number; hasKnown: boolean }>();
  for (const l of lines) {
    const a = acc.get(l.partyId) ?? { name: l.partyName, net: 0, known: 0, cost: 0, hasKnown: false };
    a.net += l.net;
    if (l.cost !== null) { a.known += l.net; a.cost += l.cost; a.hasKnown = true; }
    acc.set(l.partyId, a);
  }
  before.forEach((b, id) => { if (!acc.has(id)) acc.set(id, { name: b.name, net: 0, known: 0, cost: 0, hasKnown: false }); });
  const total = Array.from(acc.values()).reduce((s, a) => s + a.net, 0);
  return Array.from(acc, ([id, a]): CustomerRow => {
    const net = round2(a.net), known = round2(a.known), cost = round2(a.cost), prev = before.get(id), prevNet = round2(prev?.net ?? 0);
    return {
      id, name: a.name, net, share: total > 0 ? pct(net, total) : 0, prevNet, change: changePct(net, prevNet),
      docs: now.get(id)?.docs ?? 0, prevDocs: prev?.docs ?? 0, lastSale: lastSale.get(id) ?? null,
      unknown: round2(net - known), profit: a.hasKnown ? round2(known - cost) : null, margin: a.hasKnown && known > 0 ? pct(known - cost, known) : null,
    };
  }).sort((a, b) => b.net - a.net || a.name.localeCompare(b.name, 'tr'));
}

export const TABS = [{ key: 'all', label: 'Tümü' }, { key: 'down', label: 'Azalanlar' }, { key: 'lost', label: 'Almayı bırakanlar' }] as const;
export type Tab = (typeof TABS)[number]['key'];
/** Bırakan: önceki dönem aldı, bu dönem hiç satış yok. Azalan: hâlâ alıyor ama daha az. */
export const inTab = (r: CustomerRow, tab: Tab) => {
  const lost = r.prevDocs > 0 && r.docs === 0;
  return tab === 'all' ? r.docs > 0 || r.net !== 0 : tab === 'lost' ? lost : !lost && r.prevNet > 0 && r.net < r.prevNet;
};

export const SORT_LABELS = { net: 'Satışa göre', profit: 'Kâra göre', change: 'En çok azalan', name: 'Ada göre' } as const;
export type CustomerSort = keyof typeof SORT_LABELS;
export function sortRows(rows: CustomerRow[], by: CustomerSort): CustomerRow[] {
  const name = (a: CustomerRow, b: CustomerRow) => a.name.localeCompare(b.name, 'tr');
  return [...rows].sort((a, b) => (by === 'net' ? b.net - a.net : by === 'change' ? (a.net - a.prevNet) - (b.net - b.prevNet)
    : by === 'profit' ? (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || 0 : 0) || name(a, b));
}
