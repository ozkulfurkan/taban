export const dynamic = 'force-dynamic';

// Belge numaraları (G-36): e-Fatura, e-Arşiv ve e-İrsaliye için bizdeki son, entegratördeki son, elle girilen son
// ve sıradaki numara. PUT ile entegratör sorgusu çalışmazsa son numara elle girilir.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { EInvoiceError, getProvider, type DocKind } from '@/lib/einvoice/provider';
import { docPrefix, formatDocNo, localSeq, manualSeq, seqOf, seriesFor, trYear } from '@/lib/einvoice/numbering';

const KINDS: { kind: DocKind; label: string }[] = [
  { kind: 'EFATURA', label: 'e-Fatura' },
  { kind: 'EARSIV', label: 'e-Arşiv' },
  { kind: 'EIRSALIYE', label: 'e-İrsaliye' },
];

async function auth() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return { error: NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 }) };
  if (!hasFullAccess(user)) return { error: NextResponse.json({ error: 'Yalnız firma yöneticisi' }, { status: 403 }) };
  return { user };
}

export async function GET() {
  const a = await auth();
  if (a.error) return a.error;
  const companyId = a.user.companyId as string;
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId } });
  const year = trYear(new Date());
  let provider: ReturnType<typeof getProvider> | null = null;
  let providerError: string | null = null;
  try { provider = getProvider(s); } catch (e: any) { providerError = e instanceof EInvoiceError ? e.message : 'Entegratör bilgileri eksik'; }

  const rows = await Promise.all(KINDS.map(async ({ kind, label }) => {
    const series = seriesFor(kind, s);
    const prefix = docPrefix(series, year);
    const local = await localSeq(prisma, companyId, prefix);
    const manual = manualSeq(s, prefix);
    let remote: number | null = null;
    let remoteError = providerError;
    if (provider) {
      try {
        remote = seqOf(await provider.lastDocNo(kind, prefix), prefix);
      } catch (e: any) {
        remoteError = e instanceof EInvoiceError ? e.message : 'Entegratörden son numara alınamadı';
        if (!(e instanceof EInvoiceError)) console.error('einvoice numbers', kind, e);
      }
    }
    const last = Math.max(local, manual, remote ?? 0);
    const no = (n: number) => (n > 0 ? formatDocNo(series, year, n) : null);
    return {
      kind, label, series: series.toUpperCase(), year, prefix,
      local: no(local), remote: no(remote ?? 0), manual: no(manual), remoteError,
      last: no(last), next: formatDocNo(series, year, last + 1),
    };
  }));
  return NextResponse.json({ rows });
}

/** { kind, last } → last: tam numara (D012026000000139) ya da yalnız sıra (139); boş bırakılırsa elle girilen silinir */
export async function PUT(req: Request) {
  const a = await auth();
  if (a.error) return a.error;
  const companyId = a.user.companyId as string;
  const body = await req.json().catch(() => null);
  const kind = KINDS.find(k => k.kind === body?.kind)?.kind;
  if (!kind) return NextResponse.json({ error: 'Belge türü geçersiz' }, { status: 400 });
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId } });
  if (!s) return NextResponse.json({ error: 'Önce e-Fatura ayarlarını kaydedin' }, { status: 400 });

  const series = seriesFor(kind, s);
  const prefix = docPrefix(series, trYear(new Date()));
  const raw = String(body?.last ?? '').trim().toUpperCase();
  let seq = 0;
  if (raw) {
    seq = /^\d{1,9}$/.test(raw) ? Number(raw) : seqOf(raw, prefix);
    if (!seq) return NextResponse.json({ error: `Numara ${prefix} ile başlayan 16 haneli bir belge numarası ya da sıra olmalı` }, { status: 400 });
    const local = await localSeq(prisma, companyId, prefix);
    if (seq < local) return NextResponse.json({ error: `Bu sistemde ${formatDocNo(series, trYear(new Date()), local)} numarası zaten kullanıldı; daha küçük bir numara girilemez` }, { status: 400 });
  }
  const map = { ...((s.lastDocNos && typeof s.lastDocNos === 'object' ? s.lastDocNos : {}) as Record<string, number>) };
  if (seq) map[prefix] = seq; else delete map[prefix];
  await prisma.eInvoiceSettings.update({ where: { companyId }, data: { lastDocNos: map } });
  return NextResponse.json({ ok: true, manual: seq ? formatDocNo(series, trYear(new Date()), seq) : null });
}
