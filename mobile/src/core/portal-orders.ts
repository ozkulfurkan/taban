// Portal müşterisinin sipariş kuralları (web portalıyla aynı): süzgeçler, ana sayfadaki dikkat listeleri,
// iptal / talep hakkı ve tahmini tutar. Saf modül (testli).
import { PRODUCTION_STATUSES } from '@shared/order-status';
import { orderLines, type PortalOrder } from './portal';

export type PortalPrice = { unitPrice: number; currency: string };
export type RequestKind = 'CANCEL_REQUEST' | 'CHANGE_REQUEST';
export const REQUEST_LABEL: Record<RequestKind, string> = { CANCEL_REQUEST: 'İptal talebi', CHANGE_REQUEST: 'Değişiklik talebi' };

export type PortalFilter = 'all' | 'pending' | 'production' | 'shipped' | 'cancelled';
export const PORTAL_FILTERS: { key: PortalFilter; label: string; test: (s: string) => boolean }[] = [
  { key: 'all', label: 'Tümü', test: () => true },
  { key: 'pending', label: 'Bekleyen', test: s => s === 'ORDER_RECEIVED' },
  { key: 'production', label: 'Üretimde', test: s => PRODUCTION_STATUSES.includes(s) || s === 'READY_FOR_SHIPMENT' },
  { key: 'shipped', label: 'Sevk edilen', test: s => s === 'SHIPPED' },
  { key: 'cancelled', label: 'İptal', test: s => s === 'CANCELLED' },
];

const isOpen = (o: PortalOrder) => o.status !== 'SHIPPED' && o.status !== 'CANCELLED';
const DAY = 86_400_000;

/** Ana sayfada dikkat isteyen siparişler; boş liste gösterilmez */
export function portalFocus(orders: PortalOrder[], now = Date.now()) {
  return [
    { key: 'messages', title: 'Yanıt bekleyen mesajlar', list: orders.filter(o => (o.unreadMessages ?? 0) > 0) },
    { key: 'due', title: 'Termini yaklaşan (7 gün)', list: orders.filter(o => o.requestedDeliveryDate && isOpen(o) && new Date(o.requestedDeliveryDate).getTime() - now <= 7 * DAY) },
    { key: 'ready', title: 'Sevke hazır', list: orders.filter(o => o.status === 'READY_FOR_SHIPMENT') },
  ].filter(f => f.list.length > 0);
}

/** Firma onaylamadan doğrudan iptal; onaydan sonra talep (aynı anda tek açık talep) */
export function portalActions(o: PortalOrder) {
  const canCancel = o.status === 'ORDER_RECEIVED' && !o.confirmedAt;
  return { canCancel, canRequest: !canCancel && !o.openRequest && isOpen(o), waiting: isOpen(o) ? o.openRequest ?? null : null };
}

export const sourceLabel = (o: Pick<PortalOrder, 'source'>) =>
  (o.source === 'portal' ? 'Portaldan' : o.source === 'network' ? 'Firma ağından' : o.source === 'firm' ? 'Firma tarafından' : '');

const money = (n: number, cur: string, locale: string) => `${n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
export const priceText = (p?: PortalPrice | null, locale = 'tr-TR') => (p ? money(p.unitPrice, p.currency, locale) : '');

/** Tahmini tutar (firma portalda fiyat gösteriyorsa); dövizler ayrı yazılır. missing: fiyatı olmayan kalem var */
export function orderEstimate(o: PortalOrder, locale = 'tr-TR'): { text: string; missing: boolean } | null {
  if (!o.prices) return null;
  const sum: Record<string, number> = {};
  let missing = false;
  for (const l of orderLines(o)) {
    const p = l.productId ? o.prices[l.productId] : undefined;
    if (p) sum[p.currency] = (sum[p.currency] ?? 0) + p.unitPrice * Number(l.totalQuantity || 0);
    else missing = true;
  }
  const parts = Object.entries(sum).map(([c, v]) => money(v, c, locale));
  return parts.length ? { text: parts.join(' + '), missing } : null;
}
