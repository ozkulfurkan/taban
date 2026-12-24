import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs } from '@/lib/tenant';
import { recurringFields, recurringOut } from '@/lib/recurring-run';
import { nextDay } from '@/lib/recurring';
import { parseDateInput, toDateInputValue } from '@/lib/time';

export const dynamic = 'force-dynamic';
const notFound = () => NextResponse.json({ error: 'Kayıt bulunamadı' }, { status: 404 });

async function load(id: string) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return { user: null, row: null };
  return { user, row: await prisma.recurringSale.findFirst({ where: { id, companyId: user.companyId }, include: { customer: { select: { id: true, name: true, currency: true } } } }) };
}
const log = (req: NextRequest, user: any, action: 'UPDATE' | 'DELETE', id: string, detail: string) =>
  logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action, entity: 'RecurringSale', entityId: id, detail, ip: getIp(req) });

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { user, row } = await load(params.id);
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  return row ? NextResponse.json(recurringOut(row)) : notFound();
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const { user, row } = await load(params.id);
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!row) return notFound();
  const body = await req.json().catch(() => ({}));
  const foreign = await rejectForeignRefs(user.companyId, { product: Array.isArray(body.items) ? body.items.map((i: any) => i?.productId) : [] });
  if (foreign) return foreign;
  const f = await recurringFields(user.companyId, row.customerId, body, row);
  if (!f.ok) return NextResponse.json({ error: f.error }, { status: f.status });
  // Form açıkken satış kesildiyse eski tarih geri yazılmaz (aynı ay ikinci kez kesilirdi)
  const r = await prisma.recurringSale.updateMany({ where: { id: row.id, companyId: user.companyId, nextDate: typeof body.loadedDate === 'string' ? parseDateInput(body.loadedDate) ?? row.nextDate : row.nextDate }, data: f.data });
  if (!r.count) return NextResponse.json({ error: 'Bu kayıt siz düzenlerken değişti. Sayfayı yenileyip tekrar deneyin.' }, { status: 409 });
  await log(req, user, 'UPDATE', row.id, `Tekrarlayan satış güncellendi — ${f.data.name}`);
  return NextResponse.json({ id: row.id });
}

// PATCH: { active: true|false } duraklat / sürdür, { skip: "YYYY-MM-DD" } o günün satışını atla
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { user, row } = await load(params.id);
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!row) return notFound();
  const body = await req.json().catch(() => ({}));
  const cur = toDateInputValue(row.nextDate);
  if (typeof body.active === 'boolean') {
    // Sürdürülünce duraklatılan aylar birikmiş satış olarak gelmez: sıradaki gün bugüne ya da sonrasına taşınır
    let d = cur;
    if (body.active && !row.active) for (let i = 0; i < 600 && d < toDateInputValue(); i++) d = nextDay(d, row.everyMonths, row.dayOfMonth);
    await prisma.recurringSale.updateMany({ where: { id: row.id, companyId: user.companyId, nextDate: row.nextDate }, data: { active: body.active, ...(d !== cur ? { nextDate: parseDateInput(d)! } : {}) } });
    await log(req, user, 'UPDATE', row.id, `Tekrarlayan satış ${body.active ? 'sürdürüldü' : 'duraklatıldı'} — ${row.name}`);
  } else if (typeof body.skip === 'string') {
    const r = body.skip === cur ? await prisma.recurringSale.updateMany({
      where: { id: row.id, companyId: user.companyId, nextDate: row.nextDate }, data: { nextDate: parseDateInput(nextDay(cur, row.everyMonths, row.dayOfMonth))!, lastError: null },
    }) : { count: 0 };
    if (!r.count) return NextResponse.json({ error: 'Bu kayıt değişti. Sayfayı yenileyin.' }, { status: 409 });
    await log(req, user, 'UPDATE', row.id, `Tekrarlayan satış atlandı — ${row.name} · ${cur}`);
  } else return NextResponse.json({ error: 'Geçersiz istek' }, { status: 400 });
  return NextResponse.json(recurringOut(await prisma.recurringSale.findUniqueOrThrow({ where: { id: row.id }, include: { customer: { select: { id: true, name: true } } } })));
}

// DELETE: yalnız tekrar kaydı silinir, kesilmiş satışlar durur
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const { user, row } = await load(params.id);
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!row) return notFound();
  await prisma.recurringSale.deleteMany({ where: { id: row.id, companyId: user.companyId } });
  await log(req, user, 'DELETE', row.id, `Tekrarlayan satış silindi — ${row.name}`);
  return NextResponse.json({ ok: true });
}
