import nodemailer from 'nodemailer';
import { writeOutbox } from '@/lib/outbox';

export type MailAttachment = { filename: string; content: Buffer; contentType?: string };

interface SendMailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  cc?: string | string[];
  /** Yanıtlar bu adrese gider (ör. belgeyi gönderen kullanıcı) */
  replyTo?: string | null;
  attachments?: MailAttachment[];
}

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendMail({ to, subject, html, text, cc, replyTo, attachments }: SendMailOptions) {
  const files = attachments?.map(a => ({ filename: a.filename, size: a.content.length, contentType: a.contentType ?? null, head: a.content.subarray(0, 5).toString('latin1') }));
  if (writeOutbox({ kind: 'mail', to, cc: cc ?? null, subject, html, replyTo: replyTo ?? null, ...(files ? { attachments: files } : {}) })) return { info: null, previewUrl: null };
  const from = process.env.SMTP_FROM ?? `SoleCost <${process.env.SMTP_USER}>`;

  const info = await transporter.sendMail({
    from,
    to,
    ...(cc ? { cc } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(attachments?.length ? { attachments: attachments.map(a => ({ filename: a.filename, content: a.content, contentType: a.contentType })) } : {}),
    subject,
    text: text ?? html.replace(/<[^>]+>/g, '').slice(0, 1000),
    html,
  });

  console.log('✅ Mail gönderildi:', info.messageId);
  return { info, previewUrl: null };
}

/**
 * Gönderimi bekler ama işlemi asla bozmaz: hata loglanır, sonuç true/false döner.
 * Sunucusuz ortamda (Vercel) yanıt dönünce iş kesilebildiği için e-postalar her zaman beklenmeli.
 */
export async function sendMailSafe(opts: SendMailOptions): Promise<boolean> {
  try {
    await sendMail(opts);
    return true;
  } catch (e) {
    console.error('sendMail failed:', (e as Error)?.message ?? e, '| konu:', opts.subject);
    return false;
  }
}
