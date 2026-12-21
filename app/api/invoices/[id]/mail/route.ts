import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { companyContact, docMailUser, partyEmail, safeFilename, sendDocMail } from '@/lib/doc-mail';
import { edocHasPdf, edocPdf } from '@/lib/doc-mail-edoc';
import { invoicePdfDoc, invoicePdfName } from '@/lib/invoice-pdf';
import { formatDate } from '@/lib/time';

export const dynamic = 'force-dynamic';

const money = (n: number, c: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;
const KIND_LABEL: Record<string, string> = { EFATURA: 'e-Fatura', EARSIV: 'e-Arşiv Fatura' };

// Satış / iade faturasını müşterinin kayıtlı e-posta adresine PDF ekiyle gönderir.
// e-Fatura / e-Arşiv olarak entegratöre ulaştıysa resmi PDF, değilse SoleCost fatura PDF'i eklenir.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await docMailUser();
  if (user instanceof NextResponse) return user;
  const inv = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      customer: { select: { id: true, name: true, email: true } },
      items: { include: { product: { select: { code: true } } }, orderBy: { id: 'asc' } },
      edocument: { select: { kind: true, uuid: true, documentNo: true, status: true } },
    },
  });
  if (!inv) return NextResponse.json({ error: 'Fatura bulunamadı' }, { status: 404 });
  const to = partyEmail(inv.customer?.email);
  if (to instanceof NextResponse) return to;

  // Entegratöre ulaşmış e-Belgede resmi PDF; yoksa SoleCost fatura PDF'i
  const edoc = inv.edocument && edocHasPdf(inv.edocument) ? inv.edocument : null;
  let pdf: Buffer;
  try {
    pdf = edoc ? (await edocPdf(user.companyId, edoc))! : Buffer.from((await invoicePdfDoc(inv)).output('arraybuffer'));
  } catch (e: any) {
    return NextResponse.json({ error: `e-Belge PDF'i entegratörden alınamadı: ${e?.message || ''}`.trim() }, { status: 502 });
  }
  const docNo = (edoc ? edoc.documentNo : inv.invoiceNo) || '';
  const filename = edoc ? `${safeFilename(edoc.documentNo)}.pdf` : invoicePdfName(inv.invoiceNo);
  const title = inv.isReturn ? 'İade Faturası' : (edoc ? KIND_LABEL[edoc.kind] : null) || 'Fatura';
  const company = await companyContact(user.companyId, user);
  return sendDocMail({
    req, user, to, pdf, filename, entity: 'Invoice', entityId: inv.id,
    mail: {
      company, partyName: inv.customer!.name, title, subtitle: docNo || null,
      summary: [
        ['Belge No', docNo || '—'],
        ['Tarih', formatDate(inv.date)],
        ...(inv.dueDate ? [['Vade', formatDate(inv.dueDate)] as [string, string]] : []),
        ['Toplam', money(Math.abs(inv.total), inv.currency || 'TRY'), true],
      ],
    },
  });
}
