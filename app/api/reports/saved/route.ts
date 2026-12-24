export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { reportUser } from '@/lib/reports/auth';

// Kayıtlı rapor filtreleri (favori rapor): kullanıcıya özel
export async function GET(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const kind = req.nextUrl.searchParams.get('kind') ?? 'sales-purchases';
  const list = await prisma.savedReport.findMany({
    where: { companyId: user.companyId, userId: user.id, kind }, orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, params: true, createdAt: true },
  });
  return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const kind = typeof body?.kind === 'string' ? body.kind.slice(0, 40) : 'sales-purchases';
  const params = body?.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : null;
  if (!name || !params) return NextResponse.json({ error: 'Ad ve filtreler gerekli' }, { status: 400 });
  if (JSON.stringify(params).length > 4000) return NextResponse.json({ error: 'Filtre seti çok büyük' }, { status: 400 });
  if (await prisma.savedReport.count({ where: { companyId: user.companyId, userId: user.id } }) >= 50) {
    return NextResponse.json({ error: 'En fazla 50 kayıtlı rapor olabilir' }, { status: 400 });
  }
  const saved = await prisma.savedReport.create({
    data: { companyId: user.companyId, userId: user.id, kind, name, params },
    select: { id: true, name: true, params: true, createdAt: true },
  });
  return NextResponse.json(saved, { status: 201 });
}
