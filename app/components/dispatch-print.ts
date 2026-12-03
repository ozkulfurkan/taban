'use client';
// Sevk fişini firmanın yazdırma ayarlarıyla (A4 / A5 / sürekli form / matbu) yazdırır.
import { dispatchPrintHtml, dispatchPrintInput } from '@/lib/dispatch-print-html';
import { printHtml } from '@/app/components/print-html';

/** Fişin yazdırılacak HTML'i (önizleme ve yazdırma aynı çıktıyı kullanır) */
export async function dispatchHtml(id: string): Promise<{ html: string; no: string }> {
  const r = await fetch(`/api/dispatches/${id}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error || 'Sevk fişi yüklenemedi');
  // Fiyat yetkisi olmayan kullanıcıda fiyatlar zaten gelmez; ayar açık olsa da basılmaz
  const cfg = { ...(d.printSettings ?? {}), showPrices: !!d.printSettings?.showPrices && !!d.canPrice };
  return { html: dispatchPrintHtml(dispatchPrintInput(d), cfg), no: d.no };
}

/** Yazdırıldı bilgisini kaydeder */
export const markPrinted = (id: string) => { fetch(`/api/dispatches/${id}`, { method: 'PATCH' }).catch(() => {}); };

export async function printDispatch(id: string) {
  const { html } = await dispatchHtml(id);
  await printHtml(html);
  markPrinted(id);
}
