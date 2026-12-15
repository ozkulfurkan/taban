import { isPostalCode } from '@/lib/einvoice/postal';
import { isCurrency } from '@/lib/money';
import { isTurkey } from '@/lib/countries';

// Müşteri / tedarikçi kaydı için temel doğrulama.
export function partyInputError(body: any, opts: { requireName?: boolean } = { requireName: true }): string | null {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (opts.requireName !== false || body?.name !== undefined) {
    if (!name) return 'Ad / unvan boş olamaz';
    if (name.length > 200) return 'Ad / unvan en fazla 200 karakter olabilir';
  }
  if (body?.currency !== undefined && body.currency !== null && body.currency !== '' && !isCurrency(body.currency)) {
    return 'Para birimi TRY, USD veya EUR olmalı';
  }
  if (body?.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email).trim())) {
    return 'E-posta adresi geçersiz';
  }
  if (body?.isForeign !== undefined && typeof body.isForeign !== 'boolean') return 'Yurt dışı alanı geçersiz';
  const foreign = body?.isForeign === true;
  if (body?.country !== undefined && body.country !== null && (typeof body.country !== 'string' || body.country.trim().length > 60)) return 'Ülke en fazla 60 karakter olabilir';
  if (foreign) {
    if (typeof body.country !== 'string' || !body.country.trim()) return 'Yurt dışı müşteride ülke zorunlu';
    if (isTurkey(body.country)) return 'Yurt dışı müşteride ülke Türkiye olamaz';
  }
  if (typeof body?.postalCode === 'string' && body.postalCode.trim().length > 20) return 'Posta kodu en fazla 20 karakter olabilir';
  if (!foreign && typeof body?.postalCode === 'string' && body.postalCode.replace(/\s/g, '') && !isPostalCode(body.postalCode.replace(/\s/g, ''))) {
    return 'Posta kodu 5 haneli olmalı (ör. 34000)';
  }
  return null;
}
