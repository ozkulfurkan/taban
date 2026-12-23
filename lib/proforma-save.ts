// Proforma kaydı (sunucu): kalem ve tutar kuralları satışla aynıdır (validateInvoiceInput); stoğa ve bakiyeye dokunmaz.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { validateInvoiceInput } from '@/lib/invoice-input';
import { nextDocumentNumber, documentYear } from '@/lib/doc-number';
import { nowUtc, parseDateInput, parseDocDate, toDateInputValue } from '@/lib/time';
import { defaultValidUntil, proformaLang, type ProformaItem } from '@/lib/proforma';

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

type Fields = Omit<Prisma.ProformaUncheckedCreateInput, 'companyId' | 'customerId' | 'no'>;

/** İstek gövdesi → kayıt alanları. Müşterinin dövizi kullanılır; ürün kodu ve birimi kalemde saklanır. */
export async function proformaFields(companyId: string, customerId: string, body: any): Promise<{ ok: true; data: Fields } | { ok: false; error: string; status: number }> {
  const customer = await prisma.customer.findFirst({ where: { id: customerId, companyId }, select: { currency: true } });
  if (!customer) return { ok: false, error: 'Müşteri bulunamadı', status: 404 };
  if (body?.currency && body.currency !== customer.currency) return { ok: false, error: `Para birimi uyumsuz. Müşteri para birimi: ${customer.currency}`, status: 400 };
  if (!Array.isArray(body?.items) || !body.items.length) return { ok: false, error: 'Proformada en az bir kalem olmalı', status: 400 };
  if (body.items.length > 500) return { ok: false, error: 'Proformada en çok 500 kalem olabilir', status: 400 };
  if (body.date && !parseDateInput(body.date)) return { ok: false, error: 'Proforma tarihi geçersiz', status: 400 };
  if (body.validUntil && !parseDateInput(body.validUntil)) return { ok: false, error: 'Geçerlilik tarihi geçersiz', status: 400 };
  const input = validateInvoiceInput({ items: body.items, vatRate: body.vatRate }, { isReturn: false });
  if (!input.ok) return { ok: false, error: input.error, status: 400 };

  const ids = Array.from(new Set(input.lines.map(l => l.productId).filter((x): x is string => !!x)));
  const products = new Map((ids.length ? await prisma.product.findMany({ where: { id: { in: ids }, companyId }, select: { id: true, code: true, unit: true, gtip: true } }) : []).map(p => [p.id, p]));
  const items: ProformaItem[] = input.lines.map(l => {
    const p = l.productId ? products.get(l.productId) : undefined;
    return {
      productId: l.productId, code: p?.code ?? null, description: l.description, quantity: l.quantity, unit: p?.unit ?? null,
      unitPrice: l.unitPrice, discount: l.discount, total: l.total, notes: text(l.notes, 500), gtip: l.gtip || p?.gtip || null,
      ...(l.sizes ? { sizes: l.sizes } : {}), ...(l.entered ? { entered: l.entered } : {}), ...(l.partVariantsData ? { partVariantsData: l.partVariantsData } : {}),
    };
  });
  const date = parseDocDate(body.date) ?? nowUtc();
  const validUntil = parseDateInput(body.validUntil === undefined ? defaultValidUntil(toDateInputValue(date)) : body.validUntil);
  if (validUntil && toDateInputValue(validUntil) < toDateInputValue(date)) return { ok: false, error: 'Geçerlilik tarihi belge tarihinden önce olamaz', status: 400 };
  return {
    ok: true,
    data: {
      date, validUntil, currency: customer.currency, items: items as unknown as Prisma.InputJsonValue,
      subtotal: input.subtotal, vatRate: input.vatRate, vatAmount: input.vatAmount, total: input.total,
      language: proformaLang(body.language), paymentTerms: text(body.paymentTerms, 200), deliveryTerms: text(body.deliveryTerms, 200), notes: text(body.notes, 2000),
    },
  };
}

export async function createProforma(companyId: string, user: { id?: string; name?: string | null }, customerId: string, data: Fields) {
  return prisma.$transaction(async tx => tx.proforma.create({
    data: {
      ...data, companyId, customerId, createdById: user.id ?? null, createdByName: user.name ?? null,
      no: await nextDocumentNumber('proforma', companyId, `PRF-${documentYear(data.date as Date)}-`, { db: tx }),
    },
  }));
}

/** Belge (PDF, e-posta) için proforma + müşteri + firma */
export async function loadProformaDoc(companyId: string, id: string) {
  const proforma = await prisma.proforma.findFirst({
    where: { id, companyId },
    include: { customer: { select: { id: true, name: true, taxId: true, taxOffice: true, address: true, district: true, city: true, country: true, isForeign: true, phone: true, email: true } } },
  });
  if (!proforma) return null;
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { name: true, address: true, district: true, city: true, taxId: true, taxOffice: true, phone: true, email: true, website: true, logoUrl: true, bankInfo: true },
  });
  return { proforma, company: company! };
}
