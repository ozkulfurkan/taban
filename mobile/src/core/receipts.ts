import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { receiptHtml, receiptTotals, toReceiptDoc, type ReceiptLine } from '@shared/receipt-doc';
import { api } from './api';
import { fmt } from './format';
import { shareMessage } from './receipt-rows';

export type ReceiptRow = {
  id: string; no: string; type: string; date: string; lines: ReceiptLine[];
  party?: { name?: string } | null; supplierId?: string | null; customerId?: string | null;
};
type FullReceipt = Parameters<typeof toReceiptDoc>[0] & { id: string; shareUrl?: string | null };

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

/** Makbuz linkini (giriş gerektirmez) cihazın paylaş menüsüyle gönderir */
export async function shareReceiptLink(id: string, partyName?: string) {
  const r = await api<FullReceipt & { lines: ReceiptLine[] }>(`/api/receipts/${id}`);
  if (!r.shareUrl) throw new Error('Bu makbuz paylaşılamaz');
  const name = partyName || (r.party as { name?: string } | null)?.name || '';
  await Share.share({ message: shareMessage(r, name, receiptTotalText(r.lines), r.shareUrl) });
}
