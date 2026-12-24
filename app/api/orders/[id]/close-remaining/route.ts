export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { notifyOrderStatus } from '@/lib/order-notify';
import { formatQty } from '@/lib/order-units';
import { remainingLines, remainingSizes, shipLines, shippedSizesSoFar, shippedSoFar, sizesText } from '@/lib/shipment';

/**
 * G-21 "Kalanı kapat": kısmi sevk edilmiş siparişin kalanı iptal sayılır, sipariş "Sevk Edildi" (eksik kapandı) olur.
 * Yazma yetkisi middleware'de (sipariş düzenleme). Kalan kalem ve numaralar durum geçmişine yazılır, müşteriye bildirilir.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

  const order = await prisma.soleOrder.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: { shipments: { select: { items: true } }, product: { select: { name: true, code: true } } },
  });
  if (!order) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (order.status === 'CANCELLED' || order.status === 'SHIPPED') return NextResponse.json({ error: 'Sipariş zaten kapalı' }, { status: 409 });
  if (!order.shipments.length) return NextResponse.json({ error: 'Henüz sevkiyat yok; siparişi kapatmak yerine iptal edin' }, { status: 409 });

  const lines = shipLines(order);
  const rem = remainingLines(lines, shippedSoFar(order.shipments)).filter(l => l.remaining > 0);
  if (!rem.length) return NextResponse.json({ error: 'Kalan miktar yok' }, { status: 409 });
  const priorSizes = shippedSizesSoFar(order.shipments);
  const left = rem.map(l => {
    const sz = sizesText(remainingSizes(l, priorSizes));
    return `${l.productCode || l.productName || 'Kalem'} ${formatQty(l.remaining, l.unit)}${sz ? ` [${sz}]` : ''}`;
  }).join(' / ');
  const note = `Kalan kapatıldı (sevk edilmeyecek): ${left}${reason ? ` — ${reason}` : ''}`;

  // Aynı anda iki istek: yalnız biri kapatır
  const claimed = await prisma.soleOrder.updateMany({ where: { id: order.id, status: order.status }, data: { status: 'SHIPPED' } });
  if (!claimed.count) return NextResponse.json({ error: 'Sipariş az önce değişti; sayfayı yenileyin' }, { status: 409 });
  await prisma.orderStatusHistory.create({ data: { orderId: order.id, status: 'SHIPPED', note } });
  await notifyOrderStatus(order.id, 'SHIPPED', note);
  return NextResponse.json({ ok: true, note });
}
