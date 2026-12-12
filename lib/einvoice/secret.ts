// Entegratör bilgilerinin (kullanıcı adı, şifre, firma kodu) veritabanında şifreli saklanması: AES-256-GCM.
// Anahtar EINVOICE_SECRET_KEY'den, yoksa NEXTAUTH_SECRET'tan türetilir. Anahtar değişirse eski değerler
// çözülemez (null döner) ve kullanıcı bilgileri yeniden girer.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const PREFIX = 'v1';

function key(): Buffer {
  const raw = process.env.EINVOICE_SECRET_KEY || process.env.NEXTAUTH_SECRET;
  if (!raw) throw new Error('EINVOICE_SECRET_KEY tanımlı değil');
  return createHash('sha256').update(`einvoice:${raw}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [PREFIX, iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function decryptSecret(enc: string | null | undefined): string | null {
  if (!enc) return null;
  const [v, iv, tag, data] = enc.split('.');
  if (v !== PREFIX || !iv || !tag || data === undefined) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
