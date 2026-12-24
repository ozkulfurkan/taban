// Satış / satış iadesi kaydı: fatura ekranı (/api/invoices) ve sevk fişi (lib/dispatch.ts) aynı kodu kullanır.
// Belge numarası, kalem doğrulaması, ürün stoğu ve (taban üreticisinde) reçeteden hammadde düşümü burada.
import { changeStock, depotShortages, readWarehouseId, WarehouseError } from '@/lib/warehouses';
import type { Prisma } from '@prisma/client';
import { deductsAtSale } from '@/lib/production';
import { materialUsage } from '@/lib/material-needs';
import { prisma } from '@/lib/prisma';
import { nowUtc, parseDateInput, parseDocDate } from '@/lib/time';
import { validateInvoiceInput } from '@/lib/invoice-input';
import { nextDocumentNumber, documentYear } from '@/lib/doc-number';
import { readCollection, writeCollection, type SaleCollection } from '@/lib/sale-collection';
import { withSaleUnits } from './item-units';

/** Proforma bu sırada başka bir satışa çevrilmiş: işlem geri alınır */
class ProformaConvertedError extends Error {}

export type SaleInvoiceResult =
  | { ok: true; invoice: any; collection: SaleCollection | null; negativeStock: Array<{ id: string; name: string; code: string | null; stock: number; unit: string | null }> }
  | { ok: false; error: string; status: number };

/**
 * body: /api/invoices POST gövdesi ({ customerId, items, vatRate, date, currency, invoiceNo?, irsaliyeNo?, sevkTarihi?, notes?, isReturn?, proformaId?, collection? }).
 * collection: satışla birlikte alınan peşin tahsilat (lib/sale-collection.ts); aynı işlemde yazılır.
 * proformaId: satış bir proformadan çevriliyor; bağ satışla aynı işlemde yazılır (ikinci kez çevrilemez).
 * Müşterinin para birimi kullanılır; farklı para birimi gelirse hata.
 */
export async function createSaleInvoice(
  companyId: string, userId: string | null, body: any,
  /** Satışla aynı işlemde çalışır; hata atarsa satış da yazılmaz (tekrarlayan satışın sıradaki günü) */
  also?: (tx: Prisma.TransactionClient, invoiceId: string) => Promise<void>,
): Promise<SaleInvoiceResult> {
  const { items = [], isReturn = false, ...rest } = body ?? {};
  if (!rest.customerId) return { ok: false, error: 'Müşteri seçilmedi', status: 400 };

  const customer = await prisma.customer.findFirst({ where: { id: rest.customerId, companyId }, select: { currency: true } });
  if (customer && rest.currency && customer.currency !== rest.currency) {
    return { ok: false, error: `Para birimi uyumsuz. Müşteri para birimi: ${customer.currency}`, status: 400 };
  }
  if (customer?.currency) rest.currency = customer.currency;

  const input = validateInvoiceInput({ ...body, items }, { isReturn });
  if (!input.ok) return { ok: false, error: input.error, status: 400 };
  const { lines, vatRate, subtotal, vatAmount, total, tax } = input;
  // Yalnız gün gelirse saat eklenir (00:00'a düşmez)
  const invoiceDate = parseDocDate(rest.date) ?? nowUtc();
  // Yıl fatura tarihinden alınır (2027 tarihli fatura FTR-2027- ile başlar)
  const ftrPrefix = `${isReturn ? 'IAD' : 'FTR'}-${documentYear(invoiceDate)}-`;
  const manualNo = typeof rest.invoiceNo === 'string' && rest.invoiceNo.trim() ? rest.invoiceNo.trim() : null;
  if (manualNo && await prisma.invoice.findFirst({ where: { companyId, invoiceNo: manualNo }, select: { id: true } })) {
    return { ok: false, error: `${manualNo} numaralı fatura zaten var`, status: 409 };
  }

  // Ürünün çıktığı (iadede girdiği) depo; boş: Ana Depo
  let warehouseId: string | null;
  try { warehouseId = (await readWarehouseId(prisma, companyId, rest.warehouseId ?? null)) ?? null; } catch (e) {
    if (e instanceof WarehouseError) return { ok: false, error: e.message, status: e.status };
    throw e;
  }

  const proformaId = !isReturn && typeof rest.proformaId === 'string' && rest.proformaId ? rest.proformaId : null;
  const converted = { ok: false as const, error: 'Bu proforma zaten satışa çevrildi', status: 409 };
  if (proformaId) {
    const pf = await prisma.proforma.findFirst({ where: { id: proformaId, companyId }, select: { customerId: true, invoiceId: true } });
    if (!pf) return { ok: false, error: 'Proforma bulunamadı', status: 404 };
    if (pf.invoiceId) return converted;
    if (pf.customerId !== rest.customerId) return { ok: false, error: 'Proforma başka bir müşteriye ait', status: 400 };
  }

  const collect = await readCollection(prisma, companyId, isReturn ? null : rest.collection, total, rest.currency || 'USD');
  if (!collect.ok) return { ok: false, error: collect.error, status: 400 };

  // Kaleme satış anındaki birim yazılır (raporlar)
  const linesWithUnit = await withSaleUnits(prisma, companyId, lines);
  let invoice;
  try {
  invoice = await prisma.$transaction(async (tx) => {
    const resolvedInvoiceNo = manualNo ?? await nextDocumentNumber('invoice', companyId, ftrPrefix, { db: tx });
    const created = await tx.invoice.create({
      data: {
        companyId,
        customerId: rest.customerId,
        invoiceNo: resolvedInvoiceNo,
        date: invoiceDate,
        dueDate: rest.dueDate ? parseDateInput(rest.dueDate) : null,
        irsaliyeNo: typeof rest.irsaliyeNo === 'string' && rest.irsaliyeNo.trim() ? rest.irsaliyeNo.trim() : null,
        sevkTarihi: rest.sevkTarihi ? parseDateInput(rest.sevkTarihi) : null,
        currency: rest.currency || 'USD',
        // Tutarlar iade faturasında da pozitif saklanır; yönü isReturn belirler
        subtotal, vatRate, vatAmount, total,
        ...tax,
        paidAmount: 0,
        status: 'PENDING',
        isReturn,
        warehouseId,
        notes: rest.notes || null,
        createdById: userId || null,
        items: { create: linesWithUnit },
      },
      include: { items: true, customer: true },
    });
    if (proformaId) {
      // Satır kilidi: aynı anda gelen iki çevirmeden yalnız biri invoiceId'si boş kaydı bulur
      const claimed = await tx.proforma.updateMany({ where: { id: proformaId, companyId, invoiceId: null }, data: { invoiceId: created.id } });
      if (claimed.count !== 1) throw new ProformaConvertedError();
    }
    if (also) await also(tx, created.id);
    if (collect.value) await writeCollection(tx, companyId, collect.value, { customerId: rest.customerId, currency: created.currency, date: invoiceDate, invoiceNo: resolvedInvoiceNo });
    return created;
  });
  } catch (e) {
    if (e instanceof ProformaConvertedError) return converted;
    throw e;
  }

  // Ürün stoğu (stok takibi kapalı hizmet kalemi değişmez)
  const productItems = lines.filter((i): i is typeof i & { productId: string } => !!i.productId);
  if (productItems.length) await prisma.$transaction(async tx => {
    for (const i of productItems) await changeStock(tx, companyId, { productId: i.productId }, isReturn ? i.quantity : -i.quantity, warehouseId);
  });

  // Otomatik hammadde stoğu düşümü (yalnız reçeteyle üreten ve hammaddeyi üretim girişinde düşmeyen firmada)
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { companyType: true, materialDeduction: true } });
  if (productItems.length > 0 && !isReturn && deductsAtSale(company)) {
    const uniqueProductIds = Array.from(new Set(productItems.map(i => i.productId)));
    const products = await prisma.product.findMany({ where: { id: { in: uniqueProductIds }, companyId }, include: { parts: true } });
    const used = materialUsage(productItems, id => products.find(p => p.id === id)?.parts);
    const updates: Promise<any>[] = Array.from(used.entries()).map(([materialId, amount]) =>
      prisma.material.updateMany({ where: { id: materialId, companyId }, data: { stock: { decrement: amount } } }));
    if (updates.length > 0) {
      updates.push(prisma.invoice.update({ where: { id: invoice.id }, data: { stockDeducted: true } }));
      await Promise.all(updates);
    }
  }

  // Stok eksiye düşebilir (satış engellenmez) ama kullanıcı uyarılır
  // Ek depo varsa seçilen deponun miktarına, yoksa toplam stoğa bakılır
  const short = productItems.length && !isReturn ? await depotShortages(prisma, companyId, productItems, warehouseId) : [];
  const negativeStock = short ??  await prisma.product.findMany({
        where: { id: { in: productItems.map(i => i.productId) }, companyId, trackStock: true, stock: { lt: 0 } },
        select: { id: true, name: true, code: true, stock: true, unit: true },
      });
  return { ok: true, invoice, negativeStock, collection: collect.value };
}
