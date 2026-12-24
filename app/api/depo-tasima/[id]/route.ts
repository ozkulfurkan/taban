import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { depotName, undoTransfer } from '@/lib/warehouses';

// DELETE: taşımayı geri al (ürünler çıktığı depoya döner)
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const t = await prisma.$transaction(tx => undoTransfer(tx, user.companyId, params.id));
  if (!t) return NextResponse.json({ error: 'Taşıma bulunamadı ya da zaten geri alındı' }, { status: 404 });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'DELETE', entity: 'WarehouseTransfer', entityId: t.id,
    detail: `Depolar arası taşıma geri alındı: ${depotName(t.from)} → ${depotName(t.to)}, ${t.items.length} kalem`, meta: { items: t.items.map(i => ({ name: i.name, quantity: i.quantity })) }, ip: getIp(req),
  });
  return NextResponse.json({ ok: true });
}
