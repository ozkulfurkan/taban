import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import type { Prisma } from '@prisma/client';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { duplicateGuarded } from '@/lib/request-dedup';
import { logAction, getIp } from '@/lib/audit-logger';
import { parseDateEndOfDay, parseDateInput, parseDocDate } from '@/lib/time';
import { rejectForeignRefs } from '@/lib/tenant';
import { ReceiptError, createReceipt } from '@/lib/receipts';

const TYPES = ['TAHSILAT', 'TEDIYE', 'CEK_IADE'] as const;
type T = (typeof TYPES)[number];
const ids = (v: unknown) => (Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string'))) : []);

// Makbuz listesi: tür, cari, tarih aralığı, iptal durumu; ya da bir ödeme / çeke bağlı makbuzlar
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'No company' }, { status: 400 });
  const sp = req.nextUrl.searchParams;
  const where: Prisma.ReceiptWhereInput = { companyId: user.companyId };
  const type = sp.get('type');
  if (type && (TYPES as readonly string[]).includes(type)) where.type = type as T;
  if (sp.get('customerId')) where.customerId = sp.get('customerId');
  if (sp.get('supplierId')) where.supplierId = sp.get('supplierId');
  if (sp.get('status') === 'active') where.cancelledAt = null;
  if (sp.get('status') === 'cancelled') where.cancelledAt = { not: null };
  const from = parseDateInput(sp.get('from')), to = parseDateEndOfDay(sp.get('to'));
  if (from || to) where.date = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  const q = sp.get('q')?.trim();
  if (q) where.OR = [{ no: { contains: q, mode: 'insensitive' } }, { customer: { name: { contains: q, mode: 'insensitive' } } }, { supplier: { name: { contains: q, mode: 'insensitive' } } }];
  // Cari sayfasındaki rozetler: bu kayıtlara bağlı aktif makbuzlar
  const refPayments = sp.get('paymentIds')?.split(',').filter(Boolean) ?? [];
  const refCeks = sp.get('cekIds')?.split(',').filter(Boolean) ?? [];
  if (refPayments.length || refCeks.length) {
    where.cancelledAt = null;
    where.AND = [{ OR: [...(refPayments.length ? [{ paymentIds: { hasSome: refPayments } }] : []), ...(refCeks.length ? [{ cekIds: { hasSome: refCeks } }] : [])] }];
  }
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const take = Math.min(200, Math.max(1, Number(sp.get('limit')) || 50));
  const [receipts, total] = await Promise.all([
    prisma.receipt.findMany({
      where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * take, take,
      include: { customer: { select: { id: true, name: true } }, supplier: { select: { id: true, name: true } } },
    }),
    prisma.receipt.count({ where }),
  ]);
  return NextResponse.json({ receipts, total, page, pages: Math.max(1, Math.ceil(total / take)) });
}

// Makbuz kes: { type: TAHSILAT | TEDIYE, customerId | supplierId, paymentIds[], cekIds[], date, notes }
// Çek iade makbuzu çek iadesi işlemiyle birlikte kesilir (/api/cek/bulk, action: return).
async function create(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'No company' }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const type = body.type as T;
  if (type !== 'TAHSILAT' && type !== 'TEDIYE') return NextResponse.json({ error: 'Geçersiz makbuz türü' }, { status: 400 });
  const customerId = type === 'TAHSILAT' ? (typeof body.customerId === 'string' ? body.customerId : null) : null;
  const supplierId = type === 'TEDIYE' ? (typeof body.supplierId === 'string' ? body.supplierId : null) : null;
  const foreign = await rejectForeignRefs(user.companyId, { customer: customerId, supplier: supplierId });
  if (foreign) return foreign;
  try {
    const receipt = await prisma.$transaction(tx => createReceipt(tx, {
      companyId: user.companyId, user, type, customerId, supplierId,
      paymentIds: ids(body.paymentIds), cekIds: ids(body.cekIds),
      date: parseDocDate(body.date) ?? new Date(),
      notes: typeof body.notes === 'string' ? body.notes : null,
    }), { timeout: 20_000 });
    await logAction({
      companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Receipt', entityId: receipt.id,
      detail: `Makbuz kesildi — ${receipt.no} ${receipt.total} ${receipt.currency}`,
      meta: { no: receipt.no, type, paymentIds: receipt.paymentIds, cekIds: receipt.cekIds }, ip: getIp(req),
    });
    return NextResponse.json(receipt, { status: 201 });
  } catch (e) {
    if (e instanceof ReceiptError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export const POST = duplicateGuarded('receipt', create);
