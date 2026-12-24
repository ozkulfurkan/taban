// /api/einvoice/incoming/* uçlarının ortak kısmı: oturum, firma sahipliği, ayarlar, hata yanıtı
import { WarehouseError } from '@/lib/warehouses';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { EInvoiceError } from './provider';
import { IncomingError } from './incoming';

export async function incomingUser(opts: { manage?: boolean } = {}) {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return { res: NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 }) } as const;
  if (opts.manage && !hasFullAccess(user)) {
    return { res: NextResponse.json({ error: 'Gelen faturayı yalnız firma yöneticisi işleyebilir' }, { status: 403 }) } as const;
  }
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  return { user, settings } as const;
}

export async function loadIncoming(id: string, opts: { manage?: boolean } = {}) {
  const r = await incomingUser(opts);
  if ('res' in r) return { res: r.res } as const;
  const doc = await prisma.incomingDocument.findFirst({ where: { id, companyId: r.user.companyId } });
  if (!doc) return { res: NextResponse.json({ error: 'Gelen fatura bulunamadı' }, { status: 404 }) } as const;
  return { user: r.user, settings: r.settings, doc } as const;
}

export function incomingErrorResponse(e: unknown, what: string) {
  if (e instanceof IncomingError) return NextResponse.json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, { status: e.status });
  if (e instanceof WarehouseError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof EInvoiceError) {
    return NextResponse.json({ error: `${what}: ${e.message}` }, { status: e.code === 'NOT_CONFIGURED' ? 400 : 502 });
  }
  console.error(what, e);
  return NextResponse.json({ error: what }, { status: 500 });
}

export function fileResponse(buf: Buffer, type: string, name: string) {
  return new NextResponse(new Uint8Array(buf), {
    headers: { 'Content-Type': type, 'Content-Disposition': `inline; filename="${name}"`, 'Cache-Control': 'private, no-store' },
  });
}
