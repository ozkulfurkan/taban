import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { hasFullAccess } from '@/lib/access';
import { reminderDueDate } from '@/lib/reminder-day';
import { reminderInclude, reminderOut } from '@/lib/reminders';
import { parseLargeAmount, round2 } from '@/lib/money';

async function load(id: string, companyId: string) {
  return prisma.reminder.findFirst({ where: { id, companyId } });
}

// Tamamlandı / geri al, tarih, not, tutar ve atanan kişi düzenleme
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await load(params.id, user.companyId);
  if (!r) return NextResponse.json({ error: 'Bulunamadı' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: any = {};

  if (body.done !== undefined) data.doneAt = body.done ? new Date() : null;
  if (body.date !== undefined) {
    const d = reminderDueDate(body.date);
    if (!d) return NextResponse.json({ error: 'Tarih geçersiz' }, { status: 400 });
    data.dueDate = d;
    // Tarih değişince yeni gününde yeniden bildirilir
    if (d.getTime() !== r.dueDate.getTime()) data.notifiedAt = null;
  }
  if (body.note !== undefined) {
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    if (!note) return NextResponse.json({ error: 'Not yazın' }, { status: 400 });
    data.note = note;
  }
  if (body.amount !== undefined) {
    if (body.amount === null || body.amount === '') data.amount = null;
    else {
      const n = parseLargeAmount(body.amount);
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: 'Tutar geçersiz' }, { status: 400 });
      data.amount = n > 0 ? round2(n) : null;
    }
  }
  if (body.userId !== undefined && body.userId !== r.userId) {
    const u = await prisma.user.findFirst({ where: { id: String(body.userId), companyId: user.companyId }, select: { id: true } });
    if (!u) return NextResponse.json({ error: 'Kullanıcı bulunamadı' }, { status: 400 });
    data.userId = u.id;
    data.notifiedAt = null;
  }

  const row = await prisma.reminder.update({ where: { id: r.id }, data, include: reminderInclude });
  return NextResponse.json(reminderOut(row));
}

// Silme: hatırlatıcıyı giren kişi ya da firma sahibi/yönetici
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await load(params.id, user.companyId);
  if (!r) return NextResponse.json({ error: 'Bulunamadı' }, { status: 404 });
  if (r.createdById !== user.id && !hasFullAccess(user)) return NextResponse.json({ error: 'Yalnız giren kişi ya da yönetici silebilir' }, { status: 403 });
  await prisma.reminder.delete({ where: { id: r.id } });
  return NextResponse.json({ ok: true });
}
