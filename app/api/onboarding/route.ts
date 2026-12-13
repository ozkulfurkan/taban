export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession, unauthorized } from '@/lib/helpers';

// B-1: ana sayfadaki "başlarken" adımlarının durumu. Her adım ilgili kayıt varsa tamamlanmış sayılır.
// Firma adımı: telefon/adres/vergi no'dan biri girilmiş ve döviz kuru (TCMB ya da elle) 1'den farklı.
export async function GET() {
  const session = await getAuthSession();
  if (!session?.user) return unauthorized();
  const companyId = (session.user as any).companyId as string | undefined;
  if (!companyId) return NextResponse.json({ error: 'Firma bulunamadı' }, { status: 400 });
  const where = { companyId };
  const [company, customers, materials, products, invoices] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { phone: true, address: true, taxId: true, usdToTry: true } }),
    prisma.customer.count({ where }),
    prisma.material.count({ where }),
    prisma.product.count({ where }),
    prisma.invoice.count({ where }),
  ]);
  const companyReady = !!company && !!(company.phone || company.address || company.taxId) && (company.usdToTry ?? 1) > 1;
  return NextResponse.json({
    steps: { company: companyReady, customer: customers > 0, material: materials > 0, product: products > 0, invoice: invoices > 0 },
  });
}
