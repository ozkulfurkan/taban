export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { reportUser } from '@/lib/reports/auth';

// Rapor filtreleri için seçenekler (yalnız ad ve kimlik; bakiye ve fiyat yok)
export async function GET() {
  const user = await reportUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const companyId = user.companyId;
  const [customers, customerCategories, suppliers, supplierCategories, products, productCategories, materials, units, currencies] = await Promise.all([
    prisma.customer.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.customerCategory.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.supplier.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.supplierCategory.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.product.findMany({ where: { companyId }, select: { id: true, name: true, code: true, unit: true }, orderBy: { name: 'asc' } }),
    prisma.productCategory.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.material.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.$queryRaw<Array<{ unit: string }>>`
      SELECT DISTINCT u AS unit FROM (
        SELECT lower(trim(unit)) AS u FROM "Product" WHERE "companyId" = ${companyId}
        UNION SELECT 'kg'
      ) x WHERE u <> '' AND u NOT IN ('ton','gr','gram') ORDER BY 1`,
    prisma.$queryRaw<Array<{ currency: string }>>`
      SELECT DISTINCT currency FROM (
        SELECT currency FROM "Invoice" WHERE "companyId" = ${companyId}
        UNION SELECT currency FROM "Purchase" WHERE "companyId" = ${companyId}
        UNION SELECT 'TRY'
      ) x ORDER BY 1`,
  ]);
  return NextResponse.json({
    customers, customerCategories, suppliers, supplierCategories, products, productCategories, materials,
    units: units.map(u => u.unit), currencies: currencies.map(c => c.currency),
  });
}
