'use client';

import { useState } from 'react';
import { Info } from '@/app/components/icons';
import { defaultProformaLang, defaultValidUntil, type ProformaLang } from '@/lib/proforma';
import { toDateInputValue } from '@/lib/time';

// Proformanın satışta olmayan alanları (geçerlilik, ödeme, teslim, belge dili): yeni kayıt ve düzenleme ortak
export function useProformaForm(initial?: { validUntil?: string | null; paymentTerms?: string | null; deliveryTerms?: string | null; language?: string }) {
  // undefined: kullanıcı değiştirmedi, belge gününden hesaplanır
  const [validUntil, setValidUntil] = useState<string | undefined>(initial ? (initial.validUntil ? toDateInputValue(initial.validUntil) : '') : undefined);
  const [paymentTerms, setPaymentTerms] = useState(initial?.paymentTerms ?? '');
  const [deliveryTerms, setDeliveryTerms] = useState(initial?.deliveryTerms ?? '');
  const [picked, setPicked] = useState<ProformaLang | undefined>(initial ? (initial.language === 'en' ? 'en' : 'tr') : undefined);
  const [head, setHeadState] = useState<{ party: any; date: string }>({ party: null, date: toDateInputValue() });
  const setHead = (party: any, date: string) => setHeadState({ party, date });
  const language = picked ?? defaultProformaLang(head.party);
  const shownValid = validUntil ?? defaultValidUntil(head.date);
  return {
    shownValid, setValidUntil, paymentTerms, setPaymentTerms, deliveryTerms, setDeliveryTerms, language, setLanguage: setPicked, setHead,
    payload: () => ({ validUntil: shownValid || null, paymentTerms, deliveryTerms, language }),
  };
}

export function ProformaNote() {
  return <p className="flex items-center gap-1.5 text-sm text-ink-600" data-testid="proforma-note"><Info className="w-4 h-4 text-brand-700" /> Bakiyeye ve stoğa yansımaz. &quot;Satışa çevir&quot; deyince yansır.</p>;
}

export function ProformaFields({ form }: { form: ReturnType<typeof useProformaForm> }) {
  const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600';
  const label = 'block text-xs font-medium text-ink-500 mb-1';
  return (
    <div className="space-y-3 border-t border-ink-100 pt-3">
      <div>
        <label className={label} htmlFor="pf-valid">Geçerlilik tarihi</label>
        <input id="pf-valid" type="date" value={form.shownValid} onChange={e => form.setValidUntil(e.target.value)} className={input} />
      </div>
      <div>
        <label className={label} htmlFor="pf-pay">Ödeme şekli</label>
        <input id="pf-pay" value={form.paymentTerms} maxLength={200} onChange={e => form.setPaymentTerms(e.target.value)} placeholder="Örn. %50 peşin, kalanı 60 gün" className={input} />
      </div>
      <div>
        <label className={label} htmlFor="pf-del">Teslim şartı</label>
        <input id="pf-del" value={form.deliveryTerms} maxLength={200} onChange={e => form.setDeliveryTerms(e.target.value)} placeholder="Örn. Fabrika teslim, 15 iş günü" className={input} />
      </div>
      <div>
        <span className={label}>Belge dili</span>
        <div role="radiogroup" aria-label="Belge dili" className="grid grid-cols-2 gap-1 rounded-lg border border-ink-200 p-0.5">
          {([['tr', 'Türkçe'], ['en', 'İngilizce']] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={form.language === v} onClick={() => form.setLanguage(v)} data-testid={`pf-lang-${v}`}
              className={`py-1.5 rounded-md text-sm font-medium ${form.language === v ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
