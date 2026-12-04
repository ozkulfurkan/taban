// Numune takibi: kayıt, durum işlemleri (stok / satış faturası), liste ve rapor sorguları.
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { nextDocumentNumber, documentYear } from '@/lib/doc-number';
import { createSaleInvoice } from '@/lib/sale-invoice';
import { parseDateInput, parseDocDate, nowUtc } from '@/lib/time';
import {
  editableItems, isReturnOverdue, sampleReport, SAMPLE_STATUSES, SAMPLE_STATUS_GROUPS, transition, validateRecipient, validateSampleItems,
  type ReportSample, type SampleAction,
} from '@/lib/sample-rules';

/** Firma personeli (portal kullanıcısı değil) */
export async function staffUser() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

type Fail = { ok: false; error: string; status: number };
type User = { id: string; companyId: string; name?: string | null };

const isMaterialCompany = async (companyId: string) =>
  (await prisma.company.findUnique({ where: { id: companyId }, select: { companyType: true } }))?.companyType === 'MATERIAL_SUPPLIER';

const str = (v: unknown, max = 500) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export const sampleInclude = {
  customer: { select: { id: true, name: true, phone: true, currency: true } },
  items: { include: { product: { select: { id: true, name: true, code: true, unit: true, stock: true } } } },
  invoice: { select: { id: true, invoiceNo: true } },
  order: { select: { id: true, orderNo: true, createdAt: true } },
} as const;

/** Kalemlerdeki ürünler firmaya ait mi; ürün adı açıklama olarak, birimi kalem birimi olarak kullanılır */
async function resolveProducts(companyId: string, items: ReturnType<typeof validateSampleItems> & { ok: true }, material: boolean) {
  const ids = Array.from(new Set(items.items.map(i => i.productId).filter((x): x is string => !!x)));
  const products = ids.length
    ? await prisma.product.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, name: true, code: true, unit: true } })
    : [];
  if (products.length !== ids.length) return null;
  return items.items.map(i => {
    const p = products.find(x => x.id === i.productId);
    return {
      ...i,
      description: i.description || (p ? (p.code ? `${p.code} · ${p.name}` : p.name) : i.description),
      unit: material ? 'kg' : (p?.unit || i.unit || 'çift'),
    };
  });
}

function baseFields(body: any) {
  return {
    carrier: str(body?.carrier, 120),
    trackingNo: str(body?.trackingNo, 120),
    returnExpected: !!body?.returnExpected,
    dueBackAt: body?.returnExpected && body?.dueBackAt ? parseDateInput(body.dueBackAt) : null,
    notes: str(body?.notes, 2000),
  };
}

export async function createSample(user: User, body: any): Promise<{ ok: true; sample: any } | Fail> {
  const material = await isMaterialCompany(user.companyId);
  const rec = validateRecipient(body);
  if (!rec.ok) return { ok: false, error: rec.error, status: 400 };
  if (rec.customerId && !(await prisma.customer.findFirst({ where: { id: rec.customerId, companyId: user.companyId }, select: { id: true } }))) {
    return { ok: false, error: 'Müşteri bulunamadı', status: 404 };
  }
  const v = validateSampleItems(body?.items, material);
  if (!v.ok) return { ok: false, error: v.error, status: 400 };
  const items = await resolveProducts(user.companyId, v, material);
  if (!items) return { ok: false, error: 'Ürün bulunamadı', status: 404 };
  const charged = !!body?.charged;
  if (charged && !rec.customerId) return { ok: false, error: 'Ücretli numune için kayıtlı müşteri seçin (aday için önce müşteriye çevirin)', status: 400 };
  const requestedAt = parseDocDate(body?.requestedAt) ?? nowUtc();

  const sample = await prisma.$transaction(async tx => {
    const no = await nextDocumentNumber('sample', user.companyId, `NMN-${documentYear(requestedAt)}-`, { db: tx });
    return tx.sample.create({
      data: {
        companyId: user.companyId, no, customerId: rec.customerId, prospectName: rec.prospectName,
        prospectPhone: rec.prospectPhone, prospectCity: rec.prospectCity, requestedAt,
        ...baseFields(body),
        deductStock: body?.deductStock === undefined ? true : !!body.deductStock,
        charged,
        createdById: user.id,
        items: { create: items.map(i => ({ ...i, sizes: i.sizes ?? undefined })) },
      },
      include: sampleInclude,
    });
  });
  // "Hemen gönder" seçildiyse gönderim işlemi de yapılır (stok / fatura)
  if (body?.sendNow) {
    const r = await applySampleAction(user, sample.id, { action: 'send', sentAt: body?.sentAt });
    if (!r.ok) return { ok: true, sample: { ...sample, sendError: r.error } };
    return { ok: true, sample: r.sample };
  }
  return { ok: true, sample };
}

export async function updateSample(user: User, id: string, body: any): Promise<{ ok: true; sample: any } | Fail> {
  const s = await prisma.sample.findFirst({ where: { id, companyId: user.companyId }, include: { items: true } });
  if (!s) return { ok: false, error: 'Numune bulunamadı', status: 404 };
  const data: any = {
    ...baseFields({ ...s, ...body, returnExpected: body?.returnExpected ?? s.returnExpected }),
  };
  if (body?.feedback !== undefined) {
    data.feedback = str(body.feedback, 2000);
    data.feedbackAt = data.feedback ? nowUtc() : null;
  }
  const wantsItems = body?.items !== undefined || body?.customerId !== undefined || body?.prospectName !== undefined
    || body?.deductStock !== undefined || body?.charged !== undefined;
  if (wantsItems) {
    if (!editableItems(s.status)) return { ok: false, error: 'Gönderilmiş numunenin alıcısı ve kalemleri değiştirilemez', status: 409 };
    const material = await isMaterialCompany(user.companyId);
    const rec = validateRecipient({ customerId: body?.customerId ?? s.customerId, prospectName: body?.prospectName ?? s.prospectName,
      prospectPhone: body?.prospectPhone ?? s.prospectPhone, prospectCity: body?.prospectCity ?? s.prospectCity });
    if (!rec.ok) return { ok: false, error: rec.error, status: 400 };
    if (rec.customerId && !(await prisma.customer.findFirst({ where: { id: rec.customerId, companyId: user.companyId }, select: { id: true } }))) {
      return { ok: false, error: 'Müşteri bulunamadı', status: 404 };
    }
    Object.assign(data, { customerId: rec.customerId, prospectName: rec.prospectName, prospectPhone: rec.prospectPhone, prospectCity: rec.prospectCity });
    if (body?.deductStock !== undefined) data.deductStock = !!body.deductStock;
    if (body?.charged !== undefined) data.charged = !!body.charged;
    if (data.charged && !rec.customerId) return { ok: false, error: 'Ücretli numune için kayıtlı müşteri seçin', status: 400 };
    if (body?.items !== undefined) {
      const v = validateSampleItems(body.items, material);
      if (!v.ok) return { ok: false, error: v.error, status: 400 };
      const items = await resolveProducts(user.companyId, v, material);
      if (!items) return { ok: false, error: 'Ürün bulunamadı', status: 404 };
      data.items = { deleteMany: {}, create: items.map(i => ({ ...i, sizes: i.sizes ?? undefined })) };
    }
  }
  if (body?.requestedAt) { const d = parseDocDate(body.requestedAt); if (d) data.requestedAt = d; }
  const sample = await prisma.sample.update({ where: { id }, data, include: sampleInclude });
  return { ok: true, sample };
}

/** Ürün stoğunu numune kalemleri kadar azaltır (sign=-1) ya da geri ekler (sign=1); stok hareketi yazılır */
async function moveStock(tx: any, companyId: string, s: { no: string; items: Array<{ productId: string | null; quantity: number }> }, sign: 1 | -1) {
  for (const it of s.items) {
    if (!it.productId) continue;
    const delta = sign * it.quantity;
    const r = await tx.product.updateMany({ where: { id: it.productId, companyId }, data: { stock: { increment: delta } } });
    if (r.count) {
      await tx.productStockAdjustment.create({
        data: { companyId, productId: it.productId, delta, type: sign < 0 ? 'numune' : 'numune_iade', notes: `${s.no} numunesi${sign > 0 ? ' geri geldi / iptal' : ''}` },
      });
    }
  }
}

export async function applySampleAction(user: User, id: string, body: any): Promise<{ ok: true; sample: any } | Fail> {
  const action = body?.action as SampleAction;
  const s = await prisma.sample.findFirst({ where: { id, companyId: user.companyId }, include: { items: true } });
  if (!s) return { ok: false, error: 'Numune bulunamadı', status: 404 };
  const t = transition(s, action);
  if (!t.ok) return { ok: false, error: t.error, status: 409 };
  const data: any = t.to ? { status: t.to } : {};

  if (action === 'send') {
    data.sentAt = parseDocDate(body?.sentAt) ?? nowUtc();
    if (body?.carrier !== undefined) data.carrier = str(body.carrier, 120);
    if (body?.trackingNo !== undefined) data.trackingNo = str(body.trackingNo, 120);
    if (s.charged) {
      // Ücretli: satış faturası açılır; ürün stoğu faturayla düşer (numune ayrıca düşmez)
      if (!s.customerId) return { ok: false, error: 'Ücretli numune için kayıtlı müşteri gerekli', status: 400 };
      if (s.invoiceId) return { ok: false, error: 'Bu numunenin faturası zaten var', status: 409 };
      const missing = s.items.findIndex(i => i.unitPrice == null);
      if (missing >= 0) return { ok: false, error: `${missing + 1}. kalemin fiyatını girin (ücretli numune)`, status: 400 };
      const company = await prisma.company.findUnique({ where: { id: user.companyId }, select: { vatRate: true } });
      const inv = await createSaleInvoice(user.companyId, user.id, {
        customerId: s.customerId,
        date: data.sentAt.toISOString(),
        vatRate: body?.vatRate ?? company?.vatRate ?? 0,
        notes: `${s.no} numunesi`,
        items: s.items.map(i => ({
          productId: i.productId, description: i.color ? `${i.description} · ${i.color}` : i.description,
          quantity: i.quantity, unitPrice: i.unitPrice, discount: 0, sizes: i.sizes ?? undefined,
        })),
      });
      if (!inv.ok) return { ok: false, error: inv.error, status: inv.status };
      data.invoiceId = inv.invoice.id;
      const sample = await prisma.sample.update({ where: { id }, data, include: sampleInclude });
      return { ok: true, sample };
    }
    const sample = await prisma.$transaction(async tx => {
      if (s.deductStock && !s.stockDeducted) { await moveStock(tx, user.companyId, s, -1); data.stockDeducted = true; }
      return tx.sample.update({ where: { id }, data, include: sampleInclude });
    });
    return { ok: true, sample };
  }

  if (action === 'return' || action === 'cancel') {
    if (action === 'return') data.returnedAt = parseDocDate(body?.returnedAt) ?? nowUtc();
    if (action === 'cancel' && s.invoiceId) {
      // Gönderilmemiş ücretli numunenin faturası olmaz; buraya gelinmez (transition engeller)
      return { ok: false, error: 'Faturası olan numune iptal edilemez', status: 409 };
    }
    const sample = await prisma.$transaction(async tx => {
      if (s.stockDeducted) { await moveStock(tx, user.companyId, s, 1); data.stockDeducted = false; }
      return tx.sample.update({ where: { id }, data, include: sampleInclude });
    });
    return { ok: true, sample };
  }

  if (action === 'order') {
    const orderId = str(body?.orderId, 64);
    if (orderId) {
      const order = await prisma.soleOrder.findFirst({ where: { id: orderId, companyId: user.companyId }, select: { id: true, customerId: true } });
      if (!order) return { ok: false, error: 'Sipariş bulunamadı', status: 404 };
      if (s.customerId && order.customerId !== s.customerId) return { ok: false, error: 'Sipariş numunenin müşterisine ait değil', status: 400 };
      data.orderId = order.id;
      if (!s.customerId) data.customerId = order.customerId;
    }
  }

  if (action === 'approve' || action === 'reject') {
    if (body?.feedback !== undefined) { data.feedback = str(body.feedback, 2000); data.feedbackAt = data.feedback ? nowUtc() : null; }
  }

  if (action === 'reopen') { data.sentAt = null; data.returnedAt = null; }

  const sample = await prisma.sample.update({ where: { id }, data, include: sampleInclude });
  return { ok: true, sample };
}

/** Adayı müşteriye çevirir; numune yeni müşteriye bağlanır. Aynı adda müşteri varsa ona bağlanır. */
export async function convertProspect(user: User, id: string, body: any): Promise<{ ok: true; sample: any; customerId: string } | Fail> {
  const s = await prisma.sample.findFirst({ where: { id, companyId: user.companyId } });
  if (!s) return { ok: false, error: 'Numune bulunamadı', status: 404 };
  if (s.customerId) return { ok: false, error: 'Numune zaten bir müşteriye bağlı', status: 409 };
  const name = str(body?.name, 120) ?? s.prospectName;
  if (!name) return { ok: false, error: 'Müşteri adı gerekli', status: 400 };
  const existing = await prisma.customer.findFirst({ where: { companyId: user.companyId, name: { equals: name, mode: 'insensitive' } }, select: { id: true } });
  const customer = existing ?? await prisma.customer.create({
    data: {
      companyId: user.companyId, name,
      phone: str(body?.phone, 40) ?? s.prospectPhone,
      address: str(body?.city, 60) ?? s.prospectCity,
      currency: str(body?.currency, 3) ?? 'TRY',
    },
    select: { id: true },
  });
  // Aynı adaya giden diğer numuneler de bağlanır
  await prisma.sample.updateMany({
    where: { companyId: user.companyId, customerId: null, prospectName: { equals: s.prospectName ?? name, mode: 'insensitive' } },
    data: { customerId: customer.id, prospectName: null, prospectPhone: null, prospectCity: null },
  });
  const sample = await prisma.sample.findUnique({ where: { id }, include: sampleInclude });
  return { ok: true, sample, customerId: customer.id };
}

/** Liste filtresi (web ve mobil ortak) */
export function sampleWhere(companyId: string, sp: URLSearchParams) {
  const where: any = { companyId };
  const status = sp.get('status');
  if (status && SAMPLE_STATUS_GROUPS[status]) where.status = { in: SAMPLE_STATUS_GROUPS[status] };
  else if (status === 'iade-gecikti') Object.assign(where, { returnExpected: true, returnedAt: null, dueBackAt: { lt: nowUtc() }, status: { not: 'CANCELLED' } });
  else if (status && (SAMPLE_STATUSES as readonly string[]).includes(status)) where.status = status;
  else if (status !== 'all') where.status = { not: 'CANCELLED' };
  if (sp.get('customerId')) where.customerId = sp.get('customerId');
  if (sp.get('productId')) where.items = { some: { productId: sp.get('productId') } };
  const from = parseDateInput(sp.get('from')); const to = parseDateInput(sp.get('to'));
  if (from || to) {
    where.requestedAt = { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86_400_000) } : {}) };
  }
  const q = sp.get('q')?.trim();
  if (q) {
    where.OR = [
      { no: { contains: q, mode: 'insensitive' } },
      { prospectName: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      { items: { some: { description: { contains: q, mode: 'insensitive' } } } },
    ];
  }
  return where;
}

/** Üstteki sayaçlar */
export async function sampleCounts(companyId: string) {
  const now = nowUtc();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [waiting, atCustomer, overdue, orderedThisMonth] = await Promise.all([
    prisma.sample.count({ where: { companyId, status: { in: ['REQUESTED', 'PREPARING'] } } }),
    prisma.sample.count({ where: { companyId, status: 'SENT' } }),
    prisma.sample.count({ where: { companyId, returnExpected: true, returnedAt: null, dueBackAt: { lt: now }, status: { not: 'CANCELLED' } } }),
    prisma.sample.count({ where: { companyId, status: 'ORDERED', updatedAt: { gte: monthStart } } }),
  ]);
  return { waiting, atCustomer, overdue, orderedThisMonth };
}

export const recipientName = (s: { customer?: { name: string } | null; prospectName?: string | null }) =>
  s.customer?.name ?? s.prospectName ?? '—';

/** Liste satırı: alıcı, kalem özeti, toplam miktar, gecikme bilgisi */
export function listRow(s: any) {
  const qty = (s.items ?? []).reduce((a: number, i: any) => a + i.quantity, 0);
  return {
    id: s.id, no: s.no, status: s.status, requestedAt: s.requestedAt, sentAt: s.sentAt, dueBackAt: s.dueBackAt, returnedAt: s.returnedAt,
    returnExpected: s.returnExpected, charged: s.charged, feedback: s.feedback,
    customer: s.customer ? { id: s.customer.id, name: s.customer.name } : null,
    prospectName: s.prospectName, recipient: recipientName(s),
    items: (s.items ?? []).map((i: any) => ({ productId: i.productId, description: i.description, color: i.color, quantity: i.quantity, unit: i.unit, sizes: i.sizes })),
    quantity: Math.round(qty * 1000) / 1000, unit: s.items?.[0]?.unit ?? '',
    overdue: isReturnOverdue(s),
    order: s.order ? { id: s.order.id, orderNo: s.order.orderNo } : null,
  };
}

/**
 * Rapor verisi. Siparişe dönüş: numune bir siparişe bağlandıysa ya da müşteri gönderimden sonra
 * numunedeki ürünlerden birini sipariş ettiyse dönüşmüş sayılır.
 */
export async function sampleReportData(companyId: string, from: Date | null, to: Date | null, groupBy: 'customer' | 'product' | 'month') {
  const where: any = { companyId, status: { not: 'CANCELLED' } };
  if (from || to) where.requestedAt = { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86_400_000) } : {}) };
  const samples = await prisma.sample.findMany({
    where, include: { customer: { select: { id: true, name: true } }, items: true, order: { select: { createdAt: true } } },
    orderBy: { requestedAt: 'desc' }, take: 5000,
  });
  const customerIds = Array.from(new Set(samples.filter(s => s.customerId && s.sentAt).map(s => s.customerId!)));
  const minSent = samples.reduce<Date | null>((m, s) => (s.sentAt && (!m || s.sentAt < m) ? s.sentAt : m), null);
  const orders = customerIds.length && minSent
    ? await prisma.soleOrder.findMany({
        where: { companyId, customerId: { in: customerIds }, createdAt: { gte: minSent }, status: { not: 'CANCELLED' } },
        select: { customerId: true, productId: true, orderItems: true, createdAt: true }, orderBy: { createdAt: 'asc' },
      })
    : [];
  const orderProducts = (o: (typeof orders)[number]) => {
    const ids = new Set<string>(); if (o.productId) ids.add(o.productId);
    if (Array.isArray(o.orderItems)) for (const it of o.orderItems as any[]) if (it?.productId) ids.add(it.productId);
    return ids;
  };
  const rows: ReportSample[] = samples.map(s => {
    let firstOrderAt: Date | null = s.order?.createdAt ?? null;
    if (!firstOrderAt && s.sentAt && s.customerId) {
      const pids = new Set(s.items.map(i => i.productId).filter(Boolean) as string[]);
      const hit = orders.find(o => o.customerId === s.customerId && o.createdAt >= s.sentAt! && Array.from(orderProducts(o)).some(p => pids.has(p)));
      firstOrderAt = hit?.createdAt ?? null;
    }
    return {
      id: s.id, status: s.status, sentAt: s.sentAt, requestedAt: s.requestedAt, customerId: s.customerId,
      customerName: recipientName(s), converted: s.status === 'ORDERED' || !!firstOrderAt, firstOrderAt,
      items: s.items.map(i => ({ productId: i.productId, description: i.description, quantity: i.quantity, unit: i.unit, unitCost: i.unitCost })),
    };
  });
  const now = nowUtc();
  const waiting = samples.filter(s => s.status === 'REQUESTED' || s.status === 'PREPARING');
  const oldestWaitingDays = waiting.length ? Math.max(...waiting.map(s => Math.floor((now.getTime() - s.requestedAt.getTime()) / 86_400_000))) : 0;
  const sent = rows.filter(r => r.sentAt);
  const converted = sent.filter(r => r.converted);
  return {
    rows: sampleReport(rows, groupBy),
    totals: {
      sent: sent.length, converted: converted.length,
      rate: sent.length ? Math.round((converted.length / sent.length) * 1000) / 10 : 0,
      waiting: waiting.length, oldestWaitingDays,
      overdue: samples.filter(s => isReturnOverdue(s, now)).length,
      cost: Math.round(sent.reduce((a, r) => a + r.items.reduce((b, i) => b + (i.unitCost ?? 0) * i.quantity, 0), 0) * 100) / 100,
    },
  };
}
