import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { API_URL } from './config';
import { authHeadersAsync } from './api';

// Sunucudaki hazır PDF'i (e-belge, gelen e-fatura, proforma) oturum anahtarıyla indirip paylaşım penceresinde açar.
export async function shareRemotePdf(path: string, name: string, failed = 'PDF alınamadı. Entegratöre ulaşılamamış olabilir; biraz sonra yeniden deneyin.') {
  const dest = new File(Paths.cache, `${name.replace(/[^\w.-]+/g, '_') || 'belge'}.pdf`);
  if (dest.exists) dest.delete();
  let file: File;
  try {
    file = await File.downloadFileAsync(`${API_URL}${path}`, dest, { headers: await authHeadersAsync(), idempotent: true });
  } catch {
    throw new Error(failed);
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
}
