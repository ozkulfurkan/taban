import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { cleanSizes } from '@/lib/shipment';
import { isSized, sumSizes } from '@/lib/sizes';
import { countDiff, sizeStock } from '@/lib/size-stock';
import { formatQty } from '@/lib/order-units';

export const dynamic = 'force-dynamic';

const find = (id: string, companyId: string) => prisma.product.findFirst({ where: { id, companyId }, select: { id: true, name: true, unit: true, sized: true, trackStock: true, stock: true } });

// GET: beden bazında stok (lib/size-stock.ts)
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await find(params.id, user.companyId);
  if (!p) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  return NextResponse.json(await sizeStock(prisma, user.companyId, p.id, p.stock));
}

// POST: sayım. { sizes: { S: 12, M: 8 } }; yazılmayan beden 0 sayılır, ürün stoğu toplamına eşitlenir
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = (await getServerSession(authOptions))?.user as any;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const p = await find(params.id, user.companyId);
  if (!p) return NextResponse.json({ error: 'Ürün bulunamadı' }, { status: 404 });
  if (!p.trackStock) return NextResponse.json({ error: 'Bu kalemde stok takibi kapalı' }, { status: 400 });
  if (!isSized(p)) return NextResponse.json({ error: 'Bu ürün bedenli değil' }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const raw = body?.sizes;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Object.keys(raw).length || Object.keys(raw).length > 60
    || Object.entries(raw).some(([k, v]) => !k.trim() || k.length > 10 || !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 10_000_000)) {
    return NextResponse.json({ error: 'Her beden için sıfır ya da daha büyük bir tam sayı yazın' }, { status: 400 });
  }
  const counted = cleanSizes(raw);
  const r = await prisma.$transaction(async tx => {
    // Satır kilidi: aynı anda gelen iki sayımda fark iki kez yazılmaz
    const [{ stock }] = await tx.$queryRaw<Array<{ stock: number }>>`SELECT "stock" FROM "Product" WHERE "id" = ${p.id} FOR UPDATE`;
    const now = await sizeStock(tx, user.companyId, p.id, stock);
    const d = countDiff(now.sizes, counted, stock);
    if (now.started && !d.delta && !Object.keys(d.sizes).length) return { ...now, delta: 0 };
    await tx.productStockAdjustment.create({ data: { companyId: user.companyId, productId: p.id, delta: d.delta, type: 'sayim', sizes: d.sizes } });
    const after = d.delta ? (await tx.product.update({ where: { id: p.id }, data: { stock: { increment: d.delta } }, select: { stock: true } })).stock : stock;
    return { ...(await sizeStock(tx, user.companyId, p.id, after)), delta: d.delta };
  });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name, action: 'UPDATE', entity: 'Stock', entityId: p.id,
    detail: `Beden sayımı: ${p.name} · ${formatQty(sumSizes(counted), p.unit)}`, meta: { sizes: counted, delta: r.delta }, ip: getIp(req),
  });
  return NextResponse.json(r);
}
