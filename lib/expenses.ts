// Giderler: carisi olmayan kasa / banka çıkışı (Payment, type PAID) + kategori. Ayrı tablo yoktur; kasa bakiyesi,
// hesap ekstresi ve silme ödeme koduyla ortaktır. Saf modül: web, sunucu ve mobil.
export const EXPENSE_CATEGORIES = ['Kira', 'Elektrik', 'Su', 'Doğalgaz', 'Yakıt', 'Yemek', 'Nakliye', 'Vergi/SGK', 'Bakım', 'Diğer'] as const;
export const MAX_CATEGORY = 40;

export type Expense = {
  id: string; date: string; amount: number; currency: string; category: string | null; notes: string | null; method: string;
  account: { id: string; name: string };
};
export type ExpenseList = {
  items: Expense[];
  /** Kategorisi girilmemiş kasa çıkışları (gider toplamına girmez) */
  uncategorized: Expense[];
  totals: Array<{ currency: string; amount: number; categories: Array<{ category: string; amount: number }> }>;
  /** Hazır kategoriler ve firmanın daha önce yazdıkları */
  categories: string[];
};

/** Boşlukları toplar; hazır kategori farklı harfle yazıldıysa hazır olanı döner. Geçersizse null */
export function cleanCategory(v: unknown, known: readonly string[] = EXPENSE_CATEGORIES): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t || t.length > MAX_CATEGORY) return null;
  const low = t.toLocaleLowerCase('tr');
  return known.find(k => k.toLocaleLowerCase('tr') === low) ?? t;
}

export function expenseTotals(items: Array<Pick<Expense, 'amount' | 'currency' | 'category'>>): ExpenseList['totals'] {
  const by = new Map<string, Map<string, number>>();
  for (const i of items) {
    const m = by.get(i.currency) ?? new Map<string, number>();
    const c = i.category ?? 'Diğer';
    m.set(c, (m.get(c) ?? 0) + i.amount);
    by.set(i.currency, m);
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return Array.from(by, ([currency, m]) => ({
    currency, amount: r(Array.from(m.values()).reduce((s, x) => s + x, 0)),
    categories: Array.from(m, ([category, amount]) => ({ category, amount: r(amount) })).sort((a, b) => b.amount - a.amount),
  })).sort((a, b) => (a.currency === 'TRY' ? -1 : b.currency === 'TRY' ? 1 : a.currency.localeCompare(b.currency)));
}
