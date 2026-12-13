import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { dispatchPrintHtml, dispatchPrintInput, type PrintConfig } from '@shared/dispatch-print-html';
import { api } from './api';

// Sevk fişi web ile aynı HTML'den (lib/dispatch-print-html): firmanın yazdırma ayarları (kâğıt, kopya, matbu form) geçerli.
// Paylaşılan PDF her zaman tam fiş biçimindedir (matbu form yalnız değerleri bastığı için PDF'te anlamsız).
type Fis = { id: string; no: string; printSettings?: Partial<PrintConfig> | null } & Record<string, unknown>;

/** Yazdırma penceresi (AirPrint / Android yazdırma); fiş "yazdırıldı" işaretlenir */
export async function printDispatch(d: Fis) {
  await Print.printAsync({ html: dispatchPrintHtml(dispatchPrintInput(d), d.printSettings) });
  await api(`/api/dispatches/${d.id}`, { method: 'PATCH' }).catch(() => {});
}

/** PDF paylaşımı (WhatsApp, e-posta, Dosyalar…) */
export async function shareDispatchPdf(d: Fis) {
  const html = dispatchPrintHtml(dispatchPrintInput(d), { ...(d.printSettings ?? {}), mode: 'full', copies: 1 });
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Sevk fişi ${d.no}` });
}
