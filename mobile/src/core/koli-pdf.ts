import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { koliLabelHtml, type KoliLabel } from '@shared/koli';
import { code128Svg } from './code128';

// Koli etiketleri web ile aynı HTML'den üretilir. Sayfa boyutu etiket boyutudur: iOS sayfayı CSS pikseline (96/inç),
// Android baskı noktasına (72/inç) göre ölçer; ikisinde de milimetre cinsinden yerleşim sayfaya tam oturur.
type Opts = { companyName: string; logoUrl?: string | null; width: number; height: number };
const PER_INCH = Platform.OS === 'ios' ? 96 : 72;
const px = (mm: number) => Math.ceil((mm / 25.4) * PER_INCH);

const html = (labels: KoliLabel[], o: Opts) => koliLabelHtml(labels, {
  ...o, date: new Date().toLocaleDateString('tr-TR'), barcodeSvg: Object.fromEntries(labels.map(l => [l.barcode, code128Svg(l.barcode)])),
});
const file = (labels: KoliLabel[], o: Opts) => Print.printToFileAsync({
  html: html(labels, o), width: px(o.width), height: px(o.height), margins: { top: 0, right: 0, bottom: 0, left: 0 },
});

/** Yazdırma penceresi (AirPrint / Android): hazır PDF basılır, etiket boyutu korunur */
export async function printKoliLabels(labels: KoliLabel[], o: Opts) {
  if (Platform.OS === 'web') { await Print.printAsync({ html: html(labels, o) }); return; }
  await Print.printAsync({ uri: (await file(labels, o)).uri });
}

export async function shareKoliLabels(labels: KoliLabel[], o: Opts) {
  if (Platform.OS === 'web') { await Print.printAsync({ html: html(labels, o) }); return; }
  await Sharing.shareAsync((await file(labels, o)).uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Koli etiketi' });
}
