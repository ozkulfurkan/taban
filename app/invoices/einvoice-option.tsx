'use client';

// Satış / iade formunda "e-belge olarak gönder" seçeneği. Entegratör bilgileri girilmemişse ya da kullanıcı
// gönderemiyorsa görünmez. İşaretliyse kayıttan sonra satış detayı açılır ve belge orada gönderilir.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { FileCheck } from '@/app/components/icons';

export type EInvoiceChoice = { send: boolean; refNo: string; refDate: string };

export function useEInvoiceChoice(isReturn: boolean) {
  const [available, setAvailable] = useState(false);
  const q = useSearchParams();
  const [choice, setChoice] = useState<EInvoiceChoice>(() => ({ send: false, refNo: q?.get('refNo') ?? '', refDate: q?.get('refDate') ?? '' }));
  useEffect(() => {
    fetch('/api/einvoice/status').then(r => (r.ok ? r.json() : null)).then(d => {
      if (!d?.configured || !d.canSend) return;
      setAvailable(true);
      setChoice(c => ({ ...c, send: !!d.autoSend || (isReturn && !!c.refNo) }));
    }).catch(() => {});
  }, [isReturn]);
  /** Kayıttan sonra gidilecek adres (işaretli değilse null) */
  const redirectFor = (invoiceId: string) => {
    if (!available || !choice.send) return null;
    const q = new URLSearchParams({ ebelge: '1' });
    if (isReturn && choice.refNo) { q.set('refNo', choice.refNo); q.set('refDate', choice.refDate); }
    return `/invoices/${invoiceId}?${q}`;
  };
  return { available, choice, setChoice, redirectFor };
}

export default function EInvoiceOption({ isReturn, choice, setChoice, children }: {
  isReturn: boolean; choice: EInvoiceChoice; setChoice: (f: (c: EInvoiceChoice) => EInvoiceChoice) => void;
  /** Fatura türü alanları (yalnız satışta) */
  children?: React.ReactNode;
}) {
  const input = 'mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm';
  return (
    <div className="rounded-lg border border-brand-200 bg-brand-50/60 p-3 space-y-2" data-testid="einvoice-option">
      <label className="flex items-center gap-2 text-sm font-medium text-ink-800 cursor-pointer">
        <input type="checkbox" checked={choice.send} onChange={e => setChoice(c => ({ ...c, send: e.target.checked }))} className="w-4 h-4 accent-brand-600" data-testid="einvoice-option-send" />
        <FileCheck className="w-4 h-4 text-brand-600" /> Kaydedince e-belge olarak gönder
      </label>
      <p className="text-xs text-ink-500">Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv gönderilir. Eksik bilgi varsa satış kaydedilir, eksikler satış detayında listelenir.</p>
      {isReturn && choice.send && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-500">İade edilen fatura no
            <input value={choice.refNo} maxLength={40} onChange={e => setChoice(c => ({ ...c, refNo: e.target.value.toUpperCase() }))} className={`${input} font-mono`} data-testid="einvoice-option-ref-no" />
          </label>
          <label className="text-xs text-ink-500">Tarihi
            <input type="date" value={choice.refDate} onChange={e => setChoice(c => ({ ...c, refDate: e.target.value }))} className={input} data-testid="einvoice-option-ref-date" />
          </label>
        </div>
      )}
      {children}
    </div>
  );
}
