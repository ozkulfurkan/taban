import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { updateExpense } from '@/lib/expense-data';
import { getIp, logAction } from '@/lib/audit-logger';

// Düzenle ya da kategorisiz kasa çıkışına kategori ver. Silme: DELETE /api/payments/[id]
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await updateExpense(user.companyId, params.id, await req.json().catch(() => null));
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Payment', entityId: r.id,
    detail: `Gider düzenlendi: ${r.category} ${r.amount} ${r.currency}`, ip: getIp(req),
  });
  return NextResponse.json(r);
}
