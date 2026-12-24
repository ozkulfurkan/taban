export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { cleanSizeDistribution } from '@/lib/fason';
import { STAFF_MESSAGE_INCLUDE, withMessageInfo } from '@/lib/order-messages';
import { SHIPMENT_ORDER, withLastShipment } from '@/lib/order-shipments';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { partVariantMaterialIds, rejectForeignRefs } from '@/lib/tenant';
import { nextDocumentNumber, documentYear } from '@/lib/doc-number';
import { PRODUCTION_STATUSES } from '@/lib/order-status';
import { normalizeOrderItems } from '@/lib/orders';
import { orderRecipients, pushToUsers } from '@/lib/push';
import { formatQty, isPairUnit } from '@/lib/order-units';
import { hidesOrderCustomer } from '@/lib/access';
import { orderRemaining } from '@/lib/order-remaining';
import { redactOrderCustomer } from '@/lib/order-redact';

const MAX_ORDERS = 1000;

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const customerId = searchParams.get('customerId');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const terminFrom = searchParams.get('terminFrom');
  const terminTo = searchParams.get('terminTo');
  // ?limit=1: yeni sipariş formunda "müşterinin son siparişi" için
  const limit = Math.min(Math.max(Math.floor(Number(searchParams.get('limit'))) || MAX_ORDERS, 1), MAX_ORDERS);

  const where: any = {
    companyId: user.companyId,
    // "Üretimde" sekmesi tüm üretim aşamalarını (kalıplama, boya, paketleme) kapsar
    ...(status === 'IN_PRODUCTION' ? { status: { in: PRODUCTION_STATUSES as any } }
      : status && status !== 'ALL' ? { status: status as any } : {}),
    ...(customerId && !hidesOrderCustomer(user) ? { customerId } : {}),
    ...(from || to ? {
      createdAt: {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to + 'T23:59:59') } : {}),
      },
    } : {}),
    ...(terminFrom || terminTo ? {
      requestedDeliveryDate: {
        ...(terminFrom ? { gte: new Date(terminFrom) } : {}),
        ...(terminTo ? { lte: new Date(terminTo + 'T23:59:59') } : {}),
      },
    } : {}),
  };

  // Vercel yanıt sınırı için en fazla MAX_ORDERS kayıt; toplam sayı başlıkta döner
  const orders = await prisma.soleOrder.findMany({
    where,
    include: {
      customer: { select: { id: true, name: true } },
      portalCustomer: { select: { id: true, name: true, email: true } },
      // Bağlı SoleCost firmasından gelen sipariş (firma ağı)
      link: { select: { id: true, buyerCompany: { select: { name: true } } } },
      product: { select: { id: true, name: true, code: true, parts: { select: { gramsPerPiece: true, wasteRate: true, quantity: true } } } },
      shipments: { orderBy: SHIPMENT_ORDER },
      ...STAFF_MESSAGE_INCLUDE,
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  const total = orders.length < limit ? orders.length : await prisma.soleOrder.count({ where });
  // Usta için "müşteri adını gizle" seçiliyse müşteriye ait bilgiler çıkarılır; müşteri filtresi de yok sayılır
  const hide = hidesOrderCustomer(user);
  // Kalan miktar ve kalan için hammadde kg (paket siparişte kalem ürünlerinin reçetesi)
  const itemIds = Array.from(new Set(orders.flatMap(o => (Array.isArray(o.orderItems) ? (o.orderItems as any[]) : []).map(i => i?.productId)).filter((x): x is string => typeof x === 'string')));
  const itemProducts = itemIds.length
    ? await prisma.product.findMany({ where: { id: { in: itemIds }, companyId: user.companyId }, select: { id: true, parts: { select: { gramsPerPiece: true, wasteRate: true, quantity: true } } } })
    : [];
  const rows = orders.map(o => {
    const { product, ...rest } = o;
    return withMessageInfo(withLastShipment({ ...rest, sellerType: user.companyType, product: product ? { id: product.id, name: product.name, code: product.code } : null, ...orderRemaining(o, itemProducts) }));
  });
  return NextResponse.json(hide ? rows.map(redactOrderCustomer) : rows, { headers: { 'X-Total-Count': String(total) } });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.companyId) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });

  const body = await req.json();
  const {
    customerId, productId, productCode, color, material,
    sizeDistribution, requestedDeliveryDate, notes,
    colorPartials, orderItems, partVariantsData,
  } = body;

  if (!customerId) return NextResponse.json({ error: 'customerId gerekli' }, { status: 400 });
  const foreign = await rejectForeignRefs(user.companyId, {
    customer: customerId,
    product: [productId, ...(Array.isArray(orderItems) ? orderItems.map((i: any) => i?.productId) : [])],
    material: partVariantMaterialIds(partVariantsData),
  });
  if (foreign) return foreign;

  const isPackage = Array.isArray(orderItems) && orderItems.length > 0;

  let finalSizeDist: Record<string, number>;
  let finalTotalQty: number;
  let finalProductId: string | null;
  let finalProductCode: string | null;

  // Paket (çok kalemli) sipariş: portal ve firma ağı siparişleriyle aynı doğrulama. Ürün birimine göre
  // çift → beden asortisi, kg/metre/adet → miktar; ad, kod ve birim kayıtlı üründen alınır, toplam sunucuda hesaplanır.
  let finalUnit: string | null = null;
  let finalItems: any[] | undefined;
  if (isPackage) {
    const normalized = await normalizeOrderItems(user.companyId, orderItems);
    if ('error' in normalized) return NextResponse.json({ error: normalized.error }, { status: 400 });
    finalItems = normalized.items;
    finalUnit = normalized.unit;
    finalSizeDist = {};
    finalTotalQty = 0;
    for (const item of finalItems) {
      finalTotalQty += Number(item.totalQuantity) || 0;
      for (const [sz, qty] of Object.entries(item.sizeDistribution as Record<string, number>)) {
        finalSizeDist[sz] = (finalSizeDist[sz] || 0) + (Number(qty) || 0);
      }
    }
    finalTotalQty = Math.round(finalTotalQty * 1000) / 1000;
    finalProductId = finalItems[0]?.productId || null;
    finalProductCode = finalItems[0]?.productCode || null;
  } else {
    if (!sizeDistribution || typeof sizeDistribution !== 'object') {
      return NextResponse.json({ error: 'sizeDistribution gerekli' }, { status: 400 });
    }
    const dist = cleanSizeDistribution(sizeDistribution);
    if ('error' in dist) return NextResponse.json({ error: dist.error }, { status: 400 });
    finalSizeDist = dist.sizes;
    finalTotalQty = dist.total;
    finalProductId = productId || null;
    finalProductCode = productCode || null;
    // Bedenli ama çift dışı birimli ürün (ör. adet gömlek) tek ürün olarak geldiyse birimi kaybolmasın
    const p = finalProductId ? await prisma.product.findFirst({ where: { id: finalProductId, companyId: user.companyId }, select: { unit: true, sized: true } }) : null;
    if (p?.sized && !isPairUnit(p.unit)) finalUnit = p.unit;
  }

  if (finalTotalQty === 0) return NextResponse.json({ error: 'En az 1 adet girmelisiniz' }, { status: 400 });

  const sipPrefix = `SIP-${documentYear()}-`;

  const order = await prisma.$transaction(async (tx) => {
    const orderNo = await nextDocumentNumber('order', user.companyId, sipPrefix, { db: tx });

    return tx.soleOrder.create({
      data: {
        companyId: user.companyId,
        customerId,
        orderNo,
        productId: finalProductId,
        productCode: finalProductCode,
        color: isPackage ? null : (color || null),
        material: isPackage ? null : (material || null),
        sizeDistribution: finalSizeDist,
        totalQuantity: finalTotalQty,
        requestedDeliveryDate: requestedDeliveryDate ? new Date(requestedDeliveryDate) : null,
        notes: notes || null,
        colorPartials: isPackage ? null : (colorPartials || null),
        orderItems: isPackage ? finalItems : undefined,
        unit: finalUnit,
        partVariantsData: Array.isArray(partVariantsData) && partVariantsData.length > 0 ? partVariantsData : undefined,
        status: 'ORDER_RECEIVED',
        // G-27 E-2: firma içinde girilen sipariş onaylı açılır (onay yalnız portal / firma ağından gelen siparişte sorulur)
        confirmedAt: new Date(),
        statusHistory: {
          create: { status: 'ORDER_RECEIVED', note: 'Sipariş oluşturuldu (admin)' },
        },
      },
      include: {
        customer: { select: { id: true, name: true } },
        product: { select: { id: true, name: true, code: true } },
      },
    });
  });

  // Personelin girdiği sipariş: girene değil, firmada siparişleri görebilen diğer kullanıcılara bildirim
  const others = (await orderRecipients(user.companyId).catch(() => [] as string[])).filter(id => id !== user.id);
  await pushToUsers(others, {
    title: 'Yeni sipariş',
    body: `${order.customer?.name ?? 'Müşteri'} · ${order.orderNo} · ${formatQty(order.totalQuantity, order.unit)}`,
    url: `/siparis/gelen/${order.id}`,
  });

  return NextResponse.json(order, { status: 201 });
}
