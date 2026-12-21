// e-Belgenin (e-Fatura / e-Arşiv / e-İrsaliye) entegratördeki resmi PDF'i; belge entegratöre ulaşmadıysa null.
import { prisma } from '@/lib/prisma';
import { getProvider, type DocKind } from '@/lib/einvoice/provider';

const NO_PDF = ['QUEUED', 'ERROR', 'PORTAL_DELETED'];

export function edocHasPdf(doc: { status: string } | null | undefined) {
  return !!doc && !NO_PDF.includes(doc.status);
}

export async function edocPdf(companyId: string, doc: { kind: string; uuid: string; documentNo: string; status: string }) {
  if (!edocHasPdf(doc)) return null;
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId } });
  return getProvider(settings).pdf(doc.kind as DocKind, doc.uuid, doc.documentNo);
}
