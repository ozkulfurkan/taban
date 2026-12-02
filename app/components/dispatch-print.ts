'use client';
// Sevk fişini firmanın yazdırma ayarlarıyla (A4 / A5 / sürekli form / matbu) yazdırır.
import { dispatchPrintHtml, dispatchPrintInput } from '@/lib/dispatch-print-html';
import { printHtml } from '@/app/components/print-html';

export async function printDispatch(id: string) {
  const r = await fetch(`/api/dispatches/${id}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error || 'Sevk fişi yüklenemedi');
  const input = dispatchPrintInput(d);
  // Fiyat yetkisi olmayan kullanıcıda fiyatlar zaten gelmez; ayar açık olsa da basılmaz
  const cfg = { ...(d.printSettings ?? {}), showPrices: !!d.printSettings?.showPrices && !!d.canPrice };
  await printHtml(dispatchPrintHtml(input, cfg));
  fetch(`/api/dispatches/${id}`, { method: 'PATCH' }).catch(() => {});
}
