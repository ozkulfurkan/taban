import { companyProfile } from './company-profile';
import { orderUnit } from './order-units';

/** Fason siparişin birimi: ürünün birimi; ürün seçilmemişse firmanın varsayılanı. Taban üreticisi ve hammaddecide çift. */
export function fasonUnit(product: { unit?: string | null } | null | undefined, companyType?: string | null) {
  const p = companyProfile(companyType);
  if (!p.productOptions) return 'çift';
  return product ? orderUnit(product.unit) : p.defaultUnit;
}
