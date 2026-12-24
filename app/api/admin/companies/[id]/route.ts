export const dynamic = 'force-dynamic';
export const maxDuration = 300;

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession, forbidden } from '@/lib/helpers';
import { PurgeBlockedError, purgeCompany } from '@/lib/account-deletion';

// Yalnız platform yöneticisi. GET: silinecek kayıtların özeti. DELETE { confirmName }: firmayı tüm verisiyle hemen ve kalıcı siler.
type Ctx = { params: { id: string } };

async function admin() {
  const user = ((await getAuthSession()) as any)?.user;
  return user?.role === 'ADMIN' && user.type !== 'portal' ? user : null;
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!(await admin())) return forbidden();
  const where = { companyId: params.id };
  const company = await prisma.company.findUnique({
    where: { id: params.id },
    select: {
      name: true,
      _count: { select: { users: true, customers: true, suppliers: true, products: true, invoices: true, purchases: true, soleOrders: true, payments: true, employees: true } },
    },
  });
  if (!company) return NextResponse.json({ error: 'Firma bulunamadı; silinmiş olabilir.' }, { status: 404 });
  const [officialDocs, admins] = await Promise.all([
    prisma.eDocument.count({ where: { ...where, status: { not: 'ERROR' } } }),
    prisma.user.count({ where: { ...where, role: 'ADMIN' } }),
  ]);
  return NextResponse.json({ name: company.name, counts: company._count, officialDocs, blocked: admins > 0 ? 'Bu firmada platform yöneticisi hesabı var; firma silinemez.' : null });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const user = await admin();
  if (!user) return forbidden();
  const body = await req.json().catch(() => ({}));
  const company = await prisma.company.findUnique({ where: { id: params.id }, select: { name: true } });
  if (!company) return NextResponse.json({ error: 'Firma bulunamadı; silinmiş olabilir.' }, { status: 404 });
  if (typeof body?.confirmName !== 'string' || body.confirmName.trim() !== company.name.trim()) {
    return NextResponse.json({ error: 'Yazdığınız ad firma adıyla aynı değil.' }, { status: 400 });
  }
  try {
    await purgeCompany(params.id);
  } catch (e) {
    if (e instanceof PurgeBlockedError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error('DELETE company error:', params.id, e);
    return NextResponse.json({ error: 'Firma silinemedi; hiçbir veri silinmedi. Yeniden deneyin.' }, { status: 500 });
  }
  // Firmanın işlem kaydı da silindiğinden iz sunucu günlüğünde kalır (ad ve e-posta yazılmaz)
  console.log(JSON.stringify({ event: 'company_purged', companyId: params.id, adminId: user.id }));
  return NextResponse.json({ ok: true });
}
