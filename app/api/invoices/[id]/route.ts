import { bodyWarehouse } from '@/lib/warehouse-route';
import { changeStock } from '@/lib/warehouses';
import { deductsAtProduction } from '@/lib/production';
import { materialUsage } from '@/lib/material-needs';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { rejectForeignRefs } from '@/lib/tenant';
import { parseDateInput } from '@/lib/time';
import { sizesFromDispatch, validateInvoiceInput } from '@/lib/invoice-input';
import { deleteSaleInvoice, saleDespatchLock } from '@/lib/invoice-delete';
import { LOCKED_MESSAGE, invoiceLocked } from '@/lib/einvoice/lock';
import { hasFullAccess } from '@/lib/access';
import { customerBalanceOf } from '@/lib/party-balance';
import { withSaleUnits } from '@/lib/item-units';

async function getInvoice(id: string, companyId: string) {
  return prisma.invoice.findFirst({
    where: { id, companyId },
    include: {
      customer: { select: { id: true, name: true, taxId: true, email: true, phone: true, currency: true, isForeign: true, country: true } },
      items: {
        include: {
          product: {
            include: {
              parts: {
                include: {
                  material: { select: { id: true, name: true } },
                },
                orderBy: { sortOrder: 'asc' },
              },
            },
          },
        },
      },
      payments: { orderBy: { date: 'desc' } },
      warehouse: { select: { id: true, name: true } },
      edocument: true,
      proforma: { select: { id: true, no: true } },
      // Faturanın sevk fişi ve gönderilmiş e-irsaliyesi (Yazdır → e-İrsaliye yazdır)
      dispatch: { select: { id: true, no: true, fromInvoice: true, edocument: { select: { id: true, kind: true, documentNo: true, status: true, message: true, sentAt: true } } } },
    },
  });
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const invoice = await getInvoice(params.id, user.companyId);
  if (!invoice) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  // Tahsilatlar faturaya değil cariye işlenir: ekranda müşterinin güncel bakiyesi gösterilir
  const customerBalance = invoice.customerId ? await customerBalanceOf(user.companyId, invoice.customerId) : null;
  // Asortisi kayıtlı olmayan eski kalemler: faturanın işlendiği sevk fişinden
  let items = invoice.items;
  if (items.some(i => !i.sizes)) {
    const d = await prisma.dispatch.findFirst({ where: { invoiceId: invoice.id, companyId: user.companyId }, select: { lines: true } });
    if (d && Array.isArray(d.lines)) items = sizesFromDispatch(items, d.lines as any[]) as typeof items;
  }
  const company = await prisma.company.findUnique({ where: { id: user.companyId }, select: { companyType: true, materialDeduction: true } });
  return NextResponse.json({ ...invoice, items, customerBalance, materialsAtProduction: deductsAtProduction(company) });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      items: { include: { product: { include: { parts: true } } } },
    },
  });
  if (!existing) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (await invoiceLocked(existing.id)) return NextResponse.json({ error: LOCKED_MESSAGE, code: 'EINVOICE_LOCKED' }, { status: 409 });
  const despatchLock = await saleDespatchLock(prisma, existing.id);
  if (despatchLock) return NextResponse.json({ error: despatchLock.message, code: 'EDESPATCH_LOCKED', dispatchId: despatchLock.dispatchId }, { status: 409 });

  const body = await req.json();
  const { items, ...rest } = body;

  const foreign = await rejectForeignRefs(user.companyId, {
    customer: rest.customerId,
    product: Array.isArray(items) ? items.map((i: any) => i?.productId) : [],
  });
  if (foreign) return foreign;

  const depot = await bodyWarehouse(user.companyId, rest.warehouseId, existing.warehouseId);
  if ('res' in depot) return depot.res;
  // Gönderilmezse (eski mobil sürüm) satışın deposu değişmez; kalem gelmeden depo değişmez
  const warehouseId = depot.id === undefined || !items ? existing.warehouseId : depot.id;

  let input: Extract<ReturnType<typeof validateInvoiceInput>, { ok: true }> | null = null;
  if (items) {
    const v = validateInvoiceInput({ ...rest, items }, { defaultVatRate: existing.vatRate, taxFallback: existing as any, isReturn: existing.isReturn });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    input = v;
  } else if (rest.date && !parseDateInput(rest.date)) {
    return NextResponse.json({ error: 'Fatura tarihi geçersiz' }, { status: 400 });
  }

  const newInvoiceNo = typeof rest.invoiceNo === 'string' && rest.invoiceNo.trim() ? rest.invoiceNo.trim() : existing.invoiceNo;
  if (newInvoiceNo !== existing.invoiceNo &&
      await prisma.invoice.findFirst({ where: { companyId: user.companyId, invoiceNo: newInvoiceNo, NOT: { id: existing.id } }, select: { id: true } })) {
    return NextResponse.json({ error: `${newInvoiceNo} numaralı fatura zaten var` }, { status: 409 });
  }

  let updateData: any = {
    customerId: rest.customerId ?? existing.customerId,
    invoiceNo: newInvoiceNo,
    date: rest.date ? (() => {
      const incoming = parseDateInput(rest.date)!;
      const orig = new Date(existing.date as Date);
      // Aynı gün içindeki sıralama bozulmasın diye orijinal saat korunur
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(rest.date))) {
        const istDay = new Date(incoming.getTime() + 3 * 60 * 60 * 1000);
        const origIst = new Date(orig.getTime() + 3 * 60 * 60 * 1000);
        istDay.setUTCHours(origIst.getUTCHours(), origIst.getUTCMinutes(), origIst.getUTCSeconds(), origIst.getUTCMilliseconds());
        return new Date(istDay.getTime() - 3 * 60 * 60 * 1000);
      }
      return incoming;
    })() : existing.date,
    dueDate: rest.dueDate ? parseDateInput(rest.dueDate) : existing.dueDate,
    irsaliyeNo: rest.irsaliyeNo !== undefined ? (String(rest.irsaliyeNo).trim() || null) : existing.irsaliyeNo,
    sevkTarihi: rest.sevkTarihi !== undefined ? (rest.sevkTarihi ? parseDateInput(rest.sevkTarihi) : null) : existing.sevkTarihi,
    currency: rest.currency ?? existing.currency,
    notes: rest.notes !== undefined ? rest.notes : existing.notes,
    status: rest.status ?? existing.status,
    warehouseId,
  };

  if (input) {
    // Tutarlar pozitif saklanır (iade faturasında da); ödeme durumu yeni toplama göre güncellenir
    const { subtotal, vatRate, vatAmount, total, tax } = input;
    updateData = { ...updateData, subtotal, vatRate, vatAmount, total, ...tax };
    if (!rest.status && !['CANCELLED', 'DRAFT'].includes(existing.status)) {
      const paid = existing.paidAmount;
      updateData.status = paid <= 0 ? 'PENDING' : paid < total - 0.005 ? 'PARTIAL' : 'PAID';
    }
  }

  const invoice = await prisma.$transaction(async (tx) => {
    if (items) {
      // Hammadde stoğu satışta düşüldüyse eski kalemlerinki geri alınır (firma tipine değil satışın işaretine bakılır)
      const restock = existing.stockDeducted && !existing.isReturn;
      if (restock) {
        const used = materialUsage(existing.items, id => existing.items.find(i => i.productId === id)?.product?.parts);
        for (const [materialId, amount] of Array.from(used.entries())) {
          await tx.material.updateMany({ where: { id: materialId, companyId: user.companyId }, data: { stock: { increment: amount } } });
        }
      }

      // Ürün stoğu: eski kalemlerin etkisini geri al, yenilerini uygula
      // (satış stoğu düşürür, iade artırır)
      const dir = existing.isReturn ? 1 : -1;
      // Depo değiştiyse eski kalemler eski depoya döner, yeniler yeni depodan çıkar
      const same = warehouseId === existing.warehouseId;
      const back = new Map<string, number>();
      const next = same ? back : new Map<string, number>();
      for (const old of existing.items) {
        if (old.productId) back.set(old.productId, (back.get(old.productId) ?? 0) - dir * old.quantity);
      }
      for (const line of input!.lines) {
        if (line.productId) next.set(line.productId, (next.get(line.productId) ?? 0) + dir * line.quantity);
      }
      for (const [productId, delta] of Array.from(back.entries())) await changeStock(tx, user.companyId, { productId }, delta, existing.warehouseId);
      if (!same) for (const [productId, delta] of Array.from(next.entries())) await changeStock(tx, user.companyId, { productId }, delta, warehouseId);

      await tx.invoiceItem.deleteMany({ where: { invoiceId: params.id } });
      await tx.invoiceItem.createMany({
        data: (await withSaleUnits(tx, user.companyId, input!.lines)).map(line => ({ ...line, invoiceId: params.id })),
      });

      // Yeni kalemlerin hammaddesi düşülür
      if (restock) {
        const ids = Array.from(new Set(input!.lines.map(i => i.productId).filter((x): x is string => !!x)));
        const products = ids.length ? await tx.product.findMany({ where: { id: { in: ids }, companyId: user.companyId }, include: { parts: true } }) : [];
        const used = materialUsage(input!.lines, id => products.find(x => x.id === id)?.parts);
        for (const [materialId, amount] of Array.from(used.entries())) {
          await tx.material.updateMany({ where: { id: materialId, companyId: user.companyId }, data: { stock: { decrement: amount } } });
        }
      }
    }
    return tx.invoice.update({
      where: { id: params.id },
      data: updateData,
      include: { items: true, customer: true, payments: true },
    });
  });

  await logAction({
    companyId: user.companyId,
    userId: user.id,
    userName: user.name,
    action: 'UPDATE',
    entity: 'Invoice',
    entityId: params.id,
    detail: `Fatura güncellendi — ${invoice.invoiceNo}`,
    ip: getIp(req),
  });
  return NextResponse.json(invoice);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (!user.companyId) return NextResponse.json({ error: 'Firma bulunamadı.' }, { status: 400 });

  const existing = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      items: {
        include: {
          product: { include: { parts: true } },
        },
      },
    },
  });
  if (!existing) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  // e-Belgesi gönderilmiş satış: kullanıcı GİB portalında sildiğini onaylarsa (?gibDeleted=1) silinir
  const despatchLock = await saleDespatchLock(prisma, existing.id);
  if (despatchLock) return NextResponse.json({ error: despatchLock.message, code: 'EDESPATCH_LOCKED', dispatchId: despatchLock.dispatchId }, { status: 409 });
  const locked = await invoiceLocked(existing.id);
  const gibDeleted = locked && new URL(req.url).searchParams.get('gibDeleted') === '1';
  if (locked && !gibDeleted) return NextResponse.json({ error: LOCKED_MESSAGE, code: 'EINVOICE_LOCKED' }, { status: 409 });
  if (gibDeleted && !hasFullAccess(user)) return NextResponse.json({ error: 'e-Belgeli satışı yalnız firma yöneticisi silebilir' }, { status: 403 });

  await logAction({
    companyId: user.companyId,
    userId: user.id,
    userName: user.name,
    action: 'DELETE',
    entity: existing.isReturn ? 'ReturnInvoice' : 'Invoice',
    entityId: params.id,
    detail: `Fatura silindi — ${existing.invoiceNo}${gibDeleted ? ' (e-belge GİB portalında silindi onayıyla)' : ''}`,
    meta: { total: existing.total, currency: existing.currency },
    ip: getIp(req),
  });
  await prisma.$transaction(tx => deleteSaleInvoice(tx, user, params.id, { gibDeleted }));

  return NextResponse.json({ ok: true });
}
