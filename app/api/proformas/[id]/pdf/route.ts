import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { loadProformaDoc } from '@/lib/proforma-save';
import { proformaPdf } from '@/lib/proforma-pdf';
import { proformaLang } from '@/lib/proforma';
import { safeFilename } from '@/lib/doc-mail';

export const dynamic = 'force-dynamic';

// Proforma PDF'i: ?lang=tr|en (verilmezse kayıtlı belge dili)
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const d = await loadProformaDoc(user.companyId, params.id);
  if (!d) return NextResponse.json({ error: 'Proforma bulunamadı' }, { status: 404 });
  const lang = proformaLang(new URL(req.url).searchParams.get('lang') ?? d.proforma.language);
  const pdf = await proformaPdf({ ...d, lang });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${safeFilename(d.proforma.no)}.pdf"`, 'Cache-Control': 'private, no-store' },
  });
}
