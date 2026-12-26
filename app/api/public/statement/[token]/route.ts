import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { statementRange } from '@/lib/statement';
import { publicStatementBody } from '@/lib/statement-public';
import { customerBalanceOf, pendingChequesOf, supplierBalanceOf } from '@/lib/party-balance';
import { isTokenShaped } from '@/lib/statement-share';
import { clientIp, isLimited, recordAttempt } from '@/lib/login-throttle';

// Link ile paylaşılan hesap ekstresi (oturum gerektirmez).
// Firma ve cari yalnızca tokendan bulunur; istekten kimlik alınmaz.
// Yanıtta iç kimlikler yer almaz, sadece ekstrede görünen alanlar döner.

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const INVALID_PER_IP = 30; // 15 dakikada geçersiz link denemesi

const ALL_TIME = { from: new Date('1900-01-01T00:00:00Z'), to: new Date('2200-01-01T00:00:00Z') };

const notFound = () =>
  NextResponse.json({ error: 'Bu link geçersiz veya yenilenmiş.' }, { status: 404, headers: HEADERS });

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const ipKey = `statement-ip:${clientIp(req.headers)}`;
  if (await isLimited(ipKey, INVALID_PER_IP)) {
    return NextResponse.json({ error: 'Çok fazla deneme. Lütfen biraz sonra tekrar deneyin.' }, { status: 429, headers: HEADERS });
  }

  const link = isTokenShaped(params.token)
    ? await prisma.statementShareLink.findUnique({
        where: { token: params.token },
        include: { company: { select: { name: true, logoUrl: true, phone: true, address: true, taxId: true } } },
      })
    : null;
  if (!link || link.revokedAt) {
    await recordAttempt(ipKey);
    return notFound();
  }

  const { searchParams } = new URL(req.url);
  // all=1: linkin açılış sayfası (sade görünüm). Tüm geçmiş ve güncel bakiye; from/to ayrıntılı ekstre içindir.
  const all = searchParams.get('all') === '1';
  const { from, to } = all ? ALL_TIME : statementRange(searchParams.get('from'), searchParams.get('to'));
  const company = link.company;

  const body = link.customerId
    ? await publicStatementBody(link.companyId, { customerId: link.customerId }, from, to)
    : link.supplierId
      ? await publicStatementBody(link.companyId, { supplierId: link.supplierId }, from, to)
      : null;
  if (!body) return notFound();

  const summary = !all ? null : link.customerId
    ? await Promise.all([customerBalanceOf(link.companyId, link.customerId), pendingChequesOf(link.companyId, link.customerId)])
        .then(([balance, pendingCheques]) => ({ balance, pendingCheques }))
    : { balance: await supplierBalanceOf(link.companyId, link.supplierId!), pendingCheques: 0 };

  // Açılış sayılır; ayrıntılı ekstrede tarih değiştirmek ya da PDF almak yeni görüntülenme değildir
  if (!searchParams.has('from')) {
    await prisma.statementShareLink
      .update({ where: { id: link.id }, data: { viewCount: { increment: 1 }, lastViewedAt: new Date() } })
      .catch(() => {});
  }

  return NextResponse.json(
    {
      ...body,
      ...summary,
      company: { name: company.name, logoUrl: company.logoUrl, phone: company.phone, address: company.address, taxId: company.taxId },
      from: from.toISOString(),
      to: to.toISOString(),
    },
    { headers: HEADERS },
  );
}
