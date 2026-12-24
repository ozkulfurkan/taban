// Müşteri siparişi (SoleOrder) durumları: adlar, rozet renkleri ve adımlar. Adımlar ürün birimine ve SATICI firmanın tipine
// bağlıdır (sellerType); siparişi veren portal müşterisi ve bağlı firma da satıcının aşamalarını görür.
// Saf modül: web, sunucu ve mobil (@shared/order-status) aynı kuralı kullanır.
import { companyProfile } from './company-profile';
import { isPairUnit } from './order-units';

export const ORDER_STATUS_LABEL: Record<string, string> = {
  ORDER_RECEIVED: 'Sipariş Alındı', IN_PRODUCTION: 'Üretimde', MOLDING: 'Kalıplama',
  PAINTING: 'Boya/Apre', PACKAGING: 'Paketleme', READY_FOR_SHIPMENT: 'Sevkiyata Hazır', SHIPPED: 'Sevk Edildi',
  CANCELLED: 'İptal Edildi',
};

export const ORDER_STATUS_COLOR: Record<string, string> = {
  ORDER_RECEIVED: 'bg-brand-100 text-brand-800', IN_PRODUCTION: 'bg-orange-100 text-orange-700',
  MOLDING: 'bg-brand-100 text-brand-800', PAINTING: 'bg-pink-100 text-pink-700',
  PACKAGING: 'bg-yellow-100 text-yellow-700', READY_FOR_SHIPMENT: 'bg-emerald-100 text-emerald-700',
  SHIPPED: 'bg-green-100 text-green-700', CANCELLED: 'bg-red-100 text-red-700',
};

/** Üretim aşamasındaki durumlar (listede "Üretimde" sekmesi) */
export const PRODUCTION_STATUSES = ['IN_PRODUCTION', 'MOLDING', 'PAINTING', 'PACKAGING'];

export type OrderStep = { key: string; label: string };

const PAIR_STEPS: OrderStep[] = [
  { key: 'ORDER_RECEIVED', label: 'Sipariş Alındı' },
  { key: 'IN_PRODUCTION', label: 'Üretime Girdi' },
  { key: 'MOLDING', label: 'Kalıplama' },
  { key: 'PAINTING', label: 'Boya / Apre' },
  { key: 'PACKAGING', label: 'Paketleme' },
  { key: 'READY_FOR_SHIPMENT', label: 'Sevkiyata Hazır' },
  { key: 'SHIPPED', label: 'Sevk Edildi' },
];

// Hammadde ve diğer birimli ürünlerde kalıplama/boya adımı yok
const GOODS_STEPS: OrderStep[] = [
  { key: 'ORDER_RECEIVED', label: 'Sipariş Alındı' },
  { key: 'IN_PRODUCTION', label: 'Hazırlanıyor' },
  { key: 'READY_FOR_SHIPMENT', label: 'Sevkiyata Hazır' },
  { key: 'SHIPPED', label: 'Sevk Edildi' },
];

// Ayakkabı üreticisi: aynı durum anahtarları, kendi aşama adlarıyla
const SHOE_LABELS: Record<string, string> = { MOLDING: 'Kesim / Saya', PAINTING: 'Montaj' };
const SHOE_STEPS = PAIR_STEPS.map(s => ({ ...s, label: SHOE_LABELS[s.key] ?? s.label }));

const GENERAL_STEPS = GOODS_STEPS.map(s => (s.key === 'IN_PRODUCTION' ? { ...s, label: 'Üretimde' } : s));

/** Satıcı firmanın tipine ve siparişin birimine göre durum adımları (tip yoksa birime göre: çift 7, diğerleri 4 adım) */
export function orderSteps(unit?: string | null, sellerType?: string | null): OrderStep[] {
  const { stages } = companyProfile(sellerType);
  if (stages === 'general') return GENERAL_STEPS;
  if (stages === 'goods' || !isPairUnit(unit)) return GOODS_STEPS;
  return stages === 'shoe' ? SHOE_STEPS : PAIR_STEPS;
}

/** Bu siparişte üretim yapılır mı ("Üretimde" / "Üretime al") yoksa yalnız hazırlanır mı ("Hazırlanıyor") */
export const isProduced = (unit?: string | null, sellerType?: string | null) => orderSteps(unit, sellerType) !== GOODS_STEPS;

/** Ara üretim aşaması (kalıplama, montaj gibi) var mı */
export const hasSubStages = (unit?: string | null, sellerType?: string | null) => orderSteps(unit, sellerType).some(s => s.key === 'MOLDING');

/** Adım çizgisindeki konum; ara üretim durumları kısa akışta "Hazırlanıyor"a denk gelir */
export function stepIndexOf(status: string, unit?: string | null, sellerType?: string | null) {
  const steps = orderSteps(unit, sellerType);
  const i = steps.findIndex(s => s.key === status);
  if (i >= 0) return i;
  return PRODUCTION_STATUSES.includes(status) ? steps.findIndex(s => s.key === 'IN_PRODUCTION') : -1;
}

/** Duruma göre okunur ad (birime göre: hammadde siparişinde IN_PRODUCTION = "Hazırlanıyor") */
export function statusLabel(status: string, unit?: string | null, sellerType?: string | null) {
  return orderSteps(unit, sellerType).find(s => s.key === status)?.label ?? ORDER_STATUS_LABEL[status] ?? status;
}

/** Sipariş satıcı tarafından onaylanmış mı (ilerlemiş siparişler onaylı sayılır) */
export function isConfirmed(o: { status: string; confirmedAt?: string | Date | null }) {
  return !!o.confirmedAt || (o.status !== 'ORDER_RECEIVED' && o.status !== 'CANCELLED');
}

/** "Alındı" adımında onay beklenip beklenmediğine göre okunur durum: "Onay bekliyor" / "Onaylandı" */
export function stageLabel(o: { status: string; unit?: string | null; confirmedAt?: string | Date | null; sellerType?: string | null }) {
  if (o.status === 'ORDER_RECEIVED') return o.confirmedAt ? 'Onaylandı' : 'Onay bekliyor';
  return statusLabel(o.status, o.unit, o.sellerType);
}

/** Listelerdeki kısa rozet: taban ve hammaddecide sabit adlar, diğer tiplerde satıcının aşama adı */
export function badgeLabel(o: { status: string; unit?: string | null; confirmedAt?: string | Date | null; sellerType?: string | null }) {
  if (o.status === 'ORDER_RECEIVED' || companyProfile(o.sellerType).stages !== 'byUnit') return stageLabel(o);
  return ORDER_STATUS_LABEL[o.status] ?? o.status;
}

/**
 * Firma tarafında durum değişikliği kuralı (null = geçerli):
 * - ileri adımlar serbest; geri yalnızca bir önceki adıma (düzeltme);
 * - sevk edilen sipariş son adımdır; iptal edilen yalnızca "Sipariş Alındı"ya geri alınır.
 */
export function statusTransitionError(from: string, to: string, unit?: string | null, sellerType?: string | null): string | null {
  if (to === from) return null;
  if (!ORDER_STATUS_LABEL[to]) return 'Geçersiz durum';
  if (from === 'SHIPPED') return 'Sevk edilmiş siparişin durumu değiştirilemez';
  if (from === 'CANCELLED') return to === 'ORDER_RECEIVED' ? null : 'İptal edilen sipariş önce geri alınmalı';
  if (to === 'CANCELLED') return null;
  const a = stepIndexOf(from, unit, sellerType), b = stepIndexOf(to, unit, sellerType);
  if (a < 0 || b < 0) return 'Geçersiz durum';
  if (b < a - 1) return 'Sipariş yalnızca bir önceki adıma geri alınabilir';
  return null;
}

/** Durum değişikliği müşteriye bildirilsin mi (ileri adım, iptal ya da iptalin geri alınması) */
export function isForwardStatus(from: string, to: string, unit?: string | null, sellerType?: string | null) {
  if (to === from) return false;
  if (to === 'CANCELLED' || from === 'CANCELLED') return true;
  return stepIndexOf(to, unit, sellerType) > stepIndexOf(from, unit, sellerType);
}

/** Durum listesinde gösterilecek geçerli adımlar (mevcut dahil, iptal hariç) */
export function nextStatuses(from: string, unit?: string | null, sellerType?: string | null): OrderStep[] {
  return orderSteps(unit, sellerType).filter(s => s.key === from || statusTransitionError(from, s.key, unit, sellerType) === null);
}
