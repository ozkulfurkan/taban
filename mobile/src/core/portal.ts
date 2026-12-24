// Müşteri portalı: sipariş durumları, beden dağılımı ve sepetten sipariş gövdesi (web portalıyla aynı)
import { cleanQuantity, isPairUnit, orderUnit } from '@shared/order-units';
import { compareSizes, defaultSizes, isSized } from '@shared/sizes';
import { stepIndexOf } from '@shared/order-status';
import { cleanShore } from '@shared/shore';
import type { ShippedLine } from '@shared/shipment';

export { formatDiff } from '@shared/shipment';
export { DEFAULT_SHORE_LEVEL, DEFAULT_SHORE_VALUE, SHORE_LEVELS, SHORE_NOTE, variantText } from '@shared/shore';

export { formatQty, isPairUnit, orderUnit, unitDecimals } from '@shared/order-units';
// G-27 F-2: termin durumu (gecikti / bugün / 2 gün içinde), web ve günlük e-postayla aynı kural
export { DUE_LABEL, dueState, type DueState } from '@shared/order-due';

export type CatalogProduct = {
  id: string; code: string | null; name: string; description: string | null; sizes: string[]; unit?: string | null;
  parts?: { id?: string; name: string; sortOrder?: number }[];
  /** Bedenle mi miktarla mı sipariş edilir (boşsa: çift bedenli) ve shore sorulur mu (boşsa: çift dışında) */
  sized?: boolean | null; shore?: boolean;
  /** Hizmet kalemi: renk sorulmaz */
  trackStock?: boolean | null;
  /** Ürün kartındaki hazır renkler */
  colors?: string[];
  /** Alıcının bu ürünü daha önce alması (sunucu en son alınanı üste sıralar) */
  purchased?: { count: number; lastAt: string } | null;
  /** Fotoğraf sürümü (yoksa fotoğraf yok); katalog adresinin altında /{id}/image */
  imageUpdatedAt?: string | null;
  /** Firma portalda fiyat gösteriyorsa müşterinin fiyatı */
  price?: { unitPrice: number; currency: string } | null;
};

export type OrderItem = {
  productId: string | null; productCode: string; productName: string; color: string;
  sizeDistribution: Record<string, number>; totalQuantity: number;
  /** çift dışındaki birimlerde miktar */
  unit?: string; quantity?: number;
  /** hammaddede renk yerine shore: seviye ve değer (varsayılan Standart · 65, ±2) */
  shoreLevel?: string; shoreValue?: number;
};

export type PortalOrder = {
  id: string; orderNo: string; status: string; createdAt: string; totalQuantity: number; unit?: string | null;
  /** Satıcı firmanın tipi: aşama adları buna göre */
  sellerType?: string | null;
  productCode?: string | null; color?: string | null; material?: string | null; notes?: string | null;
  sizeDistribution: Record<string, number>; orderItems?: OrderItem[] | null;
  colorPartials?: { name: string; color: string }[] | null;
  requestedDeliveryDate?: string | null; confirmedDeliveryDate?: string | null;
  /** Satıcının onay zamanı ("Alındı" adımında onay bekliyor / onaylandı) */
  confirmedAt?: string | null;
  /** Portal / liste: siparişin nereden geldiği, karşı tarafın okunmamış mesajları ve yanıt bekleyen talep */
  source?: 'portal' | 'network' | 'firm';
  unreadMessages?: number;
  openRequest?: 'CANCEL_REQUEST' | 'CHANGE_REQUEST' | null;
  /** Firma portalda fiyat gösteriyorsa: ürün kimliği → birim fiyat */
  prices?: Record<string, { unitPrice: number; currency: string }> | null;
  product?: { id: string; name: string; code: string | null } | null;
  /** Gelen siparişte sevk edilmemiş kalan miktar ve onun hammadde kg'ı (reçete yoksa null) */
  remainingQty?: number | null; remainingKg?: number | null;
  statusHistory?: { id: string; status: string; note?: string | null; createdAt: string }[];
  /** Tüm sevkiyatlar (kısmi sevk); G-23: her biri sevk fişi ve ayrı satış olarak cariye işlenir */
  shipments?: OrderShipment[] | null;
  shipment?: {
    id?: string; dispatchId?: string | null; invoiceId?: string | null;
    shipmentDate: string; deliveryNoteNo?: string | null; trackingNo?: string | null; carrier?: string | null; notes?: string | null;
    /** Sevk edilen gerçek miktarlar (sipariş miktarından az/çok olabilir) */
    items?: ShippedLine[] | null; totalQuantity?: number | null;
  } | null;
};

/** Sevk fişi satırında fiyatı eksik kalem (i = fiş satır no; unitPrice null ise fiyat girilmeli) */
export type MissingPrice = { i: number; name: string; qty: number; unit: string | null; unitPrice?: number | null };
export type OrderShipment = {
  id: string; shipmentDate: string; deliveryNoteNo?: string | null; totalQuantity?: number | null; invoiceId?: string | null;
  items?: ShippedLine[] | null; dispatchId?: string | null;
  dispatch?: { id: string; no: string; status: string; invoiceId: string | null; invoiceNo: string | null; missing: MissingPrice[];
    /** Sevk fişinin e-İrsaliyesi (gönderim web'den) */
    edocument?: { id: string; kind: string; documentNo: string; status: string; message: string | null; sentAt: string | null } | null } | null;
};

// Durum adımları ürün birimine göre (web ile aynı kural): taban 7 adım, hammadde vb. 4 adım
export { isConfirmed, orderSteps, stageLabel, statusLabel } from '@shared/order-status';
export const stepIndex = stepIndexOf;

export function statusTone(status: string, confirmedAt?: string | null): 'primary' | 'warning' | 'success' | 'danger' {
  if (status === 'CANCELLED') return 'danger';
  if (status === 'ORDER_RECEIVED' && !confirmedAt) return 'warning';
  if (status === 'SHIPPED' || status === 'READY_FOR_SHIPMENT') return 'success';
  if (status === 'ORDER_RECEIVED') return 'primary';
  return 'warning';
}

/** Ürünün numaraları / bedenleri; tanımlı değilse çiftte 36–46, diğer birimlerde S–XL (web ile aynı) */
export const sizesOf = (p: { sizes?: string[] | null; unit?: string | null }) => (p.sizes?.length ? p.sizes : defaultSizes(p.unit));
export const shoreOf = (p: Pick<CatalogProduct, 'unit' | 'shore'>) => p.shore ?? !isPairUnit(p.unit);

/** Beden adetleri: boş/eksi/ondalık girişleri temizler, yalnızca 0'dan büyükleri tutar */
export function cleanSizes(sizes: string[], raw: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sizes) {
    const n = parseInt((raw[s] ?? '').replace(/\D/g, ''), 10);
    if (n > 0) out[s] = n;
  }
  return out;
}

export const sumSizes = (d: Record<string, number>) => Object.values(d).reduce((s, v) => s + (Number(v) || 0), 0);

/** Sepete eklenecek kalem; hata varsa mesaj döner. Bedenli ürün: beden adetleri (çiftte renk şart); diğerleri: miktar */
export function cartItem(
  p: CatalogProduct, color: string, raw: Record<string, string>, qtyText = '', shore?: { level?: string; value?: string | number },
): OrderItem | string {
  const unit = orderUnit(p.unit);
  if (!isSized(p)) {
    const quantity = cleanQuantity(qtyText, unit);
    if (quantity === null) return `Geçerli bir miktar girin (${unit}).`;
    if (!shoreOf(p)) {
      return { productId: p.id, productCode: p.code || '', productName: p.name, color: color.trim(), sizeDistribution: {}, totalQuantity: quantity, unit, quantity };
    }
    // Hammaddede renk yok: shore seviyesi ve değeri
    const sh = cleanShore(shore?.level, shore?.value);
    if ('error' in sh) return sh.error;
    return { productId: p.id, productCode: p.code || '', productName: p.name, color: '', sizeDistribution: {}, totalQuantity: quantity, unit, quantity, ...sh };
  }
  if (isPairUnit(unit) && !color.trim()) return 'Renk girin.';
  const sizeDistribution = cleanSizes(sizesOf(p), raw);
  const totalQuantity = sumSizes(sizeDistribution);
  if (totalQuantity === 0) return 'En az 1 adet girin.';
  return { productId: p.id, productCode: p.code || '', productName: p.name, color: color.trim(), sizeDistribution, totalQuantity, unit };
}

/** Sepetten paket sipariş gövdesi (POST /api/portal/me/orders) */
export function orderBody(items: OrderItem[], requestedDeliveryDate: string, notes: string) {
  return {
    orderItems: items,
    requestedDeliveryDate: requestedDeliveryDate || undefined,
    notes: notes.trim() || undefined,
  };
}

/** Siparişin satırları: paket siparişte kalemler, tekli siparişte tek satır */
export function orderLines(o: PortalOrder): OrderItem[] {
  if (Array.isArray(o.orderItems) && o.orderItems.length) return o.orderItems;
  return [{
    productId: o.product?.id ?? null,
    productCode: o.productCode || o.product?.code || '',
    productName: o.product?.name || '',
    color: o.color || '',
    sizeDistribution: o.sizeDistribution || {},
    totalQuantity: o.totalQuantity,
    unit: orderUnit(o.unit),
  }];
}

/** "38×12 · 39×24" biçiminde beden özeti (beden sırasıyla) */
export function sizeSummary(d: Record<string, number>) {
  return Object.entries(d)
    .filter(([, q]) => Number(q) > 0)
    .sort(([a], [b]) => compareSizes(a, b))
    .map(([s, q]) => `${s}×${q}`)
    .join(' · ');
}
