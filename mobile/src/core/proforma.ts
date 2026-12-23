import { proformaLang, type ProformaItem, type ProformaLang } from '@shared/proforma';
import { amountToInput } from './amount';
import { invoiceBody, lineKey, type FormLine } from './documents';

// Proforma: satış formuyla aynı kalemler; kaydı /api/proformas'a gider, bakiyeye ve stoğa yansımaz.

export type ProformaDetail = {
  id: string; no: string; customerId: string; date: string; validUntil: string | null; currency: string; items: ProformaItem[];
  subtotal: number; vatRate: number; vatAmount: number; total: number; language: string;
  paymentTerms: string | null; deliveryTerms: string | null; notes: string | null; invoiceId: string | null;
  customer: { id: string; name: string; email: string | null };
  invoice: { id: string; invoiceNo: string } | null;
};
export type ProformaTerms = { validUntil: string; paymentTerms: string; deliveryTerms: string; language: ProformaLang };

/** Kayıttaki günü İstanbul gününe çevirir (telefonun saat dilimi geçerlilik gününü kaydırmaz) */
const trDay = (v: string | null) => (v ? new Date(Date.parse(v) + 3 * 3_600_000).toISOString().slice(0, 10) : '');

export const proformaTerms = (p: ProformaDetail): ProformaTerms => ({
  validUntil: trDay(p.validUntil), paymentTerms: p.paymentTerms ?? '', deliveryTerms: p.deliveryTerms ?? '', language: proformaLang(p.language),
});

/** Kalemler satış formuna; numara dağılımı, bileşen ve kalem notu korunur */
export const proformaLines = (items: ProformaItem[]): FormLine[] => items.map(i => ({
  key: lineKey(), type: i.productId ? 'product' : 'free', productId: i.productId ?? undefined, code: i.code ?? undefined, description: i.description,
  quantity: amountToInput(i.quantity, 3), unitPrice: amountToInput(i.unitPrice, 4), discount: amountToInput(i.discount ?? 0),
  sizes: i.sizes ?? null, partVariantsData: i.partVariantsData, lineNotes: i.notes,
}));

export const proformaEdit = (p: ProformaDetail) => ({
  id: p.id, partyId: p.customerId, currency: p.currency, date: trDay(p.date), dueDate: '', vatRate: p.vatRate, notes: p.notes ?? '', lines: proformaLines(p.items),
});

export function proformaBody(p: { customerId: string; currency: string; date: string; vatRate: number; notes: string; lines: FormLine[]; terms: ProformaTerms }) {
  const { customerId, currency, date, vatRate, notes, items } = invoiceBody({ ...p, kind: 'sale', dueDate: '' });
  return {
    customerId, currency, date, vatRate, notes, items, validUntil: p.terms.validUntil || null,
    paymentTerms: p.terms.paymentTerms.trim(), deliveryTerms: p.terms.deliveryTerms.trim(), language: p.terms.language,
  };
}
