import { bodyWarehouse } from '@/lib/warehouse-route';
import { NextRequest, NextResponse } from 'next/server';
import { supplierBalanceOf } from '@/lib/party-balance';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { keepTimeOfDay, parseDateInput } from '@/lib/time';
import { rejectForeignRefs } from '@/lib/tenant';
import { logAction, getIp } from '@/lib/audit-logger';
import { PURCHASE_LOCKED_MESSAGE, purchaseLocked } from '@/lib/einvoice/purchase-send';
import { validatePurchaseLines, applyPurchaseLines, reversePurchaseLines, purchaseStatus, cleanVatRate, withVat } from '@/lib/purchase-lines';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      supplier: { select: { id: true, name: true, phone: true, email: true, taxId: true } },
      edocument: true,
      edespatch: true,
      payments: { orderBy: { date: 'desc' } },
      incomingDocument: {
        select: {
          id: true, documentNo: true, uuid: true, issueDate: true, senderName: true, senderTaxId: true, payable: true, currency: true, profile: true, response: true, lines: true, matchedAt: true,
          // Faturaya bağlı gelen e-irsaliyeler (Yazdır → e-İrsaliye yazdır, irsaliye bağla/kaldır)
          despatches: { select: { id: true, documentNo: true, issueDate: true, stockAppliedAt: true }, orderBy: { issueDate: 'asc' } },
        },
      },
      warehouse: { select: { id: true, name: true } },
      purchaseMaterials: {
        orderBy: { createdAt: 'asc' },
        include: {
          material: { select: { id: true, name: true, stock: true, unit: true } },
          product: { select: { id: true, name: true, code: true, unit: true, stock: true } },
        },
      },
    },
  });

  if (!purchase) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  // Ödemeler alışa değil tedarikçinin carisine işlenir: ekranda güncel bakiye gösterilir
  const supplierBalance = purchase.supplierId ? await supplierBalanceOf(user.companyId, purchase.supplierId) : null;
  return NextResponse.json({ ...purchase, supplierBalance });
}

// Alış düzenleme. items gönderilirse kalemler tamamen değişir: eski kalemlerin
// stok etkisi geri alınır, yenileri uygulanır, toplam ve ödeme durumu yeniden hesaplanır.
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const existing = await prisma.purchase.findFirst({ where: { id: params.id, companyId: user.companyId } });
  if (!existing) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  // e-Belgesi gönderilmiş iade değiştirilemez
  if (await purchaseLocked(existing.id)) return NextResponse.json({ error: PURCHASE_LOCKED_MESSAGE, code: 'EINVOICE_LOCKED' }, { status: 409 });

  const body = await req.json();
  const { invoiceNo, date, notes, items } = body;

  let validated: Extract<ReturnType<typeof validatePurchaseLines>, { ok: true }> | null = null;
  if (items !== undefined) {
    const foreign = await rejectForeignRefs(user.companyId, {
      product: Array.isArray(items) ? items.map((i: any) => i?.productId) : [],
      material: Array.isArray(items) ? items.map((i: any) => i?.materialId) : [],
      subcontractor: Array.isArray(items) ? items.map((i: any) => i?.subcontractorId) : [],
    });
    if (foreign) return foreign;
    const v = validatePurchaseLines(items);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    validated = v;
  }

  // Depo yalnız kalemlerle birlikte değişir; gönderilmezse (eski mobil sürüm) aynı kalır
  const depot = await bodyWarehouse(user.companyId, validated ? body.warehouseId : undefined, existing.warehouseId);
  if ('res' in depot) return depot.res;

  let newDate: Date | undefined;
  if (date) {
    // Gün değişirse eski saat korunur
    const d = keepTimeOfDay(String(date), existing.date);
    if (!d) return NextResponse.json({ error: 'Alış tarihi geçersiz' }, { status: 400 });
    newDate = d;
  }
  const newNo = typeof invoiceNo === 'string' && invoiceNo.trim() ? invoiceNo.trim() : undefined;
  if (newNo && newNo !== existing.invoiceNo && await prisma.purchase.findFirst({ where: { companyId: user.companyId, invoiceNo: newNo }, select: { id: true } })) {
    return NextResponse.json({ error: `${newNo} numaralı alış zaten var` }, { status: 409 });
  }

  // KDV: gönderilmezse belgenin mevcut oranı; kalemler KDV hariç, toplam KDV dahil
  const vatRate = body?.vatRate !== undefined ? cleanVatRate(body.vatRate) : (existing as any).vatRate ?? 0;
  const newTotal = validated ? withVat(validated.total, vatRate) : undefined;
  await prisma.$transaction(async (tx) => {
    if (validated) {
      const dir = existing.isReturn ? -1 : 1;
      await reversePurchaseLines(tx, user.companyId, existing.id, dir);
      if (depot.id !== undefined && depot.id !== existing.warehouseId) await tx.purchase.update({ where: { id: existing.id }, data: { warehouseId: depot.id } });
      await applyPurchaseLines(tx, user.companyId, existing.id, validated.lines, dir);
    }
    await tx.purchase.update({
      where: { id: existing.id },
      data: {
        ...(newNo !== undefined && { invoiceNo: newNo }),
        ...(newDate && { date: newDate }),
        ...(notes !== undefined && { notes: notes || null }),
        ...(validated && { total: newTotal!, vatRate, status: purchaseStatus(existing.paidAmount, newTotal!) as any }),
      },
    });
  });

  if (validated) {
    await logAction({
      companyId: user.companyId, userId: user.id, userName: user.name,
      action: 'UPDATE', entity: 'Purchase', entityId: existing.id,
      detail: `${existing.isReturn ? 'Alış iadesi' : 'Alış'} düzenlendi — ${newNo ?? existing.invoiceNo ?? existing.id}`,
      meta: { oldTotal: existing.total, total: newTotal, vatRate, currency: existing.currency },
      ip: getIp(req),
    });
  }

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      supplier: { select: { id: true, name: true, phone: true, email: true, taxId: true } },
      edocument: true,
      edespatch: true,
      payments: { orderBy: { date: 'desc' } },
    },
  });

  return NextResponse.json(purchase);
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const purchase = await prisma.purchase.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      payments: true,
    },
  });

  if (!purchase) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (await purchaseLocked(purchase.id)) return NextResponse.json({ error: PURCHASE_LOCKED_MESSAGE, code: 'EINVOICE_LOCKED' }, { status: 409 });

  await prisma.$transaction(async (tx) => {
    // Hata almış / iptal edilmiş e-belge kaydı geçmiş olarak kalır, iade bağı kalkar
    await tx.eDocument.updateMany({ where: { purchaseId: params.id }, data: { purchaseId: null } });
    await tx.eDocument.updateMany({ where: { purchaseDespatchId: params.id }, data: { purchaseDespatchId: null } });
    // Stok geri al (ürün, ana depo ve fasoncu deposu) ve kalemleri sil
    await reversePurchaseLines(tx, user.companyId, params.id, purchase.isReturn ? -1 : 1);

    // Ödemeler alışa değil tedarikçinin carisine aittir: silinmez, caride kalır (eski kayıtlardaki bağ kaldırılır)
    await tx.payment.updateMany({ where: { purchaseId: params.id }, data: { purchaseId: null } });
    // Bağlı gelen e-fatura yeniden "bağlanmamış" olur
    await tx.incomingDocument.updateMany({ where: { purchaseId: params.id, companyId: user.companyId }, data: { purchaseId: null, status: 'NEW', matchedAt: null } });
    await tx.purchase.delete({ where: { id: params.id } });
  });

  return NextResponse.json({ success: true });
}
