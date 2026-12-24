import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { undoProduction } from '@/lib/production';

// DELETE: üretim girişini geri al (ürün ve düşülen hammadde stoğu eski haline döner)
export async function DELETE(req: NextRequest, { params }: { params: { id: string; entryId: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await prisma.$transaction(tx => undoProduction(tx, user.companyId, params.id, params.entryId));
  if (!r) return NextResponse.json({ error: 'Üretim girişi bulunamadı' }, { status: 404 });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'Production', entityId: params.entryId,
    detail: `Üretim girişi geri alındı (${r.delta})`, meta: { productId: params.id }, ip: getIp(req),
  });
  return NextResponse.json({ stock: r.stock });
}
