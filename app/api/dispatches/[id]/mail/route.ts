import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { companyContact, docMailUser, partyEmail, safeFilename, sendDocMail } from '@/lib/doc-mail';
import { edocHasPdf, edocPdf } from '@/lib/doc-mail-edoc';
import { formatDate } from '@/lib/time';

export const dynamic = 'force-dynamic';

// Kesilen e-İrsaliyeyi müşterinin kayıtlı e-posta adresine entegratördeki resmi PDF'iyle gönderir.
// e-İrsaliyesi olmayan sevk fişi gönderilmez.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await docMailUser();
  if (user instanceof NextResponse) return user;
  const d = await prisma.dispatch.findFirst({
    where: { id: params.id, companyId: user.companyId },
    select: {
      id: true, no: true, date: true,
      customer: { select: { name: true, email: true } },
      edocument: { select: { kind: true, uuid: true, documentNo: true, status: true } },
    },
  });
  if (!d) return NextResponse.json({ error: 'Sevk fişi bulunamadı' }, { status: 404 });
  if (!edocHasPdf(d.edocument)) return NextResponse.json({ error: 'Önce e-İrsaliye gönderin; e-postayla yalnız kesilmiş e-İrsaliye gönderilir.' }, { status: 400 });
  const to = partyEmail(d.customer.email);
  if (to instanceof NextResponse) return to;
  let pdf: Buffer | null;
  try { pdf = await edocPdf(user.companyId, d.edocument!); }
  catch (e: any) { return NextResponse.json({ error: `e-İrsaliye PDF'i entegratörden alınamadı: ${e?.message || ''}`.trim() }, { status: 502 }); }
  if (!pdf) return NextResponse.json({ error: 'e-İrsaliye PDF\'i yok' }, { status: 400 });
  const no = d.edocument!.documentNo;
  const company = await companyContact(user.companyId, user);
  return sendDocMail({
    req, user, to, pdf, filename: `${safeFilename(no)}.pdf`, entity: 'Dispatch', entityId: d.id,
    mail: {
      company, partyName: d.customer.name, title: 'e-İrsaliye', subtitle: no,
      summary: [['Belge No', no], ['Sevk fişi', d.no], ['Tarih', formatDate(d.date)]],
    },
  });
}
