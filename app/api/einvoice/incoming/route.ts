export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasFullAccess } from '@/lib/access';
import { incomingUser } from '@/lib/einvoice/incoming-route';
import { SYNC_EVERY_MS, syncIncoming } from '@/lib/einvoice/incoming';
import { EInvoiceError } from '@/lib/einvoice/provider';
import { credentials } from '@/lib/einvoice/settings';

const STATUSES = ['NEW', 'LINKED', 'IGNORED'];

// Gelen e-faturalar. ?status=NEW|LINKED|IGNORED (boş: hepsi). ?sync=auto: son eşitleme 1 saatten eskiyse önce eşitler.
export async function GET(req: NextRequest) {
  const r = await incomingUser();
  if ('res' in r) return r.res;
  const { user, settings } = r;
  const sp = new URL(req.url).searchParams;
  const configured = process.env.EINVOICE_MOCK === '1' ? !!settings : !!credentials(settings);

  let syncError: string | null = null;
  if (sp.get('sync') === 'auto' && configured && settings) {
    const last = settings.incomingSyncedAt?.getTime() ?? 0;
    if (Date.now() - last > SYNC_EVERY_MS) {
      try { await syncIncoming(user.companyId, settings); }
      catch (e) { syncError = e instanceof EInvoiceError ? e.message : 'Gelen faturalar alınamadı'; if (!(e instanceof EInvoiceError)) console.error('incoming sync', e); }
    }
  }

  const status = sp.get('status');
  const where: any = { companyId: user.companyId };
  if (status && STATUSES.includes(status)) where.status = status;
  const [docs, counts, fresh] = await Promise.all([
    prisma.incomingDocument.findMany({
      where,
      orderBy: { issueDate: 'desc' },
      take: 200,
      include: { purchase: { select: { id: true, invoiceNo: true, total: true, currency: true, supplier: { select: { id: true, name: true } } } } },
    }),
    prisma.incomingDocument.groupBy({ by: ['status'], where: { companyId: user.companyId }, _count: true }),
    prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId }, select: { incomingSyncedAt: true } }),
  ]);
  // Bekleyen faturalarda gönderen VKN ile kayıtlı tedarikçi (yoksa ekranda "Tedarikçi oluştur" çıkar)
  const taxIds = Array.from(new Set(docs.filter(d => d.status === 'NEW' && d.senderTaxId).map(d => d.senderTaxId as string)));
  const suppliers = taxIds.length
    ? await prisma.supplier.findMany({ where: { companyId: user.companyId, taxId: { in: taxIds } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, currency: true, taxId: true } })
    : [];
  const byTax = new Map<string, { id: string; name: string; currency: string }>();
  for (const s of suppliers) if (s.taxId && !byTax.has(s.taxId)) byTax.set(s.taxId, { id: s.id, name: s.name, currency: s.currency });

  return NextResponse.json({
    docs: docs.map(({ lines: _l, ...d }) => ({ ...d, supplier: d.status === 'NEW' && d.senderTaxId ? byTax.get(d.senderTaxId) ?? null : null })),
    counts: Object.fromEntries(counts.map(c => [c.status, c._count])),
    configured,
    canManage: hasFullAccess(user),
    syncedAt: fresh?.incomingSyncedAt ?? null,
    syncError,
  });
}
