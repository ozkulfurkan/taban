// Belgeyi (ekstre, fatura, irsaliye) carinin kayıtlı e-posta adresine PDF ekiyle gönderir.
// Ortak kurallar: oturum ve firma gerekir, salt okuma ve portal kullanıcısı gönderemez; alıcı yalnız veritabanındaki
// cari e-postası; firma başına deneme sınırı (SMTP kötüye kullanılmasın); her gönderim işlem kaydına yazılır.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { sendMail } from '@/lib/mail';
import { isLimited, recordAttempt } from '@/lib/login-throttle';
import { logAction } from '@/lib/audit-logger';
import { docEmailHtml, docEmailSubject, docEmailText, type DocEmailInput } from '@/lib/doc-email';

/** 15 dakikada firma başına en çok gönderim */
export const DOC_MAIL_LIMIT = 20;

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export type DocMailUser = { id: string; name?: string | null; email?: string | null; companyId: string; role?: string; type?: string };

/** Oturum ve yetki: gönderebilecek kullanıcı ya da hata yanıtı */
export async function docMailUser(): Promise<DocMailUser | NextResponse> {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!user.companyId || user.type === 'portal') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });
  if (user.role === 'VIEWER') return NextResponse.json({ error: 'Salt okuma yetkisiyle e-posta gönderilemez' }, { status: 403 });
  return user as DocMailUser;
}

/** Carinin kayıtlı adresi (birden fazlaysa ilki) ya da hata yanıtı */
export function partyEmail(email: string | null | undefined): string | NextResponse {
  const first = (email || '').split(/[;,]/).map(s => s.trim()).find(Boolean) || '';
  if (!first) return NextResponse.json({ error: 'Carinin e-posta adresi kayıtlı değil. Cari kartından ekleyin.' }, { status: 400 });
  if (!EMAIL_RE.test(first)) return NextResponse.json({ error: `Carinin e-posta adresi geçersiz: ${first}` }, { status: 400 });
  return first;
}

export async function companyContact(companyId: string, user: DocMailUser) {
  const c = await prisma.company.findUnique({ where: { id: companyId }, select: { name: true, phone: true, address: true } });
  return { name: c?.name || 'Firma', phone: c?.phone ?? null, address: c?.address ?? null, email: user.email ?? null };
}

export async function sendDocMail(p: {
  req: Request; user: DocMailUser; to: string; mail: Omit<DocEmailInput, 'filename'>; pdf: Buffer; filename: string;
  entity: string; entityId: string;
}) {
  const key = `docmail:${p.user.companyId}`;
  if (await isLimited(key, DOC_MAIL_LIMIT)) {
    return NextResponse.json({ error: 'Kısa sürede çok fazla e-posta gönderildi. Lütfen biraz sonra tekrar deneyin.' }, { status: 429 });
  }
  await recordAttempt(key);
  const input: DocEmailInput = { ...p.mail, filename: p.filename };
  const subject = docEmailSubject(input);
  try {
    await sendMail({
      to: p.to, subject, html: docEmailHtml(input), text: docEmailText(input),
      replyTo: p.user.email || null,
      attachments: [{ filename: p.filename, content: p.pdf, contentType: 'application/pdf' }],
    });
  } catch (e) {
    console.error('doc mail', e);
    return NextResponse.json({ error: 'E-posta gönderilemedi. Lütfen daha sonra tekrar deneyin.' }, { status: 502 });
  }
  await logAction({
    companyId: p.user.companyId, userId: p.user.id, userName: p.user.name ?? undefined, action: 'UPDATE',
    entity: p.entity, entityId: p.entityId, detail: `${subject} → ${p.to} adresine e-postayla gönderildi`,
    ip: p.req.headers.get('x-forwarded-for')?.split(',')[0] ?? undefined,
  });
  return NextResponse.json({ ok: true, to: p.to });
}

/** Dosya adında Türkçe karakter ve boşluk sorun çıkarmasın */
export function safeFilename(s: string) {
  const tr: Record<string, string> = { ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ş: 's', Ş: 'S', ı: 'i', İ: 'I', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C' };
  return s.replace(/[ğĞüÜşŞıİöÖçÇ]/g, c => tr[c]).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'belge';
}
