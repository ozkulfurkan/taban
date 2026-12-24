import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const change = await prisma.priceChange.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: { items: { orderBy: [{ name: 'asc' }, { kind: 'desc' }], select: { id: true, name: true, customerName: true, currency: true, oldPrice: true, newPrice: true, reverted: true } } },
  });
  if (!change) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  return NextResponse.json(change);
}
