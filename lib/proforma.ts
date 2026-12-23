// Proforma fatura: ortak tipler, durum ve belge metinleri. Veritabanına erişmez; web, mobil (@shared/proforma) ve PDF kullanır.
// Proforma bakiyeye ve stoğa yansımaz; "Satışa çevir" ile açılan satış yansır.

export type ProformaItem = {
  productId: string | null; code: string | null; description: string;
  quantity: number; unit: string | null; unitPrice: number; discount: number; total: number;
  notes: string | null; gtip?: string | null;
  sizes?: Record<string, number> | null;
  partVariantsData?: unknown;
};
export type ProformaLang = 'tr' | 'en';
export type ProformaState = 'OPEN' | 'EXPIRED' | 'CONVERTED';

/** Yeni proformada geçerlilik süresi (gün) */
export const PROFORMA_VALID_DAYS = 15;
export const PROFORMA_STATE_LABEL: Record<ProformaState, string> = { OPEN: 'Açık', EXPIRED: 'Süresi doldu', CONVERTED: 'Satışa çevrildi' };

const DAY = 86_400_000;
/** İstanbul günü (YYYY-AA-GG); Intl kullanılmaz: telefonda da aynı sonuç */
const trDay = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Durum saklanmaz, kayıttan çıkar. Geçerlilik günü dahildir; süresi dolan da satışa çevrilebilir. */
export function proformaState(p: { invoiceId?: string | null; validUntil?: string | Date | null }, now = new Date()): ProformaState {
  if (p.invoiceId) return 'CONVERTED';
  return p.validUntil && trDay(new Date(p.validUntil)) < trDay(now) ? 'EXPIRED' : 'OPEN';
}

/** Belge gününden (YYYY-AA-GG) varsayılan geçerlilik günü */
export function defaultValidUntil(day: string): string {
  const t = Date.parse(`${day}T12:00:00Z`);
  return Number.isNaN(t) ? '' : new Date(t + PROFORMA_VALID_DAYS * DAY).toISOString().slice(0, 10);
}

export const proformaLang = (v: unknown): ProformaLang => (v === 'en' ? 'en' : 'tr');

export const PROFORMA_TEXT = {
  tr: {
    title: 'PROFORMA FATURA', no: 'Belge No', date: 'Tarih', validUntil: 'Geçerlilik', customer: 'SAYIN', taxId: 'Vergi No', taxOffice: 'Vergi Dairesi',
    terms: 'KOŞULLAR', payment: 'Ödeme', delivery: 'Teslim', currency: 'Para birimi', item: 'Ürün / Açıklama', qty: 'Miktar', price: 'Birim fiyat', disc: 'İsk.', amount: 'Tutar',
    sizes: 'Numara', gross: 'Brüt toplam', discount: 'İskonto', subtotal: 'Ara toplam', vat: 'KDV', total: 'GENEL TOPLAM', bank: 'BANKA BİLGİLERİ', account: 'Alıcı', notes: 'NOTLAR',
    sign: 'Kaşe / İmza', page: 'Sayfa', phone: 'Tel',
    legal: 'Bu belge proforma faturadır, mali değeri yoktur. Fatura yerine geçmez.', footer: 'Bu belge SoleCost ile hazırlandı · solecost.com',
  },
  en: {
    title: 'PROFORMA INVOICE', no: 'Document No', date: 'Date', validUntil: 'Valid until', customer: 'BILL TO', taxId: 'Tax ID', taxOffice: 'Tax office',
    terms: 'TERMS', payment: 'Payment', delivery: 'Delivery', currency: 'Currency', item: 'Item / Description', qty: 'Quantity', price: 'Unit price', disc: 'Disc.', amount: 'Amount',
    sizes: 'Sizes', gross: 'Gross total', discount: 'Discount', subtotal: 'Subtotal', vat: 'VAT', total: 'GRAND TOTAL', bank: 'BANK DETAILS', account: 'Beneficiary', notes: 'NOTES',
    sign: 'Stamp / Signature', page: 'Page', phone: 'Phone',
    legal: 'This is a proforma invoice and has no fiscal value. It does not replace a commercial invoice.', footer: 'Prepared with SoleCost · solecost.com',
  },
} as const;

const UNIT_EN: Record<string, string> = {
  'çift': 'pairs', adet: 'pcs', kg: 'kg', ton: 'tons', lt: 'L', litre: 'L', metre: 'm', paket: 'packs', koli: 'cartons', 'kutu': 'boxes', takım: 'sets', set: 'sets', rulo: 'rolls',
};
export function proformaUnit(unit: string | null | undefined, lang: ProformaLang) {
  const u = (unit ?? '').trim();
  return lang === 'en' ? UNIT_EN[u.toLocaleLowerCase('tr')] ?? u : u;
}

/** Numara dağılımı: "38: 2 · 39: 4" */
export function proformaSizes(sizes: Record<string, number> | null | undefined) {
  return Object.keys(sizes ?? {}).filter(k => sizes![k] > 0).sort((a, b) => a.localeCompare(b, 'tr', { numeric: true })).map(k => `${k}: ${sizes![k]}`).join(' · ');
}

/** Yurt dışı müşteride belge İngilizce, yurt içinde Türkçe başlar */
export const defaultProformaLang = (c: { isForeign?: boolean | null } | null | undefined): ProformaLang => (c?.isForeign ? 'en' : 'tr');
