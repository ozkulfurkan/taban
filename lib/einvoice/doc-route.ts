// /api/einvoice/[docId]/* uçlarının ortak kısmı: oturum, firma sahipliği, sağlayıcı
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';

export async function loadDoc(docId: string) {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return { error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.', status: 401 } as const;
  const doc = await prisma.eDocument.findFirst({ where: { id: docId, companyId: user.companyId } });
  if (!doc) return { error: 'e-Belge bulunamadı', status: 404 } as const;
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  return { user, doc, settings } as const;
}
