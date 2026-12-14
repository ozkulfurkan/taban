export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { credentials } from '@/lib/einvoice/settings';

// Satış formundaki "e-belge olarak gönder" kutusu için: entegratör hazır mı, varsayılan işaretli mi (gizli bilgi dönmez)
export async function GET() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  return NextResponse.json({
    configured: process.env.EINVOICE_MOCK === '1' ? !!s : !!credentials(s),
    autoSend: s?.autoSend ?? false,
    canSend: hasFullAccess(user),
    // Firmanın istisna/tevkifat kodlarına özel yasal açıklama metinleri (satış formunda önizleme)
    exemptionNotes: s?.exemptionNotes ?? {},
  });
}
