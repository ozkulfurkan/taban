export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';

// Sevk fişi formu: E-Fatura Ayarları → E-İrsaliye'de tanımlı araç plakaları ve şoförler
export async function GET() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId }, select: { vehiclePlates: true, drivers: true } });
  return NextResponse.json({ plates: s?.vehiclePlates ?? [], drivers: Array.isArray(s?.drivers) ? s!.drivers : [] });
}
