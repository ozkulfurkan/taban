// Satış, iade ve alış belgelerinin ortak kalem modeli ve tutar hesapları.
// Ekrandaki girişler Türkçe biçimde tutulur ("12,50"); hesaplarda sayıya çevrilir.
import { fromPriceInput, toPriceInput } from './price-input';
import { round2 } from './money';
import { toBase, type Entered, type Pack } from './pack';

export type DocKind = 'sale' | 'return' | 'purchase' | 'purchaseReturn';

// Alış ve tedarikçiye iade aynı kalem modelini kullanır (hammadde ya da ürün, KDV/iskonto yok)
export const isPurchaseKind = (k: DocKind) => k === 'purchase' || k === 'purchaseReturn';
export type LineType = 'product' | 'material' | 'free';

export interface DocLine {
  key: string;
  itemType: LineType;
  productId?: string;
  materialId?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string; // yüzde
  notes: string;
  partVariantsData?: Array<{ partId: string; materialId: string }>;
  /** Asorti (numara → çift); sunucu yalnız toplam miktara eşitse saklar */
  sizes?: Record<string, number>;
  /** Seçiliyse miktar ve fiyat bu birimde yazılır (koli); kayıtta ürünün kendi birimine çevrilir */
  pack?: Pack;
}

let seq = 0;
export const newLineKey = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyLine(prefill: Partial<DocLine> = {}): DocLine {
  return { key: newLineKey(), itemType: 'free', description: '', quantity: '1', unitPrice: '', discount: '0', notes: '', ...prefill };
}

/** Kalemin ürünün kendi birimindeki miktarı (stok, reçete, beden toplamı) */
export const lineBaseQty = (l: Pick<DocLine, 'quantity' | 'pack'>) => (l.pack ? toBase(fromPriceInput(l.quantity), 0, l.pack).quantity : fromPriceInput(l.quantity));

/** Kaydedilecek miktar ve fiyat; diğer birimle girildiyse yazıldığı hali de */
function lineAmounts(l: DocLine): { quantity: number; unitPrice: number; entered?: Entered } {
  const qty = fromPriceInput(l.quantity), price = fromPriceInput(l.unitPrice);
  return l.pack ? { ...toBase(qty, price, l.pack), entered: { unit: l.pack.unit, qty, price } } : { quantity: qty, unitPrice: price };
}

/** Kayıtlı kalem diğer birimle girilmişse ekranda o birimle açılır */
function fromEntered(e: any, quantity: number): Pick<DocLine, 'quantity' | 'unitPrice' | 'pack'> | null {
  if (!e || !(Number(e.qty) > 0)) return null;
  return { quantity: toPriceInput(e.qty), unitPrice: toPriceInput(e.price), pack: { unit: e.unit, size: Math.round((quantity / e.qty) * 1e6) / 1e6 } };
}

export function lineGross(l: Pick<DocLine, 'quantity' | 'unitPrice'>) {
  return fromPriceInput(l.quantity) * fromPriceInput(l.unitPrice);
}

export function lineNet(l: Pick<DocLine, 'quantity' | 'unitPrice' | 'discount'>) {
  return round2(lineGross(l) * (1 - fromPriceInput(l.discount || '0') / 100));
}

export function docTotals(lines: DocLine[], vatRate: number) {
  const subtotal = round2(lines.reduce((s, l) => s + lineNet(l), 0));
  const vatAmount = round2(subtotal * (vatRate || 0) / 100);
  return { subtotal, vatAmount, total: round2(subtotal + vatAmount) };
}

// Kayıtlı fatura kalemini ekran satırına çevirir
export function lineFromInvoiceItem(i: any): DocLine {
  return {
    key: newLineKey(),
    itemType: i.productId ? 'product' : 'free',
    productId: i.productId || undefined,
    description: i.description ?? '',
    quantity: toPriceInput(i.quantity),
    unitPrice: toPriceInput(i.unitPrice),
    discount: toPriceInput(i.discount ?? 0),
    notes: i.notes ?? '',
    partVariantsData: Array.isArray(i.partVariantsData) && i.partVariantsData.length ? i.partVariantsData : undefined,
    sizes: i.sizes && typeof i.sizes === 'object' && !Array.isArray(i.sizes) ? i.sizes : undefined,
    ...fromEntered(i.entered, i.quantity),
  };
}

// Kayıtlı alış kalemini (PurchaseMaterial) ekran satırına çevirir
export function lineFromPurchaseMaterial(pm: any): DocLine {
  const isProduct = !!pm.productId;
  const name = isProduct
    ? (pm.product ? `${pm.product.name}${pm.product.code ? ` [${pm.product.code}]` : ''}` : 'Ürün')
    : (pm.material?.name ?? 'Hammadde');
  return {
    key: newLineKey(),
    itemType: isProduct ? 'product' : 'material',
    productId: pm.productId || undefined,
    materialId: pm.materialId || undefined,
    description: name,
    quantity: toPriceInput(pm.kgAmount),
    unitPrice: toPriceInput(pm.pricePerKg ?? ''),
    discount: '0',
    notes: '',
    sizes: pm.sizes && typeof pm.sizes === 'object' && !Array.isArray(pm.sizes) ? pm.sizes : undefined,
    ...fromEntered(pm.entered, pm.kgAmount),
  };
}

// API gövdeleri
export function invoiceItemsPayload(lines: DocLine[]) {
  return lines.map(l => ({
    productId: l.productId || null,
    description: l.description,
    ...lineAmounts(l),
    discount: fromPriceInput(l.discount || '0'),
    notes: l.notes || null,
    partVariantsData: l.partVariantsData ?? null,
    ...(l.sizes ? { sizes: l.sizes } : {}),
  }));
}

export function purchaseItemsPayload(lines: DocLine[], subcontractorId?: string) {
  return lines.map(l => {
    const { quantity: qty, unitPrice, entered } = lineAmounts(l);
    return {
    productId: l.itemType === 'product' ? l.productId || null : null,
    materialId: l.itemType === 'material' ? l.materialId || null : null,
    subcontractorId: l.itemType === 'material' && subcontractorId ? subcontractorId : null,
    description: l.description,
    qty, unitPrice,
    ...(entered ? { entered } : {}),
    ...(l.sizes ? { sizes: l.sizes } : {}),
    };
  });
}

// Kaydetmeden önce satır kontrolü; hata metni ya da null
export function lineProblem(kind: DocKind, l: DocLine, index: number): string | null {
  const n = index + 1;
  if (!(fromPriceInput(l.quantity) > 0)) return `${n}. kalem: miktar 0'dan büyük olmalı`;
  if (!(fromPriceInput(l.unitPrice) >= 0)) return `${n}. kalem: birim fiyat geçersiz`;
  if (isPurchaseKind(kind) && !(l.productId || l.materialId)) return `${n}. kalem: ürün ya da hammadde seçin`;
  if (!isPurchaseKind(kind) && !l.description.trim()) return `${n}. kalem: açıklama girin`;
  const d = fromPriceInput(l.discount || '0');
  if (d < 0 || d > 100) return `${n}. kalem: iskonto 0-100 arasında olmalı`;
  return null;
}
