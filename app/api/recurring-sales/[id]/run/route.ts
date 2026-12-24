import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { runRecurring } from '@/lib/recurring-run';

// POST { date: "YYYY-MM-DD" }: sıradaki satışı keser; date ekranda görülen gündür (çift tıklama ikinci satış açmaz)
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const r = await runRecurring(user.companyId, params.id, String(body?.date ?? ''), { id: user.id ?? null, name: user.name });
  return r.ok ? NextResponse.json({ ...r.invoice, stockWarnings: r.stockWarnings }, { status: 201 }) : NextResponse.json({ error: r.error }, { status: r.status });
}
