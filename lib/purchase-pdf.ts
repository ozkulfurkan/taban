// Alış / tedarikçiye iade belgesinin SoleCost PDF'i (satış belgesiyle aynı tasarım). Yalnız sunucuda çalışır.
import { shownLine } from '@/lib/pack';
import { prisma } from '@/lib/prisma';
import { proformaPdf } from '@/lib/proforma-pdf';
import { PDF_COMPANY } from '@/lib/pdf-company';
import { purchaseLineUnit } from '@/lib/material-units';
import { unitFromCode } from '@/lib/einvoice/item-match';
import type { IncomingLine } from '@/lib/einvoice/ubl-lines';
import { fileAscii } from '@/lib/statement-export';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Alışın PDF'i; başka firmanın kaydı bulunmaz (null) */
export async function purchasePdf(companyId: string, id: string): Promise<{ name: string; pdf: Buffer } | null> {
  const [p, company] = await Promise.all([
    prisma.purchase.findFirst({
      where: { id, companyId },
      include: {
        supplier: true,
        incomingDocument: { select: { lines: true } },
        purchaseMaterials: { orderBy: { createdAt: 'asc' }, include: { material: { select: { name: true, unit: true } }, product: { select: { name: true, code: true, unit: true } } } },
      },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: PDF_COMPANY }),
  ]);
  if (!p || !company) return null;
  // Gelen e-Faturadan kaydedilen alışta kalemler faturanın kendi satırlarıdır
  const eLines = Array.isArray(p.incomingDocument?.lines) ? (p.incomingDocument!.lines as unknown as IncomingLine[]) : null;
  const items = eLines?.length
    ? eLines.map(l => ({ productId: null, code: l.code, description: l.name, quantity: l.qty, unit: unitFromCode(l.unitCode), unitPrice: l.unitPrice, discount: 0, total: r2(l.net), notes: null, sizes: null }))
    : p.purchaseMaterials.map(pm => {
      const l = shownLine({ quantity: pm.kgAmount, unitPrice: pm.pricePerKg ?? 0, unit: purchaseLineUnit(pm as any), entered: pm.entered });
      return {
        productId: null, code: pm.product?.code ?? null, description: pm.product?.name ?? pm.material?.name ?? 'Kalem', quantity: l.quantity, unit: l.unit ?? null, unitPrice: l.unitPrice,
        discount: 0, total: r2(l.quantity * l.unitPrice), notes: null, sizes: (pm.sizes && typeof pm.sizes === 'object' ? pm.sizes : null) as Record<string, number> | null,
      };
    });
  const vatRate = Number(p.vatRate) || 0;
  const subtotal = r2(p.total / (1 + vatRate / 100));
  const no = p.invoiceNo || '-';
  const s = p.supplier;
  const pdf = await proformaPdf({
    company, lang: 'tr',
    proforma: {
      no, date: p.date, currency: p.currency, items, subtotal, vatRate, vatAmount: r2(p.total - subtotal), total: p.total, notes: p.notes,
      customer: { name: s?.name ?? '', taxId: s?.taxId, taxOffice: s?.taxOffice, address: s?.address, district: s?.district, city: s?.city, phone: s?.phone, email: s?.email },
    },
    sale: {
      title: p.isReturn ? 'İADE BELGESİ' : 'ALIŞ BELGESİ', partyLabel: 'TEDARİKÇİ', dueLabel: 'Vade',
      legal: 'Bu belge bilgi amaçlıdır, resmî fatura yerine geçmez.', extraRows: [], terms: [],
    },
  });
  return { name: `${fileAscii(p.invoiceNo || 'alis').replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`, pdf };
}
