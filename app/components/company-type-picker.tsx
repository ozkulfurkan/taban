'use client';

// Firma tipi kartları: kayıt ekranı ve Ayarlar ortak kullanır (lib/company-profile.ts).
import { COMPANY_PROFILES, type CompanyTypeKey } from '@/lib/company-profile';

export default function CompanyTypePicker({ value, onChange, disabled, language = 'tr', labelledBy }: {
  value: string; onChange: (type: CompanyTypeKey) => void; disabled?: boolean; language?: string; labelledBy?: string;
}) {
  const lang = language === 'en' ? 'en' : 'tr';
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {COMPANY_PROFILES.map((p, i) => {
        const on = value === p.type;
        return (
          <button key={p.type} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(p.type)} data-testid={`company-type-${p.type}`}
            className={`px-4 py-3 rounded-xl border-2 text-left transition-colors disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${i === COMPANY_PROFILES.length - 1 && i % 2 === 0 ? 'sm:col-span-2 ' : ''}${on ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:border-ink-300'}`}>
            <span className="block font-medium text-sm text-ink-800">{p.label[lang]}</span>
            <span className="block text-xs text-ink-500 mt-0.5">{p.desc[lang]}</span>
          </button>
        );
      })}
    </div>
  );
}
