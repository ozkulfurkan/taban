export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { sampleInclude, updateSample, staffUser } from '@/lib/samples';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const s = await prisma.sample.findFirst({ where: { id: params.id, companyId: user.companyId }, include: sampleInclude });
  if (!s) return NextResponse.json({ error: 'Numune bulunamadı' }, { status: 404 });
  return NextResponse.json(s);
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await updateSample(user, params.id, await req.json().catch(() => ({})));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r.sample);
}

// Silme: yalnız gönderilmemiş (stok/fatura hareketi olmayan) numune
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const s = await prisma.sample.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true, no: true, stockDeducted: true, invoiceId: true } });
  if (!s) return NextResponse.json({ error: 'Numune bulunamadı' }, { status: 404 });
  if (s.stockDeducted || s.invoiceId) {
    return NextResponse.json({ error: 'Stoktan düşülmüş ya da faturası olan numune silinemez; önce iptal edin ya da geri geldi işaretleyin' }, { status: 409 });
  }
  await prisma.sample.delete({ where: { id: s.id } });
  await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'Sample', entityId: s.id, detail: `Numune silindi — ${s.no}`, ip: getIp(req) });
  return NextResponse.json({ ok: true });
}
