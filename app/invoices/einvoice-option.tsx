'use client';

// Satış / iade kaydedildikten sonra e-Fatura penceresi açılsın mı: Ayarlar → E-Fatura Ayarları → "Satış kaydedilince
// e-Fatura penceresi açılsın" (autoSend) açıksa satış detayına ?ebelge=1 ile gidilir. Tür, tip ve senaryo pencerede seçilir.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

export function useEInvoiceChoice(isReturn: boolean) {
  const [open, setOpen] = useState(false);
  const q = useSearchParams();
  const refNo = q?.get('refNo') ?? '';
  const refDate = q?.get('refDate') ?? '';
  useEffect(() => {
    fetch('/api/einvoice/status').then(r => (r.ok ? r.json() : null)).then(d => {
      if (d?.configured && d.canSend && (d.autoSend || (isReturn && refNo))) setOpen(true);
    }).catch(() => {});
  }, [isReturn, refNo]);
  /** Kayıttan sonra gidilecek adres: belgenin kendi detayı (?yeni=1 → "kaydedildi" kutusu) */
  const redirectFor = (invoiceId: string) => {
    if (!open) return `/invoices/${invoiceId}?yeni=1`;
    const p = new URLSearchParams({ yeni: '1', ebelge: '1' });
    if (isReturn && refNo) { p.set('refNo', refNo); p.set('refDate', refDate); }
    return `/invoices/${invoiceId}?${p}`;
  };
  return { redirectFor };
}
