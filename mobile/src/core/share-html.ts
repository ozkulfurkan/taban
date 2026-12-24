import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/** HTML çıktıyı PDF olarak paylaşır (WhatsApp, e-posta, Dosyalar…); web önizlemesinde yazdırma penceresi açılır */
export async function shareHtmlPdf(html: string, title: string, size?: { width: number; height: number }) {
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html, ...size });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}
