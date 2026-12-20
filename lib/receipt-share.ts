// Makbuz paylaşım linki: makbuz kimliği + HMAC imzası. Tablo tutulmaz; makbuz silinince (cancelledAt) link çalışmaz.
// İmza anahtarı NEXTAUTH_SECRET'tan türetilir, başka imzalarla karışmasın diye amaç etiketi eklenir.
import { createHmac, timingSafeEqual } from 'crypto';

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

function sign(id: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET tanımlı değil');
  return createHmac('sha256', `${secret}:receipt-share`).update(id).digest('base64url').slice(0, 32);
}

export function receiptShareToken(id: string) {
  return `${id}.${sign(id)}`;
}

/** Geçerli imzalı tokendan makbuz kimliği; değilse null */
export function verifyReceiptShareToken(token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 120) return null;
  const dot = token.lastIndexOf('.');
  if (dot < 0) return null;
  const id = token.slice(0, dot), sig = token.slice(dot + 1);
  if (!ID_RE.test(id) || !/^[A-Za-z0-9_-]{32}$/.test(sig)) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

export function receiptShareUrl(id: string) {
  const base = (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/makbuz/${receiptShareToken(id)}`;
}
