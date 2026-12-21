import { api } from './api';
import { confirm, notify } from './dialog';

/**
 * Belgeyi carinin kayıtlı e-posta adresine PDF eki olarak gönderir (ekstre, fatura, e-İrsaliye).
 * Alıcı sunucuda veritabanından alınır; onaydan sonra sonuç bildirilir.
 */
export async function sendDocMail(opts: { path: string; body?: unknown; what: string; email?: string | null }): Promise<boolean> {
  const addr = opts.email?.split(/[;,]/)[0]?.trim();
  const ok = await confirm(
    'E-postayla gönder',
    addr
      ? `${opts.what} ${addr} adresine PDF eki olarak gönderilsin mi?`
      : `${opts.what} carinin kayıtlı e-posta adresine PDF eki olarak gönderilsin mi?`,
    'Gönder',
  );
  if (!ok) return false;
  try {
    const r = await api<{ ok: boolean; to: string }>(opts.path, { method: 'POST', body: opts.body ?? {} });
    notify('Gönderildi', `${r.to} adresine PDF olarak gönderildi.`);
    return true;
  } catch (e: any) {
    notify('Gönderilemedi', e?.message || 'E-posta gönderilemedi.');
    return false;
  }
}
