import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { createExpense, listExpenses } from '@/lib/expense-data';
import { isDay, monthRange, thisMonth } from '@/lib/reports/period';
import { duplicateGuarded } from '@/lib/request-dedup';
import { getIp, logAction } from '@/lib/audit-logger';

const unauthorized = () => NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

// ?from=&to= (yoksa bu ay) → giderler, kategorisiz kasa çıkışları ve döviz başına toplamlar
export async function GET(req: NextRequest) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return unauthorized();
  const sp = req.nextUrl.searchParams, def = monthRange(thisMonth());
  const from = isDay(sp.get('from')) ? sp.get('from')! : def.from, to = isDay(sp.get('to')) ? sp.get('to')! : def.to;
  return NextResponse.json(await listExpenses(user.companyId, from, to));
}

export const POST = duplicateGuarded('expense', async (req: NextRequest) => {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return unauthorized();
  const r = await createExpense(user.companyId, await req.json().catch(() => null));
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Payment', entityId: r.id,
    detail: `Gider kaydedildi: ${r.category} ${r.amount} ${r.currency}`, ip: getIp(req),
  });
  return NextResponse.json(r, { status: 201 });
});
