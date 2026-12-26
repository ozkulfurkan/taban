import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { API_URL } from './config';
import { authHeadersAsync } from './api';

const FAILED = 'PDF alınamadı. Entegratöre ulaşılamamış olabilir; biraz sonra yeniden deneyin.';

async function download(path: string, name: string, failed: string) {
  const dest = new File(Paths.cache, `${name.replace(/[^\w.-]+/g, '_') || 'belge'}.pdf`);
  if (dest.exists) dest.delete();
  try {
    return await File.downloadFileAsync(`${API_URL}${path}`, dest, { headers: await authHeadersAsync(), idempotent: true });
  } catch {
    throw new Error(failed);
  }
}

// Sunucudaki hazır PDF'i (e-belge, gelen e-fatura, satış, proforma) oturum anahtarıyla indirip paylaşım penceresinde açar.
export async function shareRemotePdf(path: string, name: string, failed = FAILED) {
  const file = await download(path, name, failed);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
}

/** Sunucudaki PDF'i yazdırma penceresinde açar (AirPrint / Android yazdırma) */
export async function printRemotePdf(path: string, name: string, failed = FAILED) {
  const file = await download(path, name, failed);
  await Print.printAsync({ uri: file.uri });
}
