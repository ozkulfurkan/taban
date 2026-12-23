// Satış kopyalama (saf modül, testli; web ve mobil ortak): kalemler yeni belgeye taşınır.
// Fiyat önceliği: yeni carinin o ürün için özel fiyatı (aynı dövizde) → kaynak fiyat (döviz farklıysa güncel kurla çevrilir).
import type { Entered } from './pack';
import { convertAmount, type Rates } from './fx';

export type CopySourceItem = {
  productId?: string | null; description?: string | null; quantity: number; unitPrice: number; discount?: number | null;
  notes?: string | null; partVariantsData?: unknown; sizes?: unknown; entered?: unknown;
};
export type CopiedItem = {
  productId: string | null; description: string; quantity: number; unitPrice: number | null; discount: number;
  notes: string; partVariantsData?: unknown[]; sizes?: Record<string, number>; entered?: Entered;
};

export function copyInvoiceItems(
  items: CopySourceItem[],
  opts: { from: string; to: string; rates: Rates; special?: Record<string, { unitPrice: number; currency: string }> },
) {
  let converted = false;
  let missing = false;
  let special = false;
  const out: CopiedItem[] = items.map(i => {
    const sp = i.productId ? opts.special?.[i.productId] : undefined;
    let price: number | null = i.unitPrice;
    if (sp && sp.currency === opts.to && sp.unitPrice > 0) {
      price = sp.unitPrice;
      if (Math.abs(sp.unitPrice - i.unitPrice) > 0.004 || opts.from !== opts.to) special = true;
    } else if (opts.from !== opts.to) {
      price = convertAmount(i.unitPrice, opts.from, opts.to, opts.rates);
      if (price == null) missing = true; else converted = true;
    }
    const e = i.entered as Entered | null | undefined;
    return {
      productId: i.productId || null,
      description: i.description ?? '',
      quantity: i.quantity,
      unitPrice: price,
      discount: i.discount ?? 0,
      notes: i.notes ?? '',
      partVariantsData: Array.isArray(i.partVariantsData) && i.partVariantsData.length ? i.partVariantsData : undefined,
      // Koliyle yazılmış kalem koli olarak kopyalanır; fiyat değiştiyse koli fiyatı da değişir
      entered: e && e.qty > 0 && price != null ? { ...e, price: price === i.unitPrice ? e.price : Math.round(price * (i.quantity / e.qty) * 10000) / 10000 } : undefined,
      sizes: i.sizes && typeof i.sizes === 'object' && !Array.isArray(i.sizes) ? (i.sizes as Record<string, number>) : undefined,
    };
  });
  return { items: out, converted, missing, special };
}

/** Kopyalama uyarısı: "Fiyatlar USD → TRY güncel kurla çevrildi; kontrol edin." */
export function copyNotice(r: { converted: boolean; missing: boolean; special: boolean }, from: string, to: string): string | undefined {
  const parts: string[] = [];
  if (r.converted) parts.push(`Fiyatlar ${from} → ${to} güncel kurla çevrildi; kontrol edin.`);
  if (r.missing) parts.push(`${from} → ${to} kuru bulunamadığı için bazı fiyatlar boş; elle girin.`);
  if (r.special) parts.push('Müşteriye özel fiyatı olan kalemlerde özel fiyat kullanıldı.');
  return parts.length ? parts.join(' ') : undefined;
}
