'use client';
// Sevk fişini firmanın yazdırma ayarlarıyla (A4 / A5 / sürekli form / matbu) yazdırır.
import { dispatchPrintHtml, dispatchPrintInput, leftTexts, type PrintConfig } from '@/lib/dispatch-print-html';
import { printHtml } from '@/app/components/print-html';

export type LoadedDispatch = { input: ReturnType<typeof dispatchPrintInput>; cfg: Partial<PrintConfig>; no: string; hasLeft: boolean };

/** Fişi ve firmanın yazdırma ayarını getirir */
export async function loadDispatch(id: string): Promise<LoadedDispatch> {
  const r = await fetch(`/api/dispatches/${id}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error || 'Sevk fişi yüklenemedi');
  // Fiyat yetkisi olmayan kullanıcıda fiyatlar zaten gelmez; ayar açık olsa da basılmaz
  const cfg = { ...(d.printSettings ?? {}), showPrices: !!d.printSettings?.showPrices && !!d.canPrice, showLeft: !!d.printSettings?.showLeft };
  const input = dispatchPrintInput(d);
  return { input, cfg, no: d.no, hasLeft: leftTexts(input.left).length > 0 };
}

/** Yazdırılacak HTML (önizleme ve yazdırma aynı çıktıyı kullanır). showLeft verilirse ayarın yerine geçer. */
export const renderDispatch = (l: LoadedDispatch, showLeft?: boolean) =>
  dispatchPrintHtml(l.input, { ...l.cfg, ...(showLeft === undefined ? {} : { showLeft }) });

/** Yazdırıldı bilgisini kaydeder */
export const markPrinted = (id: string) => { fetch(`/api/dispatches/${id}`, { method: 'PATCH' }).catch(() => {}); };

export async function printDispatch(id: string) {
  await printHtml(renderDispatch(await loadDispatch(id)));
  markPrinted(id);
}
