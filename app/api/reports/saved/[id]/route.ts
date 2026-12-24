export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { reportUser } from '@/lib/reports/auth';

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await prisma.savedReport.deleteMany({ where: { id: params.id, companyId: user.companyId, userId: user.id } });
  return r.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Bulunamadı' }, { status: 404 });
}
