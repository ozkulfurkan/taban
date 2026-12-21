// Yeni destek talebi bildirimi: alıcılar admin panelinden (Destek Yönetimi) girilir.
// İlk adres Kime, diğerleri CC. Gönderim hatası talep oluşturmayı asla bozmaz.
import { prisma } from './prisma';
import { sendMail, type MailAttachment } from './mail';

export const SUPPORT_NOTIFY_KEY = 'support.notifyEmails';
export const SUPPORT_NOTIFY_MAX = 10;
/** Bu boyuttan büyük ekran görüntüsü e-postaya eklenmez (bağlantıdan açılır) */
const MAX_ATTACHMENT = 5 * 1024 * 1024;

const BORDO = '#6B1A2C';
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Virgül, noktalı virgül, boşluk ya da satır sonuyla ayrılmış adresler: kırpılır, küçültülür, tekrarlar atılır */
export function parseEmails(input: string | string[] | null | undefined): { emails: string[]; invalid: string[]; tooMany: boolean } {
  const parts = (Array.isArray(input) ? input.join('\n') : input ?? '').split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  const emails: string[] = [], invalid: string[] = [];
  for (const p of parts) {
    if (!EMAIL_RE.test(p)) { if (!invalid.includes(p)) invalid.push(p); continue; }
    if (!emails.includes(p)) emails.push(p);
  }
  return { emails, invalid, tooMany: emails.length > SUPPORT_NOTIFY_MAX };
}

export async function getSupportNotifySetting() {
  const row = await prisma.platformSetting.findUnique({ where: { key: SUPPORT_NOTIFY_KEY } });
  const emails = Array.isArray(row?.value) ? (row!.value as unknown[]).filter((v): v is string => typeof v === 'string') : [];
  return { emails, updatedAt: row?.updatedAt ?? null, updatedByName: row?.updatedByName ?? null };
}

export async function setSupportNotifyEmails(emails: string[], updatedByName: string | null) {
  return prisma.platformSetting.upsert({
    where: { key: SUPPORT_NOTIFY_KEY },
    create: { key: SUPPORT_NOTIFY_KEY, value: emails, updatedByName },
    update: { value: emails, updatedByName },
  });
}

export type TicketMailInput = {
  id: string; ticketNo: string; type: string; priority: string; title: string; description: string;
  module?: string | null; pageUrl?: string | null; browser?: string | null;
  companyName: string; userName?: string | null; userEmail?: string | null; hasScreenshot?: boolean;
};

const TYPE_LABEL: Record<string, string> = { BUG: 'Hata bildirimi', ONERI: 'Öneri' };
const PRIORITY_LABEL: Record<string, string> = { DUSUK: 'Düşük', ORTA: 'Orta', KRITIK: 'Kritik' };

const baseUrl = () => (process.env.NEXTAUTH_URL || 'https://www.solecost.com').replace(/\/+$/, '');
export const ticketUrl = (id: string) => `${baseUrl()}/destek-merkezi/talep/${id}`;

export function ticketMailSubject(t: Pick<TicketMailInput, 'ticketNo' | 'priority' | 'title'>) {
  return `[Destek] ${t.ticketNo} · ${PRIORITY_LABEL[t.priority] ?? t.priority} · ${t.title}`;
}

export function ticketMailHtml(t: TicketMailInput) {
  const critical = t.priority === 'KRITIK';
  const user = [t.userName, t.userEmail].filter(Boolean).join(' · ');
  const rows: Array<[string, string, string?]> = [
    ['Talep no', t.ticketNo],
    ['Tür', TYPE_LABEL[t.type] ?? t.type],
    ['Öncelik', PRIORITY_LABEL[t.priority] ?? t.priority, critical ? 'color:#B91C1C;font-weight:700' : undefined],
    ['Firma', t.companyName],
    ...(user ? [['Kullanıcı', user] as [string, string]] : []),
    ...(t.module ? [['Modül', t.module] as [string, string]] : []),
    ...(t.pageUrl ? [['Sayfa', t.pageUrl] as [string, string]] : []),
    ...(t.hasScreenshot ? [['Ekran görüntüsü', 'Ekte'] as [string, string]] : []),
  ];
  const table = rows.map(([k, v, style]) => `<tr>
        <td style="padding:8px 12px 8px 0;border-bottom:1px solid #F1E8EA;font-size:13px;color:#6B5B60;white-space:nowrap;vertical-align:top">${esc(k)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #F1E8EA;font-size:14px;color:#1F1418;word-break:break-word;${style ?? ''}">${esc(v)}</td>
      </tr>`).join('');
  const url = ticketUrl(t.id);

  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.ticketNo)}</title></head>
<body style="margin:0;padding:0;background:#F6F3F4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1F1418">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F3F4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td style="background:${critical ? '#991B1B' : BORDO};border-radius:16px 16px 0 0;padding:20px 24px;color:#ffffff">
    <div style="font-size:12px;letter-spacing:1.5px;font-weight:700;opacity:.85;text-transform:uppercase">Yeni destek talebi${critical ? ' · Kritik' : ''}</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px;line-height:1.3">${esc(t.title)}</div>
    <div style="font-size:14px;opacity:.85;margin-top:4px">${esc(t.companyName)} · ${esc(t.ticketNo)}</div>
  </td></tr>
  <tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:20px 24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${table}</table>
    <div style="margin-top:16px;font-size:12px;font-weight:700;letter-spacing:1px;color:#6B5B60;text-transform:uppercase">Açıklama</div>
    <div style="margin-top:6px;padding:12px 14px;background:#FAF6F7;border:1px solid #EFE3E6;border-radius:10px;font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word">${esc(t.description)}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr>
      <td style="background:${BORDO};border-radius:10px"><a href="${esc(url)}" style="display:inline-block;padding:12px 20px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none">Talebi aç →</a></td>
    </tr></table>
    <p style="margin:16px 0 0;font-size:12px;line-height:1.6;color:#8A7A80">Yanıtla dediğinizde e-posta talebi açan kullanıcıya gider. Talebe yanıtı SoleCost'taki talep sayfasından yazarsanız müşteri uygulamada görür.</p>
  </td></tr>
  <tr><td align="center" style="padding:14px 0 0;font-size:12px;color:#8A7A80">SoleCost · Destek Yönetimi'nden gönderildi · Alıcıları Destek Yönetimi sayfasından değiştirebilirsiniz.</td></tr>
</table></td></tr></table></body></html>`;
}

export function ticketMailText(t: TicketMailInput) {
  const head = [
    `Yeni destek talebi: ${t.title}`,
    `Talep no: ${t.ticketNo}`,
    `Tür: ${TYPE_LABEL[t.type] ?? t.type}`,
    `Öncelik: ${PRIORITY_LABEL[t.priority] ?? t.priority}`,
    `Firma: ${t.companyName}`,
    t.userName || t.userEmail ? `Kullanıcı: ${[t.userName, t.userEmail].filter(Boolean).join(' · ')}` : null,
    t.module ? `Modül: ${t.module}` : null,
    t.pageUrl ? `Sayfa: ${t.pageUrl}` : null,
  ].filter(Boolean);
  return [...head, '', t.description, '', `Talebi aç: ${ticketUrl(t.id)}`].join('\n');
}

/** Yeni talep geldiğinde kayıtlı adreslere gönderir; hata yakalanır (talep oluşturma etkilenmez) */
export async function notifyNewTicket(t: TicketMailInput, screenshot?: MailAttachment | null) {
  try {
    const { emails } = await getSupportNotifySetting();
    if (!emails.length) return { sent: false as const };
    const attach = screenshot && screenshot.content.length <= MAX_ATTACHMENT ? [screenshot] : undefined;
    const input = { ...t, hasScreenshot: !!attach };
    await sendMail({
      to: emails[0],
      cc: emails.length > 1 ? emails.slice(1) : undefined,
      replyTo: t.userEmail || null,
      subject: ticketMailSubject(t),
      html: ticketMailHtml(input),
      text: ticketMailText(input),
      attachments: attach,
    });
    return { sent: true as const, to: emails[0], cc: emails.slice(1) };
  } catch (error) {
    console.error('Destek bildirimi gönderilemedi:', error);
    return { sent: false as const };
  }
}
