import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const body = await req.json();
  const account = await prisma.account.updateMany({
    where: { id: params.id, companyId: user.companyId },
    // Yalnız gönderilen alanlar güncellenir; bakiye gönderilmezse ya da sayı değilse dokunulmaz (eskiden NaN → 500)
    data: {
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      ...(typeof body.currency === 'string' && ['TRY', 'USD', 'EUR'].includes(body.currency) ? { currency: body.currency } : {}),
      ...(body.balance !== undefined && body.balance !== null && body.balance !== '' && Number.isFinite(parseFloat(body.balance)) ? { balance: parseFloat(body.balance) } : {}),
      ...(typeof body.color === 'string' ? { color: body.color } : {}),
    },
  });
  return NextResponse.json(account);
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  // Unlink payments from this account before deleting
  await prisma.payment.updateMany({
    where: { accountId: params.id, companyId: user.companyId },
    data: { accountId: null },
  });

  await prisma.account.deleteMany({ where: { id: params.id, companyId: user.companyId } });
  return NextResponse.json({ ok: true });
}
