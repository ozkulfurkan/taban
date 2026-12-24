export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { logAction, getIp } from '@/lib/audit-logger';
import { parseInput, toView } from '@/lib/einvoice/settings';

async function admin() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return { error: NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 }) };
  if (!hasFullAccess(user)) return { error: NextResponse.json({ error: 'E-Fatura ayarlarını yalnız firma yöneticisi görebilir' }, { status: 403 }) };
  return { user };
}

// E-Fatura Ayarları (4 sekme). Entegratör bilgileri şifreli saklanır, yalnız bu uçta (yöneticiye) çözülmüş döner.
export async function GET() {
  const a = await admin();
  if ('error' in a) return a.error;
  const [s, company] = await Promise.all([
    prisma.eInvoiceSettings.findUnique({ where: { companyId: a.user.companyId } }),
    prisma.company.findUnique({ where: { id: a.user.companyId } }),
  ]);
  return NextResponse.json(toView(s, company), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(req: NextRequest) {
  const a = await admin();
  if ('error' in a) return a.error;
  const body = await req.json().catch(() => null);
  const parsed = parseInput(body);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const companyId = a.user.companyId;
  const [s, company] = await prisma.$transaction([
    prisma.eInvoiceSettings.upsert({ where: { companyId }, update: parsed.settings, create: { companyId, ...parsed.settings } }),
    prisma.company.update({ where: { id: companyId }, data: parsed.company }),
  ]);
  // İşlem kaydına entegratör bilgileri yazılmaz
  await logAction({ companyId, userId: a.user.id, userName: a.user.name, action: 'UPDATE', entity: 'EInvoiceSettings', entityId: s.id, detail: 'E-Fatura ayarları güncellendi', ip: getIp(req) });
  return NextResponse.json(toView(s, company), { headers: { 'Cache-Control': 'no-store' } });
}
