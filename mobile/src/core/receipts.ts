import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { receiptHtml, receiptTotals, toReceiptDoc, type ReceiptLine } from '@shared/receipt-doc';
import { api } from './api';
import { fmt } from './format';

export type ReceiptRow = {
  id: string; no: string; type: string; date: string; lines: ReceiptLine[];
  party?: { name?: string } | null; supplierId?: string | null; customerId?: string | null;
};
type FullReceipt = Parameters<typeof toReceiptDoc>[0] & { id: string };

export const receiptTotalText = (lines: ReceiptLine[]) =>
  receiptTotals(lines).map(t => `${fmt(t.amount)} ${t.currency}`).join(' + ');

/** Makbuzu (web ile aynı A4 çıktı, iki nüsha) PDF yapıp paylaşım menüsünü açar */
export async function shareReceiptPdf(id: string) {
  const r = await api<FullReceipt>(`/api/receipts/${id}`);
  const html = receiptHtml(toReceiptDoc(r));
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Makbuz ${r.no}` });
  api(`/api/receipts/${id}`, { method: 'POST', body: { action: 'printed' } }).catch(() => {});
}
