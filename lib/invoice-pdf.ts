// Satış / iade belgesinin SoleCost PDF'i (e-Belgesi olmayan satışlar için). Proformayla aynı tasarım; yalnız sunucuda çalışır.
import { shownLine } from '@/lib/pack';
import { prisma } from '@/lib/prisma';
import { legalNote } from '@/lib/einvoice/codes';
import { proformaPdf } from '@/lib/proforma-pdf';
import { PDF_COMPANY } from '@/lib/pdf-company';
import type { PdfCompany } from '@/lib/pdf-letterhead';
import { formatDate } from '@/lib/time';
import { fileAscii } from '@/lib/statement-export';

export const invoicePdfName = (invoiceNo: string | null | undefined) => `${fileAscii(invoiceNo || 'satis').replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`;

/** PDF için satış, müşteri ve firma bilgisi; başka firmanın kaydı bulunmaz */
export async function loadInvoiceDoc(companyId: string, id: string) {
  const [invoice, company] = await Promise.all([
    prisma.invoice.findFirst({
      where: { id, companyId },
      include: {
        customer: { select: { id: true, name: true, taxId: true, taxOffice: true, address: true, district: true, city: true, country: true, isForeign: true, phone: true, email: true } },
        items: { include: { product: { select: { code: true, unit: true } } }, orderBy: { id: 'asc' } },
        edocument: { select: { kind: true, uuid: true, documentNo: true, status: true } },
      },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: { ...PDF_COMPANY, bankInfo: true } }),
  ]);
  return invoice && company ? { invoice, company } : null;
}

type PdfInvoice = {
  invoiceNo: string; date: Date | string; dueDate?: Date | string | null; irsaliyeNo?: string | null; sevkTarihi?: Date | string | null;
  currency: string; isReturn: boolean; subtotal: number; vatRate: number; vatAmount: number; total: number; notes?: string | null;
  einvoiceType?: string; exemptionCode?: string | null; exemptionNote?: string | null; withholdingCode?: string | null; withholdingRate?: number | null; withholdingAmount?: number;
  customer: Parameters<typeof proformaPdf>[0]['proforma']['customer'];
  items: { description: string; quantity: number; unit?: string | null; unitPrice: number; discount?: number | null; notes?: string | null; sizes?: unknown; entered?: unknown; product?: { code?: string | null; unit?: string | null } | null }[];
};

export async function invoicePdf(inv: PdfInvoice, company: PdfCompany): Promise<Buffer> {
  // İadede tutarlar eksi saklanır; belgede artı yazılır (belgenin adı zaten iade)
  const abs = (n: number | null | undefined) => Math.abs(n ?? 0);
  const money = (n: number) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${inv.currency}`;
  const items = inv.items.map(i => shownLine({ ...i, unit: i.unit ?? i.product?.unit ?? null })).map(i => {
    const quantity = abs(i.quantity), unitPrice = abs(i.unitPrice), discount = i.discount ?? 0;
    const code = i.product?.code ?? null;
    return {
      productId: null, code: code && !i.description.startsWith(`${code} · `) ? code : null, description: i.description, quantity, unit: i.unit ?? i.product?.unit ?? null, unitPrice, discount,
      total: Math.round(quantity * unitPrice * (1 - discount / 100) * 100) / 100,
      notes: i.notes ?? null, sizes: (i.sizes && typeof i.sizes === 'object' ? i.sizes : null) as Record<string, number> | null,
    };
  });
  const withholding = abs(inv.withholdingAmount);
  const exportReg = !inv.isReturn && inv.einvoiceType === 'IHRACKAYITLI';
  const legal = inv.isReturn ? null : legalNote(inv as Parameters<typeof legalNote>[0]);
  return proformaPdf({
    company, lang: 'tr',
    proforma: {
      no: inv.invoiceNo, date: inv.date, validUntil: inv.dueDate, currency: inv.currency, items,
      subtotal: abs(inv.subtotal), vatRate: inv.vatRate, vatAmount: abs(inv.vatAmount), total: abs(inv.total),
      notes: [legal, inv.notes?.trim()].filter(Boolean).join('\n\n') || null, customer: inv.customer,
    },
    sale: {
      title: inv.isReturn ? 'İADE BELGESİ' : 'SATIŞ BELGESİ', dueLabel: 'Vade',
      legal: 'Bu belge bilgi amaçlıdır, resmî fatura yerine geçmez.',
      extraRows: withholding > 0 ? [[`Tevkifat (${inv.withholdingRate}/10)`, `−${money(withholding)}`]]
        : exportReg ? [['Vergiler dahil (KDV tahsil edilmez)', money(abs(inv.subtotal) + abs(inv.vatAmount))]] : [],
      totalLabel: withholding > 0 || exportReg ? 'ÖDENECEK' : undefined,
      terms: [['İrsaliye No', inv.irsaliyeNo || null], ['Sevk tarihi', inv.sevkTarihi ? formatDate(inv.sevkTarihi) : null]],
    },
  });
}
