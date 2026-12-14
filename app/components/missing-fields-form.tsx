'use client';

// G-37: e-belge gönderiminde eksik çıkan müşteri ve firma bilgileri, gönderim ekranından ayrılmadan girilir.
// Müşteri / firma alanı olmayan eksikler (fatura türü, kalemler vb.) ilgili sayfaya bağlantı olarak kalır.
import { useEffect } from 'react';
import Link from 'next/link';
import { suggestPostalCode } from '@/lib/einvoice/postal';
import { AlertTriangle } from '@/app/components/icons';

export type Missing = { key: string; label: string; href: string; suggest?: string };
export type MissingValues = Record<string, string>;

/** Ekranda girilebilen eksikler */
export const INLINE_KEYS = [
  'customer.taxId', 'customer.taxOffice', 'customer.address', 'customer.city', 'customer.district', 'customer.postalCode',
  'supplier.taxId', 'supplier.taxOffice', 'supplier.address', 'supplier.city', 'supplier.district', 'supplier.postalCode',
  'company.taxId', 'company.taxOffice', 'company.address', 'company.city', 'company.district', 'company.postalCode',
];
const PLACEHOLDER: Record<string, string> = {
  taxId: '10 ya da 11 hane', taxOffice: 'ör. Güngören', address: 'Cadde, sokak, no', city: 'ör. İstanbul', district: 'ör. Güngören', postalCode: 'ör. 34000',
};
const DIGITS: Record<string, number> = { taxId: 11, postalCode: 5 };

export const isInline = (m: Missing) => INLINE_KEYS.includes(m.key);

/** Doldurulan alanlar → istek gövdesi ({ customer, company, supplier? }) */
export function missingBody(values: MissingValues) {
  const out: { customer: Record<string, string>; company: Record<string, string>; supplier?: Record<string, string> } = { customer: {}, company: {} };
  for (const [k, v] of Object.entries(values)) {
    const [who, f] = k.split('.');
    if (!f || !v.trim()) continue;
    if (who === 'customer' || who === 'company') out[who][f] = v.trim();
    else if (who === 'supplier') (out.supplier ??= {})[f] = v.trim();
  }
  return out;
}

/** Ekranda girilebilen eksiklerin hepsi doldurulmuş mu */
export function inlineComplete(missing: Missing[], values: MissingValues) {
  return missing.filter(isInline).every(m => (values[m.key] ?? '').trim());
}

export default function MissingFieldsForm({ missing, values, onChange, linkFor, testId = 'missing' }: {
  missing: Missing[];
  values: MissingValues;
  onChange: (v: MissingValues) => void;
  /** Ekranda girilemeyen eksiğin bağlantısı (varsayılan: m.href) */
  linkFor?: (m: Missing) => string;
  testId?: string;
}) {
  // Posta kodu boşsa ile göre önerilir (formda yazılan il ya da kayıtlı il); kullanıcı değiştirebilir
  const cityTyped = values['customer.city'] ?? '';
  const supplierCityTyped = values['supplier.city'] ?? '';
  const companyCityTyped = values['company.city'] ?? '';
  useEffect(() => {
    const next = { ...values };
    let changed = false;
    for (const m of missing) {
      const [who, f] = m.key.split('.');
      if (f !== 'postalCode' || (values[m.key] ?? '').trim()) continue;
      const s = suggestPostalCode(who === 'customer' ? cityTyped : who === 'supplier' ? supplierCityTyped : companyCityTyped) || m.suggest || '';
      if (s) { next[m.key] = s; changed = true; }
    }
    if (changed) onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, cityTyped, supplierCityTyped, companyCityTyped]);

  if (!missing.length) return null;
  const inline = missing.filter(isInline);
  const other = missing.filter(m => !isInline(m));
  const groups = [
    { who: 'customer', title: 'Müşteri bilgileri', items: inline.filter(m => m.key.startsWith('customer.')) },
    { who: 'supplier', title: 'Tedarikçi bilgileri', items: inline.filter(m => m.key.startsWith('supplier.')) },
    { who: 'company', title: 'Firmanızın bilgileri', items: inline.filter(m => m.key.startsWith('company.')) },
  ].filter(g => g.items.length);
  const input = 'mt-1 w-full px-3 py-2 border border-amber-300 rounded-lg text-sm bg-white';
  return (
    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm space-y-3" data-testid={testId}>
      <p className="font-medium text-amber-900 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Göndermeden önce şu bilgileri tamamlayın:</p>
      {groups.map(g => (
        <div key={g.who}>
          <p className="text-xs font-semibold text-amber-900 mb-1">{g.title}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {g.items.map(m => {
              const f = m.key.split('.')[1];
              const wide = f === 'address';
              return (
                <label key={m.key} className={`text-xs text-amber-900 ${wide ? 'sm:col-span-2' : ''}`}>{m.label}
                  <input value={values[m.key] ?? ''} placeholder={PLACEHOLDER[f] ?? ''}
                    inputMode={DIGITS[f] ? 'numeric' : undefined} maxLength={DIGITS[f] ?? (f === 'address' ? 500 : 100)}
                    onChange={e => onChange({ ...values, [m.key]: DIGITS[f] ? e.target.value.replace(/\D/g, '') : e.target.value })}
                    className={input} data-testid={`${testId}-${m.key}`} />
                  {f === 'postalCode' && <span className="block mt-0.5 text-[11px] text-amber-800/80">İle göre önerildi; adresin posta kodunu kontrol edin.</span>}
                </label>
              );
            })}
          </div>
        </div>
      ))}
      {other.length > 0 && (
        <ul className="space-y-0.5 list-disc pl-6 text-amber-900">
          {other.map(m => <li key={m.key}><Link href={linkFor ? linkFor(m) : m.href} className="hover:underline">{m.label}</Link></li>)}
        </ul>
      )}
    </div>
  );
}
