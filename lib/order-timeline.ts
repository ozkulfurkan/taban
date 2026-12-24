// G-27 F-1/E-3: sipariş durum çizgisi ve tek dokunuşla sonraki adım (saf modül: web ve mobil @shared/order-timeline).
// Ana aşamalar: Alındı → Üretimde → Hazır → Sevk → Cariye işlendi. Kalıplama / boya / paketleme "Üretimde"nin altında yazılır.
import { PRODUCTION_STATUSES, isProduced, statusLabel } from './order-status';
import { formatQty } from './order-units';
import { remainingLines, shipLines, shippedSoFar } from './shipment';

export type Stage = { key: string; label: string; state: 'done' | 'current' | 'partial' | 'todo'; sub?: string };

export type TimelineInput = {
  status: string; unit?: string | null; sellerType?: string | null; confirmedAt?: string | null; external: boolean;
  total: number; shipped: number; remaining: number; postedCount: number; shipmentCount: number; invoiced: boolean;
};

export function timelineStages(o: TimelineInput): Stage[] {
  const inProd = PRODUCTION_STATUSES.includes(o.status);
  const ready = o.status === 'READY_FOR_SHIPMENT';
  const shippedAll = o.status === 'SHIPPED';
  // Bir kısmı sevk edildiyse sipariş alınmış ve o kısım hazırlanmıştır: çizgi "Alındı"da kalmaz
  const partial = !shippedAll && o.shipped > 0;
  const past = (k: 'prod' | 'ready') => (k === 'prod' ? inProd || ready || shippedAll : ready || shippedAll);
  const unit = o.unit ?? 'çift';
  const shipSub = shippedAll
    ? (o.remaining > 0 ? `Eksik kapandı · ${formatQty(o.shipped, unit)} / ${formatQty(o.total, unit)}` : formatQty(o.shipped || o.total, unit))
    : o.shipped > 0 ? `Kısmi · ${formatQty(o.shipped, unit)} / ${formatQty(o.total, unit)}` : undefined;
  const allPosted = o.invoiced || (o.shipmentCount > 0 && o.postedCount === o.shipmentCount);
  return [
    { key: 'received', label: 'Alındı', state: o.status === 'ORDER_RECEIVED' && !partial ? 'current' : 'done',
      sub: o.status === 'ORDER_RECEIVED' && o.external && !o.confirmedAt ? 'Onay bekliyor' : undefined },
    { key: 'prod', label: isProduced(o.unit, o.sellerType) ? 'Üretimde' : 'Hazırlanıyor', state: inProd ? 'current' : past('prod') || partial ? 'done' : 'todo',
      sub: inProd && o.status !== 'IN_PRODUCTION' ? statusLabel(o.status, o.unit, o.sellerType) : undefined },
    { key: 'ready', label: 'Hazır', state: ready && o.shipped === 0 ? 'current' : past('ready') || o.shipped > 0 ? 'done' : 'todo' },
    { key: 'ship', label: shippedAll && o.remaining > 0 ? 'Eksik kapandı' : partial ? 'Kısmen sevk edildi' : 'Sevk edildi', state: shippedAll ? 'done' : o.shipped > 0 ? 'partial' : 'todo', sub: shipSub },
    { key: 'post', label: 'Cariye işlendi', state: allPosted ? 'done' : o.postedCount > 0 ? 'partial' : 'todo',
      sub: !allPosted && o.postedCount > 0 ? `${o.postedCount} / ${o.shipmentCount} sevkiyat` : undefined },
  ];
}

export type NextStep = { kind: 'status'; to: string; label: string } | { kind: 'ship'; label: string } | { kind: 'confirm'; label: string } | null;

/** Sonraki tek adım: durum değişikliği ya da sevk ekranı */
export function nextStep(o: { status: string; unit?: string | null; sellerType?: string | null; confirmedAt?: string | null; external: boolean; remaining: number; shipped?: number }): NextStep {
  if (o.status === 'CANCELLED' || o.status === 'SHIPPED') return null;
  if (o.status === 'ORDER_RECEIVED') {
    if (o.external && !o.confirmedAt) return { kind: 'confirm', label: 'Önce siparişi onaylayın' };
    if ((o.shipped ?? 0) > 0 && o.remaining > 0) return { kind: 'ship', label: 'Kalanı sevk et' };
    return { kind: 'status', to: 'IN_PRODUCTION', label: isProduced(o.unit, o.sellerType) ? 'Üretime al' : 'Hazırlamaya başla' };
  }
  if (PRODUCTION_STATUSES.includes(o.status)) return { kind: 'status', to: 'READY_FOR_SHIPMENT', label: 'Hazır' };
  return o.remaining > 0 ? { kind: 'ship', label: 'Sevk et' } : null;
}

type OrderLike = Parameters<typeof shipLines>[0] & {
  status: string; confirmedAt?: string | Date | null; invoiceId?: string | null;
  link?: unknown; portalCustomer?: unknown; portalCustomerId?: string | null; sellerType?: string | null;
  shipments?: Array<{ items?: unknown; invoiceId?: string | null }> | null;
};

/** E-2: onay yalnız karşı taraftan gelen siparişte (firma ağı / portal) sorulur */
export const isExternalOrder = (o: Pick<OrderLike, 'link' | 'portalCustomer' | 'portalCustomerId'>) => !!(o.link || o.portalCustomer || o.portalCustomerId);

/** Sipariş kaydından çizgi girdisi (web ve mobil sipariş detayı) */
export function timelineInput(o: OrderLike): TimelineInput {
  const shipments = Array.isArray(o.shipments) ? o.shipments : [];
  const remaining = Math.round(remainingLines(shipLines(o), shippedSoFar(shipments)).reduce((a, l) => a + l.remaining, 0) * 1000) / 1000;
  const total = Number(o.totalQuantity) || 0;
  return {
    status: o.status, unit: o.unit, sellerType: o.sellerType, confirmedAt: o.confirmedAt ? String(o.confirmedAt) : null, external: isExternalOrder(o),
    total, remaining, shipped: Math.max(0, Math.round((total - remaining) * 1000) / 1000),
    postedCount: shipments.filter(x => x.invoiceId).length, shipmentCount: shipments.length, invoiced: !!o.invoiceId,
  };
}

/** Kapanmış (Sevk Edildi) ama kalanı olan sipariş: "Eksik kapandı" */
export const isShortClosed = (status: string, remaining: number | null | undefined) => status === 'SHIPPED' && (remaining ?? 0) > 0;
