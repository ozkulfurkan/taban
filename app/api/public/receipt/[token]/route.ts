import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyReceiptShareToken } from '@/lib/receipt-share';
import { clientIp, isLimited, recordAttempt } from '@/lib/login-throttle';
import { toReceiptDoc } from '@/lib/receipt-doc';

// Link ile paylaşılan makbuz (oturum gerektirmez). Makbuz yalnızca imzalı tokendan bulunur.
// Yanıt yalnız belgede basılan alanları taşır; iç kimlikler (firma, cari, ödeme, çek) dönmez.

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const INVALID_PER_IP = 30; // 15 dakikada geçersiz link denemesi

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const ipKey = `receipt-ip:${clientIp(req.headers)}`;
  if (await isLimited(ipKey, INVALID_PER_IP)) {
    return NextResponse.json({ error: 'Çok fazla deneme. Lütfen biraz sonra tekrar deneyin.' }, { status: 429, headers: HEADERS });
  }
  const id = verifyReceiptShareToken(params.token);
  const r = id ? await prisma.receipt.findUnique({ where: { id } }) : null;
  if (!r || r.cancelledAt) {
    await recordAttempt(ipKey);
    return NextResponse.json({ error: 'Bu makbuz linki geçersiz ya da makbuz silinmiş.' }, { status: 404, headers: HEADERS });
  }
  const d = toReceiptDoc(r);
  const doc = {
    type: d.type, no: d.no, date: d.date, direction: d.direction, party: d.party, issuer: d.issuer,
    lines: d.lines, notes: d.notes ?? null,
  };
  return NextResponse.json({ doc }, { headers: HEADERS });
}
