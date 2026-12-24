// Ürün kartındaki "Bedenli ürün" ve "Stok takibi" seçenekleri (Product.sized, Product.trackStock).
import { companyProfile, type CompanyProfile } from './company-profile';
import { isPairUnit } from './order-units';

/** Yalnız gönderilen ve firma tipinde sunulan seçenekler yazılır; eski istemcinin göndermediği alan değişmez */
export function productOptions(profile: CompanyProfile, body: any): { sized?: boolean | null; trackStock?: boolean } {
  if (!profile.productOptions) return {};
  return {
    ...(typeof body?.sized === 'boolean' || body?.sized === null ? { sized: body.sized } : {}),
    ...(typeof body?.trackStock === 'boolean' ? { trackStock: body.trackStock } : {}),
  };
}

/** Satışta "reçetesi yok" uyarısı: tabanda çift ürün; diğer üreticilerde stok takibi açık her ürün; al-sat firmasında yok */
export function needsRecipe(product: { unit?: string | null; trackStock?: boolean | null }, companyType?: string | null) {
  const p = companyProfile(companyType);
  return p.productOptions ? p.recipe && product.trackStock !== false : isPairUnit(product.unit);
}
