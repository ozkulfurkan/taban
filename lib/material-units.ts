// Hammadde birimleri: stok, alış miktarı ve fiyat bu birimde tutulur (eski kayıtlar kg).
// Veritabanı alan adları (pricePerKg, kgAmount) geçmişten kalır; anlamları "birim fiyatı" ve "miktar"dır.
export const MATERIAL_UNITS = ['kg', 'gr', 'ton', 'lt', 'metre', 'cm', 'm²', 'adet', 'paket'] as const;
export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

export function isMaterialUnit(u: unknown): u is MaterialUnit {
  return typeof u === 'string' && (MATERIAL_UNITS as readonly string[]).includes(u);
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
