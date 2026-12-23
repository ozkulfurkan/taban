// Hammadde birimleri: stok, alış miktarı ve fiyat bu birimde tutulur (eski kayıtlar kg).
// Veritabanı alan adları (pricePerKg, kgAmount) geçmişten kalır; anlamları "birim fiyatı" ve "miktar"dır.
// Hizmet süresi (saat, gün, ay) dışındaki bütün birimler (lib/units.ts); sık kullanılanlar başta.
import { UNITS } from './units';

const COMMON = ['kg', 'gr', 'ton', 'lt', 'metre', 'cm', 'm²', 'adet', 'paket'];
export const MATERIAL_UNITS: readonly string[] = [...COMMON, ...UNITS.filter(u => u.group !== 'time' && !COMMON.includes(u.key)).map(u => u.key)];

export function isMaterialUnit(u: unknown): u is string {
  return typeof u === 'string' && MATERIAL_UNITS.includes(u);
}

/** Hammaddenin birimi (alan yoksa kg) */
export function materialUnit(m: { unit?: string | null } | null | undefined): string {
  return m?.unit || 'kg';
}

/** Gram bazlı maliyet hesabına (taban parçası, gereken kg) girebilir mi */
export function isWeightMaterial(m: { unit?: string | null } | null | undefined): boolean {
  return materialUnit(m) === 'kg';
}

/** Alış kaleminin birimi: kaleme yazılan, yoksa hammadde/ürün kartındaki */
export function purchaseLineUnit(pm: { unit?: string | null; materialId?: string | null; material?: { unit?: string | null } | null; product?: { unit?: string | null } | null }): string {
  return pm.unit || pm.material?.unit || pm.product?.unit || (pm.materialId || pm.material ? 'kg' : '');
}
