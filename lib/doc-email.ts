// Belge e-postası (ekstre, fatura, irsaliye): firmanın carisine PDF ekiyle giden e-postanın gövdesi.
// Saf fonksiyonlar: test edilebilir, tüm metinler kaçışlı. E-posta istemcileri için tablo tabanlı, satır içi CSS.

const BORDO = '#6B1A2C';
const SITE = 'https://www.solecost.com';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export type DocEmailInput = {
  company: { name: string; phone?: string | null; email?: string | null; address?: string | null };
  partyName: string;
  /** Belge başlığı: "Hesap Ekstresi", "Fatura", "e-İrsaliye" */
  title: string;
  /** Belge numarası ya da dönem: "SLS2026000012", "01.11.2026 – 21.12.2026" */
  subtitle?: string | null;
  /** Özet satırları: [etiket, değer, vurgulu?] */
  summary: Array<[string, string, boolean?]>;
  /** E-postanın dili (yurt dışı müşteriye giden belgeler); varsayılan Türkçe */
  lang?: 'tr' | 'en';
  /** Ek dosyanın adı */
  filename: string;
};

export function docEmailSubject(i: Pick<DocEmailInput, 'company' | 'title' | 'subtitle'>) {
  return `${i.company.name} — ${i.title}${i.subtitle ? ` ${i.subtitle}` : ''}`;
}

const TEXT = {
  tr: {
    phone: 'Tel', dear: 'Sayın', intro: (t: string) => `${t} bilgileri aşağıdadır. Belgenin tamamı bu e-postanın ekinde PDF olarak yer almaktadır.`, attach: 'Ek', reply: 'Sorularınız için bu e-postayı yanıtlayabilirsiniz.',
    made: 'Bu belge SoleCost ile hazırlandı.', ad: 'Ayakkabı ve taban üreticileri için cari hesap, çek portföyü, sipariş, sevkiyat, maliyet ve e-Fatura tek yerde.\n          Web ve mobilden, her yerden.', cta: "SoleCost'u ücretsiz deneyin →",
    sent: (n: string) => `Bu e-posta ${n} tarafından SoleCost üzerinden gönderilmiştir`,
    full: (f: string) => `Belgenin tamamı ekte PDF olarak yer almaktadır (${f}).`, tail: 'Bu belge SoleCost ile hazırlandı. Ayakkabı ve taban üreticileri için cari, çek, sipariş, sevkiyat ve e-Fatura tek yerde',
  },
  en: {
    phone: 'Phone', dear: 'Dear', intro: (t: string) => `Please find the ${t.toLowerCase()} details below. The full document is attached to this e-mail as a PDF.`, attach: 'Attachment', reply: 'If you have any questions, simply reply to this e-mail.',
    made: 'This document was prepared with SoleCost.', ad: 'Accounts, orders, shipping, costing and e-invoicing in one place for footwear and sole manufacturers. On web and mobile.', cta: 'Discover SoleCost →',
    sent: (n: string) => `This e-mail was sent by ${n} via SoleCost`,
    full: (f: string) => `The full document is attached as a PDF (${f}).`, tail: 'This document was prepared with SoleCost, for footwear and sole manufacturers',
  },
};

export function docEmailHtml(i: DocEmailInput) {
  const c = i.company;
  const t = TEXT[i.lang ?? 'tr'];
  const contact = [c.phone && `${t.phone}: ${esc(c.phone)}`, c.email && `<a href="mailto:${esc(c.email)}" style="color:${BORDO}">${esc(c.email)}</a>`]
    .filter(Boolean).join(' · ');
  const rows = i.summary.map(([k, v, strong]) => `<tr>
        <td style="padding:9px 0;border-bottom:1px solid #F1E8EA;font-size:14px;color:#6B5B60">${esc(k)}</td>
        <td style="padding:9px 0;border-bottom:1px solid #F1E8EA;font-size:${strong ? 16 : 14}px;text-align:right;white-space:nowrap;${strong ? `font-weight:700;color:${BORDO}` : 'color:#1F1418'}">${esc(v)}</td>
      </tr>`).join('');

  return `<!doctype html><html lang="${i.lang ?? 'tr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(i.title)}</title></head>
<body style="margin:0;padding:0;background:#F6F3F4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1F1418">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F3F4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">

  <tr><td style="background:${BORDO};border-radius:16px 16px 0 0;padding:22px 24px;color:#ffffff">
    <div style="font-size:12px;letter-spacing:1.5px;font-weight:700;opacity:.8;text-transform:uppercase">${esc(i.title)}</div>
    <div style="font-size:22px;font-weight:700;margin-top:4px;line-height:1.25">${esc(c.name)}</div>
    ${i.subtitle ? `<div style="font-size:14px;opacity:.85;margin-top:4px">${esc(i.subtitle)}</div>` : ''}
  </td></tr>

  <tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:22px 24px">
    <p style="margin:0 0 10px;font-size:15px">${t.dear} <b>${esc(i.partyName)}</b>,</p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3D3035">${esc(t.intro(i.title))}</p>
    ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>` : ''}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px;background:#FAF6F7;border:1px solid #EFE3E6;border-radius:10px;width:100%">
      <tr><td style="padding:10px 14px;font-size:13px;color:#3D3035">📎 ${t.attach}: <b>${esc(i.filename)}</b></td></tr>
    </table>
    <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#6B5B60">${t.reply}<br>
      <b style="color:#1F1418">${esc(c.name)}</b>${contact ? `<br>${contact}` : ''}${c.address ? `<br>${esc(c.address)}` : ''}</p>
  </td></tr>

  <tr><td style="padding:18px 0 0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1F1418;border-radius:16px">
      <tr><td style="padding:22px 24px;color:#ffffff">
        <div style="font-size:18px;font-weight:800;letter-spacing:.3px">Sole<span style="color:#E8A0B0">Cost</span></div>
        <div style="font-size:15px;font-weight:600;margin-top:10px;line-height:1.45">${t.made}</div>
        <div style="font-size:13px;line-height:1.6;color:#D9CCD0;margin-top:6px">
          ${t.ad}
        </div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr>
          <td style="background:#E8A0B0;border-radius:10px"><a href="${SITE}" style="display:inline-block;padding:11px 20px;font-size:14px;font-weight:700;color:#1F1418;text-decoration:none">${t.cta}</a></td>
        </tr></table>
      </td></tr>
    </table>
    <div style="font-size:11px;color:#9A8A90;text-align:center;margin-top:14px;line-height:1.6">
      ${t.sent(esc(c.name))} · <a href="${SITE}" style="color:#9A8A90">solecost.com</a>
    </div>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

export function docEmailText(i: DocEmailInput) {
  const t = TEXT[i.lang ?? 'tr'];
  return [
    `${t.dear} ${i.partyName},`,
    '',
    `${i.company.name} — ${i.title}${i.subtitle ? ` ${i.subtitle}` : ''}`,
    ...i.summary.map(([k, v]) => `${k}: ${v}`),
    '',
    t.full(i.filename),
    '',
    i.company.name,
    [i.company.phone, i.company.email].filter(Boolean).join(' · '),
    '',
    '—',
    `${t.tail}: ${SITE}`,
  ].join('\n');
}
