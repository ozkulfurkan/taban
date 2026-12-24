import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { purchasePdf } from '@/lib/purchase-pdf';

export const dynamic = 'force-dynamic';

// Alış / tedarikçiye iade belgesinin PDF'i
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const d = await purchasePdf(user.companyId, params.id);
  if (!d) return NextResponse.json({ error: 'Alış bulunamadı' }, { status: 404 });
  return new NextResponse(new Uint8Array(d.pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${d.name}"`, 'Cache-Control': 'private, no-store' },
  });
}
