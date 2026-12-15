// Müşteri/tedarikçi iletişim alanları (test raporu H-11): esnek ama anlamlı kurallar.
// Telefon: rakam, boşluk, + - ( ) ; VKN/TCKN: doluysa 10 (VKN) ya da 11 (TCKN) hane rakam.
// Yurt dışı müşteride (isForeign) vergi / şirket no serbest metindir (en fazla 40 karakter).
export function contactError(body: { phone?: unknown; taxId?: unknown; isForeign?: unknown } | null | undefined): string | null {
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  if (phone && !/^[0-9+\-() ]{3,25}$/.test(phone)) return 'Telefon yalnız rakam, boşluk ve + - ( ) karakterlerini içerebilir';
  if (body?.isForeign === true) {
    if (typeof body.taxId === 'string' && body.taxId.trim().length > 40) return 'Vergi / şirket no en fazla 40 karakter olabilir';
    return null;
  }
  const taxId = typeof body?.taxId === 'string' ? body.taxId.replace(/\s/g, '') : '';
  if (taxId && !/^\d{10,11}$/.test(taxId)) return 'Vergi Kimlik No 10, TC Kimlik No 11 haneli rakam olmalı';
  return null;
}
