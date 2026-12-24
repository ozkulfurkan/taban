import { API_URL } from './config';
import { authHeadersAsync } from './api';

// Web: PDF'i oturum anahtarıyla alıp yeni sekmede açar.
export async function shareRemotePdf(path: string, _name: string) {
  const res = await fetch(`${API_URL}${path}`, { headers: await authHeadersAsync(), credentials: 'omit' });
  if (!res.ok) throw new Error('PDF alınamadı. Entegratöre ulaşılamamış olabilir; biraz sonra yeniden deneyin.');
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank');
}

/** Web önizlemesi: PDF yeni sekmede açılır, oradan yazdırılır */
export const printRemotePdf = (path: string, name: string) => shareRemotePdf(path, name);
