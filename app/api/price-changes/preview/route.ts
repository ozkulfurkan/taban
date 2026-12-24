import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { planPrices } from '@/lib/bulk-price-data';

// Önizleme: hiçbir şey yazmaz. { rule, productIds, includeCustomer } → satırlar (eski → yeni, atlanma nedeni)
export async function POST(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const plan = await planPrices(user.companyId, await req.json().catch(() => null));
  if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: plan.status });
  return NextResponse.json({ rows: plan.rows });
}
