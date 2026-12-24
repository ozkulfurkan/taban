// Gider listesi, kayıt ve düzenleme. Kasa etkisi ödemelerle aynı fonksiyondan geçer (applyPaymentEffects).
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { parseAmount, round2 } from '@/lib/money';
import { applyPaymentEffects } from '@/lib/payment-effects';
import { EXPENSE_CATEGORIES, cleanCategory, expenseTotals, type Expense, type ExpenseList } from '@/lib/expenses';
import { keepTimeOfDay, parseDateEndOfDay, parseDateInput, parseDocDate } from '@/lib/time';

export type Fail = { error: string; status: 400 | 404 | 409 };
const include = { account: { select: { id: true, name: true, currency: true } } } as const;
type Row = Prisma.PaymentGetPayload<{ include: typeof include }>;

/** Tutar hesabın dövizindedir; eski kasa çıkışlarında kayıt dövizi yanlış yazılmış olabilir (hesabınki geçerlidir) */
const shape = (p: Row): Expense => ({
  id: p.id, date: p.date.toISOString(), amount: p.originalAmount ?? p.amount, currency: p.account?.currency ?? p.currency,
  category: p.expenseCategory, notes: p.notes, method: p.method, account: { id: p.account?.id ?? '', name: p.account?.name ?? '' },
});

/** Personel maaş / avans çıkışları personel ekranındadır, gider sayılmaz */
const ledgerPaymentIds = async (companyId: string, ids: string[]) => new Set(ids.length
  ? (await prisma.personnelLedger.findMany({ where: { companyId, paymentId: { in: ids } }, select: { paymentId: true } })).map(l => l.paymentId!) : []);

export async function expenseCategories(companyId: string): Promise<string[]> {
  const used = await prisma.payment.findMany({ where: { companyId, expenseCategory: { not: null } }, distinct: ['expenseCategory'], select: { expenseCategory: true } });
  const own = used.map(u => u.expenseCategory!).filter(c => !(EXPENSE_CATEGORIES as readonly string[]).includes(c)).sort((a, b) => a.localeCompare(b, 'tr'));
  return [...EXPENSE_CATEGORIES, ...own];
}

export async function listExpenses(companyId: string, from: string, to: string): Promise<ExpenseList> {
  const date = { gte: parseDateInput(from)!, lte: parseDateEndOfDay(to)! };
  const base = { companyId, type: 'PAID' as const, customerId: null, supplierId: null, accountId: { not: null }, date };
  const orderBy = [{ date: 'desc' as const }, { createdAt: 'desc' as const }];
  const [rows, loose, categories] = await Promise.all([
    prisma.payment.findMany({ where: { ...base, expenseCategory: { not: null } }, include, orderBy }),
    prisma.payment.findMany({ where: { ...base, expenseCategory: null, method: { notIn: ['Transfer', 'Çek'] } }, include, orderBy }),
    expenseCategories(companyId),
  ]);
  const staff = await ledgerPaymentIds(companyId, loose.map(l => l.id));
  const items = rows.map(shape);
  return { items, uncategorized: loose.filter(l => !staff.has(l.id)).map(shape), totals: expenseTotals(items), categories };
}

type Input = { category: string; amount: number; accountId: string; currency: string; day: string | null; notes: string | null };
async function parse(companyId: string, body: any): Promise<Input | Fail> {
  const category = cleanCategory(body?.category, await expenseCategories(companyId));
  if (!category) return { error: 'Kategori seçin (en çok 40 karakter)', status: 400 };
  const amount = round2(parseAmount(body?.amount));
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Tutar sıfırdan büyük olmalı', status: 400 };
  if (amount > 1_000_000_000) return { error: 'Tutar çok büyük', status: 400 };
  if (typeof body.accountId !== 'string' || !body.accountId) return { error: 'Paranın çıktığı kasa ya da bankayı seçin', status: 400 };
  const account = await prisma.account.findFirst({ where: { id: body.accountId, companyId }, select: { id: true, currency: true } });
  if (!account) return { error: 'Hesap bulunamadı', status: 404 };
  const day = body.date ? String(body.date) : null;
  if (day && !parseDateInput(day)) return { error: 'Tarih geçersiz', status: 400 };
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || null : null;
  return { category, amount, accountId: account.id, currency: account.currency, day, notes };
}

export async function createExpense(companyId: string, body: any): Promise<Expense | Fail> {
  const i = await parse(companyId, body);
  if ('error' in i) return i;
  return prisma.$transaction(async tx => {
    const p = await tx.payment.create({
      data: { companyId, type: 'PAID', accountId: i.accountId, amount: i.amount, currency: i.currency, date: parseDocDate(i.day) ?? new Date(), method: 'Para Çıkışı', notes: i.notes, expenseCategory: i.category },
      include,
    });
    await applyPaymentEffects(tx, companyId, p, 1);
    return shape(p);
  });
}

/** Gideri düzenler ya da kategorisiz kasa çıkışını gider yapar */
export async function updateExpense(companyId: string, id: string, body: any): Promise<Expense | Fail> {
  const found = await prisma.payment.findFirst({ where: { id, companyId } });
  if (!found) return { error: 'Kayıt bulunamadı.', status: 404 };
  if (found.type !== 'PAID' || found.customerId || found.supplierId || !found.accountId || ['Transfer', 'Çek'].includes(found.method)) {
    return { error: 'Yalnız kasadan ya da bankadan yapılan, cariye bağlı olmayan çıkışlar gider olabilir.', status: 409 };
  }
  if ((await ledgerPaymentIds(companyId, [id])).size) return { error: 'Personel ödemesi gider yapılamaz; Personel Takip ekranından düzenleyin.', status: 409 };
  const i = await parse(companyId, body);
  if ('error' in i) return i;
  return prisma.$transaction(async tx => {
    // Aynı anda iki düzenleme kasayı iki kez değiştirmesin: satır kilitlenip son hali okunur
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${id} FOR UPDATE`;
    const old = await tx.payment.findFirst({ where: { id, companyId } });
    if (!old) return { error: 'Kayıt bulunamadı.', status: 404 } as Fail;
    await applyPaymentEffects(tx, companyId, old, -1);
    const p = await tx.payment.update({
      where: { id },
      data: {
        expenseCategory: i.category, amount: i.amount, currency: i.currency, accountId: i.accountId, notes: i.notes,
        originalAmount: null, originalCurrency: null, exchangeRate: null, ...(i.day ? { date: keepTimeOfDay(i.day, old.date) ?? old.date } : {}),
      },
      include,
    });
    await applyPaymentEffects(tx, companyId, p, 1);
    return shape(p);
  });
}
