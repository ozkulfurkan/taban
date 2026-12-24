export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { logAction, getIp } from '@/lib/audit-logger';
import { convertProspect, staffUser } from '@/lib/samples';

// Aday alıcıyı müşteriye çevirir (aynı adaya giden diğer numuneler de bağlanır)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staffUser();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const r = await convertProspect(user, params.id, await req.json().catch(() => ({})));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction({ companyId: user.companyId, userId: user.id, userName: user.name, action: 'CREATE', entity: 'Customer', entityId: r.customerId, detail: `Numune adayı müşteriye çevrildi — ${r.sample?.no}`, ip: getIp(req) });
  return NextResponse.json(r.sample);
}
