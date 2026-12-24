export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { EInvoiceError, getProvider } from '@/lib/einvoice/provider';

// Kayıtlı entegratör bilgileriyle giriş denemesi
export async function POST() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'Yalnız firma yöneticisi' }, { status: 403 });
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  try {
    await getProvider(s).ping();
    return NextResponse.json({ ok: true, message: 'Bağlantı başarılı' });
  } catch (e: any) {
    const msg = e instanceof EInvoiceError ? e.message : 'Bağlantı denenemedi';
    if (!(e instanceof EInvoiceError)) console.error('einvoice ping', e);
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
