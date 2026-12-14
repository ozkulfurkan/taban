// G-37: e-belge gönderiminde eksik çıkan müşteri ve firma bilgileri, sayfa değiştirmeden gönderim ekranından kaydedilir.
// Yalnız dolu gelen alanlar yazılır; boş alan mevcut değeri silmez.
import { prisma } from '@/lib/prisma';
import { isPostalCode } from './postal';

export const CUSTOMER_FIELDS = ['taxId', 'taxOffice', 'address', 'city', 'district', 'postalCode'] as const;
export const COMPANY_FIELDS = CUSTOMER_FIELDS;
type Field = typeof CUSTOMER_FIELDS[number];

const MAX: Record<Field, number> = { taxId: 11, taxOffice: 100, address: 500, city: 60, district: 60, postalCode: 5 };
const LABEL: Record<Field, string> = { taxId: 'VKN / TCKN', taxOffice: 'Vergi dairesi', address: 'Adres', city: 'İl', district: 'İlçe', postalCode: 'Posta kodu' };

/** Gelen alanları temizler ve doğrular: { data } ya da { error } */
export function cleanFields(raw: unknown, who: 'Müşterinin' | 'Firmanızın' | 'Tedarikçinin'): { data: Partial<Record<Field, string>> } | { error: string } {
  const data: Partial<Record<Field, string>> = {};
  if (!raw || typeof raw !== 'object') return { data };
  for (const f of CUSTOMER_FIELDS) {
    const v = (raw as any)[f];
    if (v == null) continue;
    if (typeof v !== 'string') return { error: `${who} ${LABEL[f].toLocaleLowerCase('tr')} geçersiz` };
    const t = f === 'taxId' || f === 'postalCode' ? v.replace(/\s/g, '') : v.trim().replace(/\s+/g, ' ');
    if (!t) continue;
    if (f === 'taxId' && !/^\d{10,11}$/.test(t)) return { error: `${who} VKN (10 hane) ya da TCKN (11 hane) bilgisi geçersiz` };
    if (f === 'postalCode' && !isPostalCode(t)) return { error: `${who} posta kodu 5 haneli olmalı (ör. 34000)` };
    if (t.length > MAX[f]) return { error: `${who} ${LABEL[f].toLocaleLowerCase('tr')} en fazla ${MAX[f]} karakter olabilir` };
    data[f] = t;
  }
  return { data };
}

/**
 * Eksik bilgileri kaydeder. customer: müşteri alanları (customerId firmanın müşterisi olmalı), supplier: tedarikçi
 * alanları (tedarikçiye iade; supplierId firmanın tedarikçisi olmalı), company: firma alanları. Hata varsa hiçbiri yazılmaz.
 */
export async function saveMissingFields(companyId: string, customerId: string | null, body: { customer?: unknown; company?: unknown; supplier?: unknown }, supplierId: string | null = null): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const c = cleanFields(body.customer, 'Müşterinin');
  if ('error' in c) return { ok: false, status: 400, error: c.error };
  const s = cleanFields(body.supplier, 'Tedarikçinin');
  if ('error' in s) return { ok: false, status: 400, error: s.error };
  const co = cleanFields(body.company, 'Firmanızın');
  if ('error' in co) return { ok: false, status: 400, error: co.error };
  const hasCustomer = Object.keys(c.data).length > 0, hasSupplier = Object.keys(s.data).length > 0, hasCompany = Object.keys(co.data).length > 0;
  if (hasCustomer) {
    if (!customerId) return { ok: false, status: 400, error: 'Müşteri bulunamadı' };
    const own = await prisma.customer.count({ where: { id: customerId, companyId } });
    if (!own) return { ok: false, status: 404, error: 'Müşteri bulunamadı' };
  }
  if (hasSupplier) {
    if (!supplierId) return { ok: false, status: 400, error: 'Tedarikçi bulunamadı' };
    const own = await prisma.supplier.count({ where: { id: supplierId, companyId } });
    if (!own) return { ok: false, status: 404, error: 'Tedarikçi bulunamadı' };
  }
  const recheck = { einvoiceUser: null, einvoiceAlias: null, einvoiceCheckedAt: null };
  await prisma.$transaction(async tx => {
    // VKN/TCKN değişince e-Fatura mükellefiyeti yeniden sorgulanır
    if (hasCustomer) await tx.customer.update({ where: { id: customerId! }, data: { ...c.data, ...(c.data.taxId ? recheck : {}) } });
    if (hasSupplier) await tx.supplier.update({ where: { id: supplierId! }, data: { ...s.data, ...(s.data.taxId ? recheck : {}) } });
    if (hasCompany) await tx.company.update({ where: { id: companyId }, data: co.data });
  });
  return { ok: true };
}
