import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { NON_RECEIPT_METHODS } from '@/lib/receipt-doc';

// Makbuz kesilebilecek kayıtlar: carinin henüz bu türde makbuzu kesilmemiş tahsilat / ödemeleri ve (tahsilatta) çekleri.
// ?type=TAHSILAT&customerId=… | ?type=TEDIYE&supplierId=…
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  const sp = req.nextUrl.searchParams;
  const type = sp.get('type');
  const customerId = sp.get('customerId'), supplierId = sp.get('supplierId');
  if (!(type === 'TAHSILAT' && customerId) && !(type === 'TEDIYE' && supplierId)) {
    return NextResponse.json({ error: 'Geçersiz istek' }, { status: 400 });
  }
  const companyId = user.companyId as string;
  const party = type === 'TAHSILAT' ? { customerId: customerId! } : { supplierId: supplierId! };
  const done = await prisma.receipt.findMany({ where: { companyId, type, cancelledAt: null, ...party }, select: { paymentIds: true, cekIds: true } });
  const usedPayments = done.flatMap(r => r.paymentIds), usedCeks = done.flatMap(r => r.cekIds);
  const [payments, cekler] = await Promise.all([
    prisma.payment.findMany({
      where: { companyId, ...party, type: type === 'TAHSILAT' ? 'RECEIVED' : 'PAID', method: { notIn: NON_RECEIPT_METHODS }, id: { notIn: usedPayments } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 200,
      select: { id: true, date: true, amount: true, currency: true, method: true, notes: true, originalAmount: true, originalCurrency: true },
    }),
    type === 'TAHSILAT'
      ? prisma.cek.findMany({
        where: { companyId, customerId: customerId!, islem: 'Müşteriden Alınan Çek Kaydı', durum: { notIn: ['IPTAL', 'IADE'] }, id: { notIn: usedCeks } },
        orderBy: [{ islemTarihi: 'desc' }], take: 200,
        select: { id: true, islemTarihi: true, vadesi: true, tutar: true, currency: true, seriNo: true, bankasi: true, cekSahibi: true, borclu: true, faturali: true },
      })
      : Promise.resolve([]),
  ]);
  return NextResponse.json({ payments, cekler });
}
