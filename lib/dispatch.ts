// Sevk fişi: müşteriye sevk edilen kalemler (açık siparişlerden ve/veya siparişsiz) tek fişte.
// - Sipariş kalemleri siparişin sevkiyatı olarak kaydedilir (saveShipment kuralları: kalan, fazla sevk sınırı, son sevkiyat).
// - "Cari hesaba işle" ile fişin tamamı tek satış (Invoice) olarak müşteriye yazılır: KDV, stok düşümü satışla aynı.
// - Fiyatı eksik kalem varsa ya da kullanıcının fiyat yetkisi yoksa fiş "taslak" kalır; yetkili kullanıcı sonradan işler.
// - Çift işleme yok: tamamı "Satışa Çevir" ile faturalanmış siparişin kalemi tekrar işlenmez; hesaba işlenmiş sevkiyatı olan
//   sipariş "Satışa Çevir" ile ikinci kez faturalanamaz (mark-converted).
import { sizeWord } from '@/lib/sizes';
import { prisma } from '@/lib/prisma';
import { nowUtc, parseDateInput, parseDocDate } from '@/lib/time';
import { nextDocumentNumber, documentYear } from '@/lib/doc-number';
import { canPrice, resolvePrices } from '@/lib/dispatch-prices';
import { createSaleInvoice } from '@/lib/sale-invoice';
import { saveShipment } from '@/lib/order-notify';
import { remainingLines, remainingSizes, shipLines, shippedSizesSoFar, shippedSoFar } from '@/lib/shipment';
import type { ShipLine } from '@/lib/shipment';
import { cleanQuantity } from '@/lib/order-units';
import { dispatchTotals } from '@/lib/dispatch-print-html';
import { deleteSaleInvoice } from '@/lib/invoice-delete';
import { isPlate, isTckn, normalizePlate } from '@/lib/einvoice/validators';
import { LOCKED_MESSAGE, PORTAL_DELETED, invoiceLocked } from '@/lib/einvoice/lock';
import { DESPATCH_LOCKED_MESSAGE, despatchLocked } from '@/lib/einvoice/despatch-send';
import { hasFullAccess } from '@/lib/access';

export type DispatchLine = {
  productId?: string | null; code?: string | null; name: string; unit?: string | null; qty: number;
  unitPrice?: number | null; priceSource?: 'special' | 'list' | 'manual' | null;
  orderId?: string | null; orderLineIndex?: number | null; invoiced?: boolean;
  /** Numara numara sevk (G-21/G-23): numara → çift; qty bunların toplamıdır */
  sizes?: Record<string, number> | null;
  /** Kalemin rengi (sipariş kaleminden ya da elle) */
  color?: string | null;
};
type User = { id?: string; companyId: string; role?: string; allowedPages?: string[]; name?: string | null };
type Fail = { ok: false; error: string; status: number; code?: string };

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Sipariş kaleminin rengi: paket siparişte kalemin kendi rengi, tekli siparişte siparişin rengi */
export function orderLineColor(o: { orderItems?: unknown; color?: string | null }, index: number): string | null {
  const items = Array.isArray(o.orderItems) ? (o.orderItems as any[]) : [];
  const c = items.length ? items[index]?.color : o.color;
  return typeof c === 'string' && c.trim() ? c.trim().slice(0, 200) : null;
}

/** Müşterinin açık siparişlerinin kalan kalemleri (sevk ekranı için) */
export async function openLines(user: User, customerId: string, excludeDispatchId?: string) {
  const found = await prisma.soleOrder.findMany({
    where: {
      companyId: user.companyId, customerId,
      // Düzenlemede: bu fişle "Sevk Edildi" olmuş sipariş de listelenir
      OR: [{ status: { notIn: ['SHIPPED', 'CANCELLED'] } }, ...(excludeDispatchId ? [{ status: 'SHIPPED' as const, shipments: { some: { dispatchId: excludeDispatchId } } }] : [])],
    },
    select: {
      id: true, orderNo: true, status: true, createdAt: true, requestedDeliveryDate: true, confirmedDeliveryDate: true, invoiceId: true,
      orderItems: true, sizeDistribution: true, unit: true, totalQuantity: true, productId: true, productCode: true, color: true,
      product: { select: { name: true, code: true } },
      shipments: { select: { items: true, invoiceId: true, dispatchId: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  const orders = found.map(o => ({ ...o, shipments: o.shipments.filter(x => !excludeDispatchId || x.dispatchId !== excludeDispatchId) }));
  const ids = orders.flatMap(o => shipLines(o).map(l => l.productId).filter((x): x is string => !!x));
  const prices = canPrice(user) ? await resolvePrices(user.companyId, customerId, ids) : {};
  return orders.map(o => ({
    orderId: o.id, orderNo: o.orderNo, status: o.status, invoiced: !!o.invoiceId,
    termin: o.confirmedDeliveryDate ?? o.requestedDeliveryDate,
    lines: remainingLines(shipLines(o), shippedSoFar(o.shipments)).filter(l => l.remaining > 0).map(l => ({
      orderLineIndex: l.index, productId: l.productId, code: l.productCode, name: l.productName || l.productCode, unit: l.unit,
      ordered: l.ordered, remaining: l.remaining, color: orderLineColor(o, l.index),
      price: l.productId ? prices[l.productId] ?? null : null,
      // Numara başına kalan (numarasız eski sevkiyatı olan kalemde null: toplam girilir)
      sizes: remainingSizes(l, shippedSizesSoFar(o.shipments)),
    })),
  })).filter(o => o.lines.length);
}

type Prepared = {
  customerId: string; currency: string; date: Date; vatRate: number; lines: DispatchLine[];
  orders: Array<{ id: string; status: string; orderNo: string; invoiceId: string | null; orderItems: unknown; sizeDistribution: unknown; unit: string | null; totalQuantity: number; productId: string | null; productCode: string | null; color?: string | null; product: { name: string; code: string | null } | null; shipments: Array<{ items: unknown }> }>;
  header: { carrier: string | null; vehiclePlate: string | null; driverName: string | null; driverTckn: string | null; notes: string | null };
};

/** Girdiyi doğrular ve fiş kalemlerini kurar. excludeDispatchId: düzenlenen fişin kendi sevkiyatları kalandan düşülmez. */
type Exclude = { excludeDispatchId?: string; excludeShipmentId?: string };

/** Fiş kalemindeki numara girdisi: geçerliyse temiz dağılım, numara takibi yoksa null */
function lineSizes(raw: unknown, sl: ShipLine, prior: ReturnType<typeof shippedSizesSoFar>, label: string): { sizes: Record<string, number> | null } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { sizes: null };
  const rs = remainingSizes(sl, prior);
  if (!rs || !sl.sizes) return { sizes: null };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === '' || v === null || v === undefined) continue;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return { error: `${label} ${k} ${sizeWord(sl.unit)}: geçerli bir ${sl.unit} sayısı girin` };
    if (!(k in sl.sizes)) return { error: `${label}: ${k} ${sizeWord(sl.unit)} siparişte yok` };
    if (n > 0) out[k] = n;
  }
  return { sizes: out };
}

async function prepareDispatch(user: User, body: any, ex: Exclude = {}): Promise<{ ok: true; p: Prepared } | Fail> {
  const { excludeDispatchId, excludeShipmentId } = ex;
  const customerId = str(body?.customerId, 64);
  if (!customerId) return { ok: false, error: 'Müşteri seçin', status: 400 };
  const customer = await prisma.customer.findFirst({ where: { id: customerId, companyId: user.companyId }, select: { id: true, currency: true } });
  if (!customer) return { ok: false, error: 'Müşteri bulunamadı', status: 404 };
  const raw: any[] = Array.isArray(body?.lines) ? body.lines : [];
  if (!raw.length) return { ok: false, error: 'Sevk edilecek en az bir kalem seçin', status: 400 };
  if (raw.length > 200) return { ok: false, error: 'Bir fişte en fazla 200 kalem olabilir', status: 400 };
  const date = body?.date ? parseDocDate(body.date) : nowUtc();
  if (!date) return { ok: false, error: 'Tarih geçersiz', status: 400 };
  const vatRate = Number(body?.vatRate ?? 0);
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) return { ok: false, error: 'KDV oranı 0 ile 100 arasında olmalı', status: 400 };

  // Ürünler ve siparişler firmaya (ve sipariş müşteriye) ait olmalı
  const productIds = Array.from(new Set(raw.map(l => l?.productId).filter((x): x is string => typeof x === 'string' && !!x)));
  const products = productIds.length
    ? await prisma.product.findMany({ where: { companyId: user.companyId, id: { in: productIds } }, select: { id: true, name: true, code: true, unit: true } })
    : [];
  if (products.length !== productIds.length) return { ok: false, error: 'Ürün bulunamadı', status: 404 };
  const orderIds = Array.from(new Set(raw.map(l => l?.orderId).filter((x): x is string => typeof x === 'string' && !!x)));
  const found = orderIds.length
    ? await prisma.soleOrder.findMany({
        where: { companyId: user.companyId, id: { in: orderIds } },
        select: { id: true, customerId: true, status: true, invoiceId: true, orderNo: true, orderItems: true, sizeDistribution: true, unit: true, totalQuantity: true, productId: true, productCode: true, color: true, product: { select: { name: true, code: true } }, shipments: { select: { id: true, items: true, dispatchId: true } } },
      })
    : [];
  if (found.length !== orderIds.length) return { ok: false, error: 'Sipariş bulunamadı', status: 404 };
  if (found.some(o => o.customerId !== customerId)) return { ok: false, error: 'Sipariş bu müşteriye ait değil', status: 400 };
  // Düzenlemede: bu fişle "Sevk Edildi" olmuş sipariş açık sayılır
  const excluded = (x: { id: string; dispatchId: string | null }) => (!!excludeDispatchId && x.dispatchId === excludeDispatchId) || (!!excludeShipmentId && x.id === excludeShipmentId);
  const mineShipped = (o: (typeof found)[number]) => o.shipments.some(excluded);
  if (found.some(o => o.status === 'CANCELLED' || (o.status === 'SHIPPED' && !mineShipped(o)))) return { ok: false, error: 'Sevk edilmiş ya da iptal edilmiş siparişe sevk girilemez', status: 400 };
  const orders = found.map(o => ({ ...o, shipments: o.shipments.filter(x => !excluded(x)) }));

  // Sipariş kaleminin ürünü (istemci productId göndermese de fiyat ve stok için kullanılır)
  const lineProductIds = raw.flatMap(l => {
    const o = l?.orderId ? orders.find(x => x.id === l.orderId) : null;
    const sl = o ? shipLines(o).find(s => s.index === Number(l.orderLineIndex)) : null;
    return sl?.productId && !productIds.includes(sl.productId) ? [sl.productId] : [];
  });
  if (lineProductIds.length) {
    products.push(...await prisma.product.findMany({ where: { companyId: user.companyId, id: { in: Array.from(new Set(lineProductIds)) } }, select: { id: true, name: true, code: true, unit: true } }));
  }
  const pricing = canPrice(user);
  const resolved = await resolvePrices(user.companyId, customerId, products.map(x => x.id));
  const lines: DispatchLine[] = [];
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i] ?? {};
    const order = l.orderId ? orders.find(o => o.id === l.orderId) : null;
    const sl = order ? shipLines(order).find(s => s.index === Number(l.orderLineIndex)) : null;
    if (order && !sl) return { ok: false, error: `${i + 1}. kalem: sipariş kalemi bulunamadı`, status: 400 };
    const pid = l.productId || sl?.productId || null;
    const p = pid ? products.find(x => x.id === pid) : null;
    const unit = sl?.unit ?? p?.unit ?? str(l.unit, 20) ?? 'adet';
    // Numara numara girildiyse miktar numaraların toplamıdır
    const sz = order && sl ? lineSizes(l.sizes, sl, shippedSizesSoFar(order.shipments), `${order.orderNo} · ${sl.productCode || sl.productName || 'Kalem'}`) : { sizes: null };
    if ('error' in sz) return { ok: false, error: sz.error, status: 400 };
    const qtyRaw = sz.sizes ? Object.values(sz.sizes).reduce((a, b) => a + b, 0) : Number(String(l.qty ?? '').replace(',', '.'));
    const qty = cleanQuantity(qtyRaw, unit);
    if (qty == null || qty <= 0) return { ok: false, error: `${i + 1}. kalem: miktar geçersiz`, status: 400 };
    // Boş ad ('') bir sonraki kaynağa düşer: ürünü olmayan, yalnız kodlu sipariş kalemi de fişe girer
    const name = str(l.name, 200) || sl?.productName || p?.name || sl?.productCode || null;
    // Renk: formda girilen; boşsa sipariş kaleminin rengi
    const color = str(l.color, 200) ?? (order && sl ? orderLineColor(order, sl.index) : null);
    if (!name) return { ok: false, error: `${i + 1}. kalem: ürün adı boş`, status: 400 };
    // Fiyat: yetkili kullanıcı elle girebilir; değilse yalnızca kayıtlı fiyat kullanılır
    const manual = pricing && l.unitPrice !== undefined && l.unitPrice !== null && l.unitPrice !== '' ? Number(String(l.unitPrice).replace(',', '.')) : null;
    if (manual != null && (!Number.isFinite(manual) || manual < 0 || manual > 1e9)) return { ok: false, error: `${i + 1}. kalem: fiyat geçersiz`, status: 400 };
    const reg = p ? resolved[p.id] : undefined;
    const unitPrice = manual ?? reg?.unitPrice ?? null;
    const priceSource = manual != null ? (reg && Math.abs(reg.unitPrice - manual) < 1e-6 ? reg.source : 'manual') : reg?.source ?? null;
    lines.push({
      productId: p?.id ?? null, code: str(l.code, 50) ?? sl?.productCode ?? p?.code ?? null, name, unit, qty, unitPrice, priceSource,
      orderId: order?.id ?? null, orderLineIndex: sl ? sl.index : null, invoiced: !!order?.invoiceId,
      ...(sz.sizes ? { sizes: sz.sizes } : {}),
      ...(color ? { color } : {}),
    });
  }

  // Sipariş kalemleri: aynı kalem iki kez seçilmesin (fazla sevke sınır yok)
  for (const o of orders) {
    const idx = lines.filter(l => l.orderId === o.id).map(l => l.orderLineIndex);
    if (new Set(idx).size !== idx.length) return { ok: false, error: `${o.orderNo}: aynı kalem iki kez seçildi`, status: 400 };
  }
  // e-İrsaliye şoför TCKN: boş ya da 11 hane
  const driverTckn = typeof body?.driverTckn === 'string' ? body.driverTckn.replace(/\D/g, '') : '';
  if (driverTckn && !isTckn(driverTckn)) return { ok: false, error: 'Şoför TC Kimlik No geçersiz', status: 400 };
  return {
    ok: true,
    p: {
      customerId, currency: customer.currency ?? 'TRY', date, vatRate, lines, orders,
      header: { carrier: str(body?.carrier, 100), vehiclePlate: str(body?.vehiclePlate, 20), driverName: str(body?.driverName, 100), driverTckn: driverTckn || null, notes: str(body?.notes, 500) },
    },
  };
}

/** Fişin sipariş kalemlerini siparişlerin sevkiyatı olarak yazar (seçilmeyen kalem 0; son sevkiyat kalan bitince otomatik) */
async function writeShipments(dispatch: { id: string; no: string; notes: string | null }, p: Prepared) {
  let notes = dispatch.notes;
  for (const o of p.orders) {
    const mine = p.lines.filter(l => l.orderId === o.id);
    const fresh = await prisma.soleOrder.findUniqueOrThrow({ where: { id: o.id }, select: { id: true, status: true, orderItems: true, sizeDistribution: true, unit: true, totalQuantity: true, productId: true, productCode: true, shipments: { select: { items: true } } } });
    // Kalemin kalanının tamamı sevk ediliyorsa numara dağılımı da (kalan numaralar) yazılır; kısmi miktarda toplam izlenir
    const lines = shipLines(fresh);
    const rem = remainingLines(lines, shippedSoFar(fresh.shipments));
    const priorSizes = shippedSizesSoFar(fresh.shipments);
    const items = lines.map(s => {
      const dl = mine.find(l => l.orderLineIndex === s.index);
      if (dl?.sizes) return { index: s.index, sizes: dl.sizes };
      const qty = dl?.qty ?? 0;
      const rs = remainingSizes(s, priorSizes);
      const left = rem.find(r => r.index === s.index)?.remaining ?? 0;
      if (rs && qty > 0 && Math.abs(qty - left) < 1e-9) return { index: s.index, sizes: rs };
      return { index: s.index, shipped: qty };
    });
    const r = await saveShipment(fresh, {
      shipmentDate: p.date.toISOString(), mode: 'new', deliveryNoteNo: dispatch.no,
      carrier: p.header.carrier, trackingNo: p.header.vehiclePlate, notes: p.header.notes, items,
    });
    if ('error' in r) {
      notes = [notes, `Uyarı: ${o.orderNo} sevkiyatı kaydedilemedi (${r.error})`].filter(Boolean).join(' · ');
      await prisma.dispatch.update({ where: { id: dispatch.id }, data: { notes } });
      continue;
    }
    await prisma.orderShipment.update({ where: { id: r.shipment.id }, data: { dispatchId: dispatch.id } });
  }
}

/**
 * Fişin etkilerini geri alır: bağlı satış silinir (stok geri gelir), sipariş sevkiyatları silinir,
 * bu fişle "Sevk Edildi" olan sipariş kalanı varsa "Sevkiyata Hazır"a döner.
 */
async function revertDispatch(user: User & { companyType?: string | null }, d: { id: string; no: string; invoiceId: string | null; fromInvoice?: boolean }, reason: string) {
  const shipments = await prisma.orderShipment.findMany({ where: { dispatchId: d.id }, select: { id: true, orderId: true } });
  await prisma.$transaction(async tx => {
    // Satış ekranından açılan fiş (G-37): satış ayrı kayıttır, silinmez; satıştaki irsaliye bilgisi kaldırılır
    if (d.invoiceId && d.fromInvoice) {
      if (!(await invoiceLocked(d.invoiceId, tx))) await tx.invoice.updateMany({ where: { id: d.invoiceId, companyId: user.companyId }, data: { irsaliyeNo: null, sevkTarihi: null } });
    } else if (d.invoiceId) await deleteSaleInvoice(tx, user, d.invoiceId);
    await tx.orderShipment.deleteMany({ where: { dispatchId: d.id } });
    for (const orderId of Array.from(new Set(shipments.map(s => s.orderId)))) {
      const o = await tx.soleOrder.findUnique({ where: { id: orderId }, select: { id: true, status: true, orderItems: true, unit: true, totalQuantity: true, productId: true, productCode: true, product: { select: { name: true, code: true } }, shipments: { select: { items: true } } } });
      if (!o || o.status !== 'SHIPPED') continue;
      const open = remainingLines(shipLines(o), shippedSoFar(o.shipments)).some(l => l.remaining > 0);
      if (open) await tx.soleOrder.update({ where: { id: o.id }, data: { status: 'READY_FOR_SHIPMENT', statusHistory: { create: { status: 'READY_FOR_SHIPMENT', note: `Sevk fişi ${d.no} ${reason}` } } } });
    }
  });
}

/** Fişin silinip düzenlenebilmesi için kontroller (yetki). Tahsilatlar cariye ait; fiş silinse de caride kalır. */
async function editable(user: User, id: string, opts: { gibDeleted?: boolean } = {}): Promise<{ ok: true; d: any } | Fail> {
  const d = await prisma.dispatch.findFirst({ where: { id, companyId: user.companyId }, include: { invoice: { select: { id: true, invoiceNo: true } }, edocument: { select: { id: true, status: true } } } });
  if (!d) return { ok: false, error: 'Sevk fişi bulunamadı', status: 404 };
  // e-İrsaliyesi gönderilmiş fiş değiştirilemez; silme yalnız "GİB portalında sildim" onayıyla (yönetici)
  if (despatchLocked(d.edocument)) {
    if (!opts.gibDeleted) return { ok: false, error: DESPATCH_LOCKED_MESSAGE, status: 409, code: 'EDESPATCH_LOCKED' };
    if (!hasFullAccess(user as any)) return { ok: false, error: 'e-İrsaliyeli fişi yalnız firma yöneticisi silebilir', status: 403 };
  }
  if (d.status === 'POSTING') return { ok: false, error: 'Fiş şu an hesaba işleniyor; biraz sonra tekrar deneyin', status: 409 };
  if (d.invoice && !canPrice(user)) return { ok: false, error: 'Hesaba işlenmiş fişi yalnızca yöneticiniz değiştirebilir', status: 403 };
  if (!d.fromInvoice && await invoiceLocked(d.invoiceId)) return { ok: false, error: LOCKED_MESSAGE, status: 409 };
  return { ok: true, d };
}

/** Sevk fişini oluşturur; post=true ise (fiyatlar tamamsa ve yetki varsa) satış açar */
export async function createDispatch(user: User, body: any): Promise<{ ok: true; dispatch: any; posted: boolean; reason?: string; negativeStock: any[] } | Fail> {
  const prep = await prepareDispatch(user, body);
  if (!prep.ok) return prep;
  const { p } = prep;
  const totals = dispatchTotals(p.lines.filter(l => !l.invoiced).map(l => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice })), p.vatRate);
  const dispatch = await prisma.$transaction(async tx => {
    const no = await nextDocumentNumber('dispatch', user.companyId, `SVK-${documentYear(p.date)}-`, { db: tx });
    return tx.dispatch.create({
      data: {
        companyId: user.companyId, customerId: p.customerId, no, date: p.date, currency: p.currency, vatRate: p.vatRate, ...p.header,
        lines: p.lines as any, subtotal: totals.subtotal, total: totals.total, status: 'DRAFT', createdById: user.id ?? null,
      },
    });
  });
  await writeShipments(dispatch, p);
  return finish(user, dispatch.id, !!body?.post);
}

/**
 * Sipariş ekranından girilen sevkiyat için sevk fişi açar (G-23). Fiş, sevkiyatın kalemleri ve numaralarıyla kurulur;
 * sevkiyat yeniden yazılmaz, fişe bağlanır (müşteriye ikinci bildirim gitmez). post: fiyatlar tamsa cariye işlenir.
 * Fiş açıldıktan sonra sevkiyat fişe aittir: düzenleme ve silme sevk fişinden yapılır.
 */
export async function dispatchFromShipment(user: User, orderId: string, shipmentId: string, opts: { post?: boolean } = {}): Promise<{ ok: true; dispatch: any; posted: boolean; reason?: string; negativeStock: any[] } | Fail> {
  const order = await prisma.soleOrder.findFirst({
    where: { id: orderId, companyId: user.companyId },
    select: { id: true, customerId: true, invoiceId: true, company: { select: { vatRate: true } }, shipments: { where: { id: shipmentId }, select: { id: true, items: true, shipmentDate: true, deliveryNoteNo: true, carrier: true, trackingNo: true, notes: true, dispatchId: true, invoiceId: true } } },
  });
  if (!order) return { ok: false, error: 'Sipariş bulunamadı', status: 404 };
  const sh = order.shipments[0];
  if (!sh) return { ok: false, error: 'Sevkiyat bulunamadı', status: 404 };
  if (sh.dispatchId) return { ok: false, error: 'Bu sevkiyatın sevk fişi zaten var', status: 409 };
  if (sh.invoiceId) return { ok: false, error: 'Bu sevkiyat cariye işlendi', status: 409 };
  if (order.invoiceId) return { ok: false, error: 'Sipariş "Satışa çevir" ile faturalandı; sevkiyatı ayrıca cariye işlenemez', status: 409 };
  const items = (Array.isArray(sh.items) ? sh.items : []) as any[];
  const lines = items.filter(i => Number(i?.shipped) > 0).map(i => ({
    orderId: order.id, orderLineIndex: Number(i.index), qty: Number(i.shipped),
    ...(i?.sentSizes && typeof i.sentSizes === 'object' ? { sizes: i.sentSizes } : {}),
  }));
  if (!lines.length) return { ok: false, error: 'Sevkiyatta sevk edilen kalem yok', status: 400 };
  const prep = await prepareDispatch(user, {
    customerId: order.customerId, date: sh.shipmentDate.toISOString(), vatRate: order.company?.vatRate ?? 0, lines,
    carrier: sh.carrier, vehiclePlate: sh.trackingNo, notes: sh.notes,
  }, { excludeShipmentId: sh.id });
  if (!prep.ok) return prep;
  const { p } = prep;
  // Fiş tarihi sevkiyatın tarihidir (gün içindeki saat korunur)
  p.date = sh.shipmentDate;
  const totals = dispatchTotals(p.lines.filter(l => !l.invoiced).map(l => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice })), p.vatRate);
  const dispatch = await prisma.$transaction(async tx => {
    // Aynı anda iki istek: sevkiyatı önce sahiplenen fiş açar
    const no = await nextDocumentNumber('dispatch', user.companyId, `SVK-${documentYear(p.date)}-`, { db: tx });
    const d = await tx.dispatch.create({
      data: {
        companyId: user.companyId, customerId: p.customerId, no, date: p.date, currency: p.currency, vatRate: p.vatRate, ...p.header,
        lines: p.lines as any, subtotal: totals.subtotal, total: totals.total, status: 'DRAFT', createdById: user.id ?? null,
      },
    });
    const claimed = await tx.orderShipment.updateMany({ where: { id: sh.id, dispatchId: null, invoiceId: null }, data: { dispatchId: d.id, deliveryNoteNo: sh.deliveryNoteNo || no } });
    if (!claimed.count) throw new Error('SHIPMENT_TAKEN');
    return d;
  }).catch(e => { if (e?.message === 'SHIPMENT_TAKEN') return null; throw e; });
  if (!dispatch) return { ok: false, error: 'Bu sevkiyatın sevk fişi az önce açıldı', status: 409 };
  return finish(user, dispatch.id, !!opts.post);
}

/** Sipariş ekranından "Cariye işle": fiş yoksa açılır, sonra (eksik fiyatlar verilerek) cariye işlenir */
export async function postShipment(user: User, orderId: string, shipmentId: string, prices?: Record<string, unknown>): Promise<{ ok: true; dispatchId: string; posted: boolean; reason?: string; invoice?: any; negativeStock: any[] } | Fail> {
  const sh = await prisma.orderShipment.findFirst({ where: { id: shipmentId, orderId, order: { companyId: user.companyId } }, select: { id: true, dispatchId: true, invoiceId: true } });
  if (!sh) return { ok: false, error: 'Sevkiyat bulunamadı', status: 404 };
  if (sh.invoiceId) return { ok: false, error: 'Bu sevkiyat cariye işlendi', status: 409 };
  if (!canPrice(user)) return { ok: false, error: 'Fiyat yetkiniz olmadığı için cariye işlenemez; yöneticiniz işleyebilir', status: 403 };
  let dispatchId = sh.dispatchId;
  if (!dispatchId) {
    const r = await dispatchFromShipment(user, orderId, shipmentId, { post: false });
    if (!r.ok) return r;
    dispatchId = r.dispatch.id as string;
  }
  const r = await postDispatch(user, dispatchId, prices);
  if (!r.ok) {
    // Fiyat eksikliği gibi nedenlerde fiş taslak kalır; ekran nedeni ve fişi gösterir
    if (r.status === 400) return { ok: true, dispatchId, posted: false, reason: r.error, negativeStock: [] };
    return r;
  }
  return { ok: true, dispatchId, posted: true, invoice: r.invoice, negativeStock: r.negativeStock };
}

/** Sevk fişini düzenler: önce yeni girdi doğrulanır, sonra eski etkiler geri alınıp fiş aynı numarayla yeniden yazılır */
export async function updateDispatch(user: User & { companyType?: string | null }, id: string, body: any): Promise<{ ok: true; dispatch: any; posted: boolean; reason?: string; negativeStock: any[] } | Fail> {
  const chk = await editable(user, id);
  if (!chk.ok) return chk;
  const old = chk.d;
  if (old.fromInvoice) return { ok: false, error: FROM_INVOICE_EDIT_MESSAGE, status: 409, code: 'FROM_INVOICE' };
  const prep = await prepareDispatch(user, body, { excludeDispatchId: id });
  if (!prep.ok) return prep;
  const { p } = prep;
  await revertDispatch(user, old, 'düzenlendi');
  const totals = dispatchTotals(p.lines.filter(l => !l.invoiced).map(l => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice })), p.vatRate);
  const dispatch = await prisma.dispatch.update({
    where: { id },
    data: {
      customerId: p.customerId, date: p.date, currency: p.currency, vatRate: p.vatRate, ...p.header,
      lines: p.lines as any, subtotal: totals.subtotal, total: totals.total, status: 'DRAFT', invoiceId: null,
    },
  });
  await writeShipments(dispatch, p);
  return finish(user, id, !!body?.post);
}

/** Sevk fişini siler: bağlı satış ve sipariş sevkiyatları geri alınır */
export async function deleteDispatch(user: User & { companyType?: string | null }, id: string, opts: { gibDeleted?: boolean } = {}): Promise<{ ok: true; no: string } | Fail> {
  const chk = await editable(user, id, opts);
  if (!chk.ok) return chk;
  await revertDispatch(user, chk.d, 'silindi');
  await prisma.$transaction(async tx => {
    // e-İrsaliye kaydı geçmişte kalır (numara yeniden kullanılmaz); fişle bağı kopar
    if (chk.d.edocument) {
      const locked = despatchLocked(chk.d.edocument);
      await tx.eDocument.update({
        where: { id: chk.d.edocument.id },
        data: { dispatchId: null, ...(locked ? { status: PORTAL_DELETED, message: `GİB portalında silindi; sevk fişi ${chk.d.no} silindi` } : {}) },
      });
    }
    await tx.dispatch.delete({ where: { id } });
  });
  return { ok: true, no: chk.d.no };
}

/**
 * G-27 B-5: siparişin bir sevkiyatını siler. Sevk fişine bağlıysa fiş (fişteki diğer siparişlerin sevkiyatları dahil) silinir;
 * cariye işlendiyse satış da silinir ve stok geri gelir. Kalan yeniden açılır (sevk edilmiş sipariş "Sevkiyata Hazır"a döner).
 */
export async function deleteShipment(user: User & { companyType?: string | null }, orderId: string, shipmentId: string): Promise<{ ok: true; dispatchNo?: string } | Fail> {
  const sh = await prisma.orderShipment.findFirst({ where: { id: shipmentId, orderId, order: { companyId: user.companyId } }, select: { id: true, dispatchId: true, invoiceId: true, order: { select: { invoiceId: true } } } });
  if (!sh) return { ok: false, error: 'Sevkiyat bulunamadı', status: 404 };
  if (sh.dispatchId) {
    const r = await deleteDispatch(user, sh.dispatchId);
    return r.ok ? { ok: true, dispatchNo: r.no } : r;
  }
  // Fişsiz eski sevkiyat: kendi satışı varsa (siparişin "Satışa Çevir" faturası değil) o da silinir
  const ownSale = sh.invoiceId && sh.invoiceId !== sh.order.invoiceId ? sh.invoiceId : null;
  if (ownSale && !canPrice(user)) return { ok: false, error: 'Cariye işlenmiş sevkiyatı yalnızca yöneticiniz silebilir', status: 403 };
  if (await invoiceLocked(ownSale)) return { ok: false, error: LOCKED_MESSAGE, status: 409 };
  await prisma.$transaction(async tx => {
    if (ownSale) await deleteSaleInvoice(tx, user, ownSale);
    await tx.orderShipment.delete({ where: { id: sh.id } });
    const o = await tx.soleOrder.findUnique({ where: { id: orderId }, select: { id: true, status: true, orderItems: true, unit: true, totalQuantity: true, productId: true, productCode: true, product: { select: { name: true, code: true } }, shipments: { select: { items: true } } } });
    if (o?.status === 'SHIPPED' && remainingLines(shipLines(o), shippedSoFar(o.shipments)).some(l => l.remaining > 0)) {
      await tx.soleOrder.update({ where: { id: o.id }, data: { status: 'READY_FOR_SHIPMENT', statusHistory: { create: { status: 'READY_FOR_SHIPMENT', note: 'Sevkiyat silindi' } } } });
    }
  });
  return { ok: true };
}

async function finish(user: User, id: string, post: boolean) {
  let posted = false; let reason: string | undefined; let negativeStock: any[] = [];
  if (post) {
    const res = await postDispatch(user, id);
    if (res.ok) { posted = true; negativeStock = res.negativeStock; } else reason = res.error;
  }
  const fresh = await prisma.dispatch.findUnique({ where: { id }, include: { invoice: { select: { id: true, invoiceNo: true } } } });
  return { ok: true as const, dispatch: fresh, posted, reason, negativeStock };
}

export const FROM_INVOICE_EDIT_MESSAGE = 'Bu sevk fişi satış ekranından e-İrsaliye için açıldı; kalemleri satıştan gelir. Değişiklik için satışı düzenleyin.';

export type Transport = {
  date?: unknown; carrier?: unknown; vehiclePlate?: unknown; driverName?: unknown; driverTckn?: unknown; notes?: unknown;
  carrierTaxId?: unknown; carrierTitle?: unknown; carrierCity?: unknown; carrierDistrict?: unknown; trailerPlate?: unknown;
  invoiceRefNo?: unknown; invoiceRefDate?: unknown;
};
type TransportFields = {
  date?: Date; carrier: string | null; vehiclePlate: string | null; driverName: string | null; driverTckn: string | null; notes: string | null;
  carrierTaxId: string | null; carrierTitle: string | null; carrierCity: string | null; carrierDistrict: string | null; trailerPlate: string | null;
  invoiceRefNo: string | null; invoiceRefDate: Date | null;
};

/** Taşıma bilgilerini temizler ve doğrular (tarih verilmediyse date alanı dönmez) */
export function transportData(t: Transport): { data: TransportFields } | { error: string } {
  let date: Date | undefined;
  if (t.date) {
    const d = parseDocDate(t.date as any);
    if (!d) return { error: 'Sevk tarihi geçersiz' };
    date = d;
  }
  const driverTckn = typeof t.driverTckn === 'string' ? t.driverTckn.replace(/\D/g, '') : '';
  if (driverTckn && !isTckn(driverTckn)) return { error: 'Şoför TC Kimlik No geçersiz' };
  const plate = str(t.vehiclePlate, 20);
  const trailer = str(t.trailerPlate, 20);
  if (trailer && !isPlate(normalizePlate(trailer))) return { error: 'Dorse plakası geçersiz (ör. 34 ABC 123)' };

  // Taşıyıcı firma: vergi no verildiyse unvan, il ve ilçe de gerekir (e-İrsaliyede taşıyıcı adresi zorunlu)
  const carrier = str(t.carrier, 100);
  const carrierTaxId = typeof t.carrierTaxId === 'string' ? t.carrierTaxId.replace(/\s/g, '') : '';
  const carrierTitle = str(t.carrierTitle, 200) ?? carrier;
  const carrierCity = str(t.carrierCity, 60), carrierDistrict = str(t.carrierDistrict, 60);
  if (carrierTaxId) {
    if (!/^\d{10,11}$/.test(carrierTaxId)) return { error: 'Taşıyıcı firmanın vergi no\'su 10 (VKN) ya da 11 (TCKN) hane olmalı' };
    if (!carrierTitle) return { error: 'Taşıyıcı firmanın unvanını yazın' };
    if (!carrierCity || !carrierDistrict) return { error: 'Taşıyıcı firmanın il ve ilçesini yazın' };
  }

  // Önceden düzenlenmiş fatura: no ve tarih birlikte
  const invoiceRefNo = str(t.invoiceRefNo, 40)?.toLocaleUpperCase('tr-TR') ?? null;
  let invoiceRefDate: Date | null = null;
  if (t.invoiceRefDate) {
    invoiceRefDate = parseDocDate(t.invoiceRefDate as any);
    if (!invoiceRefDate) return { error: 'Fatura tarihi geçersiz' };
  }
  if (!!invoiceRefNo !== !!invoiceRefDate) return { error: 'Fatura bilgisi için fatura no ve tarihini birlikte yazın' };

  return {
    data: {
      ...(date ? { date } : {}),
      carrier, vehiclePlate: plate ? plate.toLocaleUpperCase('tr-TR') : null, driverName: str(t.driverName, 100),
      driverTckn: driverTckn || null, notes: str(t.notes, 500),
      carrierTaxId: carrierTaxId || null, carrierTitle: carrierTaxId ? carrierTitle : null,
      carrierCity: carrierTaxId ? carrierCity : null, carrierDistrict: carrierTaxId ? carrierDistrict : null,
      trailerPlate: trailer ? normalizePlate(trailer) : null, invoiceRefNo, invoiceRefDate,
    },
  };
}

/**
 * e-İrsaliye penceresinden gelen taşıma bilgilerini sevk fişine yazar (yalnız e-İrsaliyesi kilitli değilken).
 * Kalemler, müşteri ve tutarlar değişmez.
 */
export async function updateDispatchTransport(user: User, dispatchId: string, t: Transport): Promise<{ ok: true } | Fail> {
  const d = await prisma.dispatch.findFirst({ where: { id: dispatchId, companyId: user.companyId }, select: { id: true, status: true, edocument: { select: { status: true, documentNo: true } } } });
  if (!d) return { ok: false, error: 'Sevk fişi bulunamadı', status: 404 };
  if (d.status === 'CANCELLED') return { ok: false, error: 'İptal edilmiş fiş gönderilemez', status: 400 };
  if (despatchLocked(d.edocument)) return { ok: false, error: `Bu fişin e-İrsaliyesi zaten gönderildi (${d.edocument!.documentNo})`, status: 409 };
  const tr = transportData(t);
  if ('error' in tr) return { ok: false, error: tr.error, status: 400 };
  await prisma.dispatch.update({ where: { id: d.id }, data: tr.data });
  return { ok: true };
}

/**
 * G-37: satış ekranından e-İrsaliye. Satışın kalemleriyle "hesaba işlenmiş" bir sevk fişi açar (ya da daha önce açılmış,
 * gönderilmemiş fişi satışın güncel kalemleri ve yeni taşıma bilgileriyle günceller). Stok ve cari satışta işlendiği
 * için fiş ikinci kez işlemez. Dönen fiş e-İrsaliye olarak gönderilmeye hazırdır.
 */
export async function dispatchFromInvoice(user: User, invoiceId: string, t: Transport): Promise<{ ok: true; dispatch: { id: string; no: string } } | Fail & { dispatchId?: string }> {
  const inv = await prisma.invoice.findFirst({
    where: { id: invoiceId, companyId: user.companyId },
    include: {
      items: { include: { product: { select: { code: true, unit: true } } } },
      dispatch: { include: { edocument: { select: { status: true, documentNo: true } } } },
    },
  });
  if (!inv) return { ok: false, error: 'Satış bulunamadı', status: 404 };
  if (inv.isReturn) return { ok: false, error: 'İade faturası için e-İrsaliye kesilmez', status: 400 };
  const existing = inv.dispatch;
  if (existing && !existing.fromInvoice) {
    return { ok: false, error: `Bu satış ${existing.no} sevk fişinden açıldı; e-İrsaliye o fişten gönderilir`, status: 409, code: 'HAS_DISPATCH', dispatchId: existing.id };
  }
  if (existing && despatchLocked(existing.edocument)) {
    return { ok: false, error: `Bu satışın e-İrsaliyesi zaten gönderildi (${existing.edocument!.documentNo})`, status: 409, code: 'EDESPATCH_SENT', dispatchId: existing.id };
  }
  const tr = transportData(t);
  if ('error' in tr) return { ok: false, error: tr.error, status: 400 };
  const date = tr.data.date ?? nowUtc();
  const lines: DispatchLine[] = inv.items.filter(it => it.quantity > 0).map(it => ({
    productId: it.productId, code: it.product?.code ?? null, name: it.description,
    unit: it.unit ?? it.product?.unit ?? 'çift', qty: it.quantity, unitPrice: it.unitPrice, priceSource: 'manual',
    ...(it.sizes && typeof it.sizes === 'object' ? { sizes: it.sizes as Record<string, number> } : {}),
  }));
  if (!lines.length) return { ok: false, error: 'Satışta sevk edilecek kalem yok', status: 400 };
  const data = {
    ...tr.data, date, lines: lines as any, vatRate: inv.vatRate, currency: inv.currency,
    subtotal: inv.subtotal, total: inv.total,
  };
  if (existing) {
    const d = await prisma.dispatch.update({ where: { id: existing.id }, data: { ...data, customerId: inv.customerId, status: 'POSTED' }, select: { id: true, no: true } });
    return { ok: true, dispatch: d };
  }
  try {
    const d = await prisma.$transaction(async tx => {
      const no = await nextDocumentNumber('dispatch', user.companyId, `SVK-${documentYear(date)}-`, { db: tx });
      return tx.dispatch.create({
        data: { companyId: user.companyId, customerId: inv.customerId, no, ...data, status: 'POSTED', fromInvoice: true, invoiceId: inv.id, createdById: user.id ?? null },
        select: { id: true, no: true },
      });
    });
    return { ok: true, dispatch: d };
  } catch (e: any) {
    // Aynı anda iki istek: satışın tek fişi olur (invoiceId tekil)
    if (e?.code === 'P2002') return { ok: false, error: 'Bu satış için e-İrsaliye şu an hazırlanıyor; biraz sonra tekrar deneyin', status: 409 };
    throw e;
  }
}

/** Taslak fişi cari hesaba işler (satış açar). prices: yetkili kullanıcının eksik fiyatları tamamlaması için { satırNo: fiyat } */
export async function postDispatch(user: User, id: string, prices?: Record<string, unknown>): Promise<{ ok: true; invoice: any; negativeStock: any[] } | Fail> {
  if (!canPrice(user)) return { ok: false, error: 'Fiyat yetkiniz olmadığı için fiş hesaba işlenemedi; yöneticiniz işleyebilir', status: 403 };
  const d = await prisma.dispatch.findFirst({ where: { id, companyId: user.companyId }, include: { edocument: { select: { status: true, documentNo: true, sentAt: true } } } });
  if (!d) return { ok: false, error: 'Sevk fişi bulunamadı', status: 404 };
  // e-İrsaliyesi gönderilmiş fişte satışın irsaliye numarası e-İrsaliye numarasıdır (e-Fatura belgeye bu numarayla bağlanır)
  const eDespatch = despatchLocked(d.edocument) ? d.edocument : null;
  // Satışı cari hesaptan silinmiş eski kayıtlar POSTED kalmış olabilir: bağlı satış yoksa yeniden işlenebilir
  if (d.invoiceId) return { ok: false, error: 'Fiş zaten hesaba işlendi', status: 409 };
  if (d.status === 'CANCELLED') return { ok: false, error: 'İptal edilmiş fiş işlenemez', status: 400 };
  const lines = (Array.isArray(d.lines) ? d.lines : []) as DispatchLine[];
  for (const [k, v] of Object.entries(prices ?? {})) {
    const i = Number(k); const n = Number(String(v).replace(',', '.'));
    if (!lines[i] || !Number.isFinite(n) || n < 0 || n > 1e9) return { ok: false, error: `${i + 1}. kalem: fiyat geçersiz`, status: 400 };
    lines[i] = { ...lines[i], unitPrice: n, priceSource: 'manual' };
  }
  // Tamamı "Satışa Çevir" ile faturalanmış siparişin kalemi tekrar işlenmez
  const orderIds = Array.from(new Set(lines.map(l => l.orderId).filter((x): x is string => !!x)));
  const invoicedOrders = orderIds.length
    ? new Set((await prisma.soleOrder.findMany({ where: { id: { in: orderIds }, invoiceId: { not: null } }, select: { id: true } })).map(o => o.id))
    : new Set<string>();
  const billable = lines.map((l, i) => ({ l, i })).filter(({ l }) => !(l.orderId && invoicedOrders.has(l.orderId)));
  if (!billable.length) return { ok: false, error: 'Fişteki tüm kalemler daha önce satışa çevrilmiş', status: 409 };
  const missing = billable.filter(({ l }) => l.unitPrice == null);
  if (missing.length) {
    await prisma.dispatch.update({ where: { id }, data: { lines: lines as any } });
    return { ok: false, error: `Fiyatı girilmemiş kalem var: ${missing.map(({ l }) => l.name).join(', ')}`, status: 400 };
  }

  // Yarışa karşı: fişi önce "işleniyor" olarak kilitle
  const claimed = await prisma.dispatch.updateMany({ where: { id, status: { in: ['DRAFT', 'POSTED'] }, invoiceId: null }, data: { status: 'POSTING' } });
  if (!claimed.count) return { ok: false, error: 'Fiş zaten işleniyor ya da işlendi', status: 409 };
  try {
    const r = await createSaleInvoice(user.companyId, user.id ?? null, {
      customerId: d.customerId, date: d.date.toISOString(), vatRate: d.vatRate, currency: d.currency,
      irsaliyeNo: eDespatch?.documentNo ?? d.no, sevkTarihi: (eDespatch?.sentAt && eDespatch.sentAt > d.date ? eDespatch.sentAt : d.date).toISOString(), notes: `Sevk fişi ${d.no}${d.notes ? ` · ${d.notes}` : ''}`,
      items: billable.map(({ l }) => ({ description: [l.code, l.name, l.color].filter(Boolean).join(' · '), productId: l.productId ?? null, quantity: l.qty, unitPrice: l.unitPrice, ...(l.sizes ? { sizes: l.sizes } : {}) })),
    });
    if (!r.ok) { await prisma.dispatch.update({ where: { id }, data: { status: 'DRAFT' } }); return r; }
    const totals = dispatchTotals(billable.map(({ l }) => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice })), d.vatRate);
    await prisma.dispatch.update({ where: { id }, data: { status: 'POSTED', invoiceId: r.invoice.id, lines: lines as any, subtotal: totals.subtotal, total: totals.total } });
    await prisma.orderShipment.updateMany({ where: { dispatchId: id }, data: { invoiceId: r.invoice.id } });
    return { ok: true, invoice: r.invoice, negativeStock: r.negativeStock };
  } catch (e) {
    await prisma.dispatch.update({ where: { id }, data: { status: 'DRAFT' } }).catch(() => {});
    throw e;
  }
}

/** Yazdırma verisi: firma, müşteri ve kalemler (fiyatlar yalnızca yetkiliye) */
export async function dispatchPrintData(user: User, id: string) {
  const d = await prisma.dispatch.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      customer: { select: { name: true, address: true, taxId: true, isForeign: true, city: true, country: true, email: true, phone: true } },
      company: { select: { name: true, address: true, phone: true, taxId: true } },
      invoice: { select: { id: true, invoiceNo: true, edocument: { select: { status: true, documentNo: true } } } },
      shipments: { select: { orderId: true, order: { select: { orderNo: true } } } },
      edocument: { select: { id: true, kind: true, documentNo: true, status: true, message: true, providerCode: true, sentAt: true, updatedAt: true } },
    },
  });
  if (!d) return null;
  const pricing = canPrice(user);
  const lines = ((Array.isArray(d.lines) ? d.lines : []) as DispatchLine[]).map(l => (pricing ? l : { ...l, unitPrice: null, priceSource: null }));
  // Telefon yalnız fiyat gören kullanıcıya (nakliyeci cari bilgisi görmez)
  const customer = d.customer && !pricing ? { ...d.customer, phone: null } : d.customer;
  return { ...d, customer, lines, subtotal: pricing ? d.subtotal : null, total: pricing ? d.total : null, canPrice: pricing, left: await dispatchLeft(d.id) };
}

/**
 * G-27 C-1: fişteki her sipariş için bu fişle birlikte (ondan sonra girilen sevkiyatlar hariç) kalan miktar ve numaralar.
 * Şoför ve müşteri fişte "kalan" satırını görür. Kapatılan / iptal edilen siparişte kalan yazılmaz.
 */
export async function dispatchLeft(dispatchId: string): Promise<Array<{ orderNo: string; qty: number; unit: string; sizes: Record<string, number> | null; closed: boolean }>> {
  const mine = await prisma.orderShipment.findMany({ where: { dispatchId }, select: { orderId: true, createdAt: true } });
  if (!mine.length) return [];
  const upTo = new Date(Math.max(...mine.map(x => x.createdAt.getTime())));
  const orders = await prisma.soleOrder.findMany({
    where: { id: { in: Array.from(new Set(mine.map(x => x.orderId))) } },
    select: { id: true, orderNo: true, status: true, orderItems: true, unit: true, totalQuantity: true, sizeDistribution: true, productId: true, productCode: true, product: { select: { name: true, code: true } },
      shipments: { select: { items: true, createdAt: true } } },
    orderBy: { orderNo: 'asc' },
  });
  return orders.map(o => {
    const until = o.shipments.filter(x => x.createdAt <= upTo);
    const lines = remainingLines(shipLines(o), shippedSoFar(until));
    const prior = shippedSizesSoFar(until);
    // Kalanı kapatılmış (eksik kapandı) ya da iptal: bugün hâlâ kalan varken sipariş kapalı
    const nowLeft = remainingLines(shipLines(o), shippedSoFar(o.shipments)).some(l => l.remaining > 0);
    const sizes: Record<string, number> = {};
    let sized = false;
    for (const l of lines) {
      const rs = remainingSizes(l, prior);
      if (!rs) continue;
      sized = true;
      for (const [k, v] of Object.entries(rs)) if (v > 0) sizes[k] = (sizes[k] ?? 0) + v;
    }
    const qty = Math.round(lines.reduce((a, l) => a + l.remaining, 0) * 1000) / 1000;
    return { orderNo: o.orderNo, qty, unit: lines[0]?.unit ?? o.unit ?? 'çift', sizes: sized ? sizes : null, closed: o.status === 'CANCELLED' || (o.status === 'SHIPPED' && nowLeft) };
  });
}
