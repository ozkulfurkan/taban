import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { invoicePdf, invoicePdfName, loadInvoiceDoc } from '@/lib/invoice-pdf';

export const dynamic = 'force-dynamic';

// Satış / iade belgesinin PDF'i (proformayla aynı tasarım)
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const d = await loadInvoiceDoc(user.companyId, params.id);
  if (!d) return NextResponse.json({ error: 'Satış bulunamadı' }, { status: 404 });
  const pdf = await invoicePdf(d.invoice, d.company);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${invoicePdfName(d.invoice.invoiceNo)}"`, 'Cache-Control': 'private, no-store' },
  });
}
