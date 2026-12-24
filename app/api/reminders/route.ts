import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { hasFullAccess } from '@/lib/access';
import { reminderDueDate } from '@/lib/reminder-day';
import { reminderInclude, reminderOut } from '@/lib/reminders';
import { parseLargeAmount, isCurrency, round2 } from '@/lib/money';

// Ödeme hatırlatıcıları. Varsayılan: bana atanmış açık hatırlatıcılar.
// ?all=1 firma sahibi/yönetici için herkesinki; customerId / supplierId ile o carinin açık hatırlatıcıları;
// ?users=1 atanabilecek firma kullanıcıları (ad listesi).
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const sp = req.nextUrl.searchParams;

  if (sp.get('users') === '1') {
    const users = await prisma.user.findMany({ where: { companyId: user.companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
    return NextResponse.json(users);
  }

  const where: any = { companyId: user.companyId, doneAt: null };
  const customerId = sp.get('customerId');
  const supplierId = sp.get('supplierId');
  if (customerId) where.customerId = customerId;
  else if (supplierId) where.supplierId = supplierId;
  else if (!(sp.get('all') === '1' && hasFullAccess(user))) where.userId = user.id;

  const rows = await prisma.reminder.findMany({ where, include: reminderInclude, orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }], take: 300 });
  return NextResponse.json(rows.map(reminderOut));
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));

  const dueDate = reminderDueDate(body.date);
  if (!dueDate) return NextResponse.json({ error: 'Tarih geçersiz' }, { status: 400 });
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
  if (!note) return NextResponse.json({ error: 'Not yazın' }, { status: 400 });

  let amount: number | null = null;
  if (body.amount !== undefined && body.amount !== null && body.amount !== '') {
    const n = parseLargeAmount(body.amount);
    if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'Tutar geçersiz' }, { status: 400 });
    amount = n > 0 ? round2(n) : null;
  }

  // Cari (en fazla biri) aynı firmadan olmalı; para birimi verilmezse carinin dövizi
  let currency: string | null = isCurrency(body.currency) ? body.currency : null;
  const customerId = typeof body.customerId === 'string' && body.customerId ? body.customerId : null;
  const supplierId = !customerId && typeof body.supplierId === 'string' && body.supplierId ? body.supplierId : null;
  if (customerId) {
    const c = await prisma.customer.findFirst({ where: { id: customerId, companyId: user.companyId }, select: { currency: true } });
    if (!c) return NextResponse.json({ error: 'Müşteri bulunamadı' }, { status: 404 });
    currency ??= c.currency || 'TRY';
  }
  if (supplierId) {
    const s = await prisma.supplier.findFirst({ where: { id: supplierId, companyId: user.companyId }, select: { currency: true } });
    if (!s) return NextResponse.json({ error: 'Tedarikçi bulunamadı' }, { status: 404 });
    currency ??= s.currency || 'TRY';
  }

  // Bildirimi alacak kişi: varsayılan giren kişi; başkası seçildiyse aynı firmadan olmalı
  let userId: string = user.id;
  if (typeof body.userId === 'string' && body.userId && body.userId !== user.id) {
    const u = await prisma.user.findFirst({ where: { id: body.userId, companyId: user.companyId }, select: { id: true } });
    if (!u) return NextResponse.json({ error: 'Kullanıcı bulunamadı' }, { status: 400 });
    userId = u.id;
  }

  const row = await prisma.reminder.create({
    data: {
      companyId: user.companyId, userId, createdById: user.id, createdByName: user.name ?? null,
      customerId, supplierId, dueDate, amount, currency: amount ? (currency ?? 'TRY') : currency, note,
    },
    include: reminderInclude,
  });
  return NextResponse.json(reminderOut(row));
}
