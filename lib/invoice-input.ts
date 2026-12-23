import { parseAmount, parseAmountOr, invoiceTotals } from '@/lib/money';
import { parseDateInput } from '@/lib/time';
import { cleanEntered, shownLine, type Entered } from '@/lib/pack';
import { cleanSizes } from '@/lib/shipment';
import { parseEInvoiceTax, forcesZeroVat, vatNotCollected, withholdingAmount, normalizeGtip, type EInvoiceTax } from '@/lib/einvoice/codes';

// Fatura oluşturma/düzenleme girdisinin sunucu tarafı doğrulaması.
// Ekrandaki formlar da bu kurallara uyar; API'ye doğrudan gelen hatalı veri
// (negatif miktar, %150 iskonto, "abc" fiyat...) kayda dönüşmez.

const MAX_QTY = 10_000_000;
const MAX_PRICE = 1_000_000_000;

export type NormalizedLine = {
  description: string;
  productId: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  notes: string | null;
  partVariantsData?: any;
  /** Asorti: numara → çift (yalnız toplamı miktara eşitse saklanır) */
  sizes?: Record<string, number>;
  /** GTİP (boşsa kayıtta ürün kartından alınır) */
  gtip?: string | null;
  /** Diğer birimle girildiyse yazıldığı hali (2 koli); quantity ve unitPrice ürünün kendi biriminde */
  entered?: Entered;
};

type Result =
  | { ok: true; lines: NormalizedLine[]; vatRate: number; subtotal: number; vatAmount: number; total: number; tax: EInvoiceTax & { withholdingAmount: number } }
  | { ok: false; error: string };

/** Kalemin asortisi: temiz numara dağılımı; toplamı miktara eşit değilse (miktar elle değişti) yok sayılır */
export function invoiceSizes(raw: unknown, quantity: number): Record<string, number> | undefined {
  const sizes = cleanSizes(raw);
  const keys = Object.keys(sizes);
  if (!keys.length) return undefined;
  const sum = keys.reduce((a, k) => a + sizes[k], 0);
  return Math.abs(sum - quantity) < 1e-9 ? sizes : undefined;
}

/**
 * Fatura türü (G-33): istisna / ihraç kayıtlıda KDV %0 uygulanır; tevkifatta toplam = ara toplam + KDV − tevkifat
 * (cari bakiyeye alıcının ödeyeceği tutar işlenir). `taxFallback`: düzenlemede mevcut faturanın türü.
 */
export function validateInvoiceInput(body: any, opts: { defaultVatRate?: number; taxFallback?: Partial<EInvoiceTax>; isReturn?: boolean } = {}): Result {
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Faturada en az bir kalem olmalı' };
  }

  const taxRes = parseEInvoiceTax(body, opts.taxFallback, opts.isReturn ?? !!body?.isReturn);
  if (!taxRes.ok) return taxRes;
  const tax = taxRes.tax;
  const vatRate = forcesZeroVat(tax.einvoiceType) ? 0 : parseAmountOr(body?.vatRate, opts.defaultVatRate ?? 0);
  if (tax.einvoiceType === 'TEVKIFAT' && !(vatRate > 0)) return { ok: false, error: 'Tevkifatlı faturada KDV oranı 0\'dan büyük olmalı' };
  if (tax.einvoiceType === 'IHRACKAYITLI' && !(vatRate > 0)) return { ok: false, error: 'İhraç kayıtlı faturada KDV oranı seçilmeli (KDV hesaplanır, tahsil edilmez)' };
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
    return { ok: false, error: 'KDV oranı 0 ile 100 arasında olmalı' };
  }

  if (body?.date && !parseDateInput(body.date)) return { ok: false, error: 'Fatura tarihi geçersiz' };
  if (body?.dueDate && !parseDateInput(body.dueDate)) return { ok: false, error: 'Vade tarihi geçersiz' };

  const lines: Omit<NormalizedLine, 'total'>[] = [];
  for (let idx = 0; idx < items.length; idx++) {
    const i = items[idx] ?? {};
    const n = `${idx + 1}. kalem`;
    const quantity = parseAmount(i.quantity);
    const unitPrice = parseAmount(i.unitPrice);
    const discount = parseAmountOr(i.discount, 0);
    if (!Number.isFinite(quantity) || quantity <= 0) return { ok: false, error: `${n}: miktar 0'dan büyük olmalı` };
    if (quantity > MAX_QTY) return { ok: false, error: `${n}: miktar çok büyük` };
    if (!Number.isFinite(unitPrice) || unitPrice < 0) return { ok: false, error: `${n}: birim fiyat geçersiz` };
    if (unitPrice > MAX_PRICE) return { ok: false, error: `${n}: birim fiyat çok büyük` };
    if (!Number.isFinite(discount) || discount < 0 || discount > 100) return { ok: false, error: `${n}: iskonto %0 ile %100 arasında olmalı` };
    const description = String(i.description ?? '').trim();
    if (!description) return { ok: false, error: `${n}: açıklama boş olamaz` };
    lines.push({
      description: description.slice(0, 500),
      productId: i.productId || null,
      quantity,
      unitPrice,
      discount,
      notes: i.notes || null,
      partVariantsData: Array.isArray(i.partVariantsData) && i.partVariantsData.length > 0 ? i.partVariantsData : undefined,
      sizes: invoiceSizes(i.sizes, quantity),
      gtip: normalizeGtip(i.gtip),
      entered: i.productId ? cleanEntered(i.entered, quantity, unitPrice) : undefined,
    });
  }

  const totals = invoiceTotals(lines.map(shownLine), vatRate);
  const withheld = tax.einvoiceType === 'TEVKIFAT' ? withholdingAmount(totals.vatAmount, tax.withholdingRate) : 0;
  return {
    ok: true,
    lines: lines.map((l, k) => ({ ...l, total: totals.lineTotals[k] })),
    vatRate,
    subtotal: totals.subtotal,
    vatAmount: totals.vatAmount,
    // İhraç kayıtlı: KDV gösterilir, cariye yalnız matrah işlenir
    total: vatNotCollected(tax.einvoiceType) ? totals.subtotal : Math.round((totals.total - withheld) * 100) / 100,
    tax: { ...tax, withholdingAmount: withheld },
  };
}

/**
 * Asortisi kayıtlı olmayan eski fatura kalemleri (G-26 öncesi): fatura bir sevk fişinden işlendiyse
 * numaralar fişin kalemlerinden alınır. Eşleşme ürün + miktar; her fiş kalemi bir kez kullanılır.
 */
export function sizesFromDispatch<T extends { productId?: string | null; quantity: number; sizes?: unknown }>(
  items: T[], dispatchLines: Array<{ productId?: string | null; qty?: number; sizes?: unknown; invoiced?: boolean }>,
): Array<T & { sizes?: unknown }> {
  const pool = dispatchLines.filter(l => !l.invoiced && invoiceSizes(l.sizes, Number(l.qty) || 0));
  const used = new Set<number>();
  return items.map(it => {
    if (invoiceSizes(it.sizes, it.quantity)) return it;
    const k = pool.findIndex((l, i) => !used.has(i) && (l.productId ?? null) === (it.productId ?? null) && Math.abs((Number(l.qty) || 0) - it.quantity) < 1e-9);
    if (k < 0) return it;
    used.add(k);
    return { ...it, sizes: pool[k].sizes };
  });
}
