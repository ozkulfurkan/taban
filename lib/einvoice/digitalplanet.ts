// n11faturam bağdaştırıcısı: Digital Planet IntegrationService (SOAP 1.1, ad alanı http://tempuri.org/).
// Kimlik: GetFormsAuthenticationTicket(CorporateCode, LoginName, Password) → ticket; sonraki çağrılar ticket ile.
import type { DocKind, EInvoiceProvider, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';

type Cred = { username: string; password: string; corporateCode: string; serviceUrl: string };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** SOAP gövdesi: <Action xmlns="http://tempuri.org/"><Param>değer</Param>…</Action> */
export function soapEnvelope(action: string, params: Record<string, string>) {
  const inner = Object.entries(params).map(([k, v]) => `<${k}>${esc(v)}</${k}>`).join('');
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${action} xmlns="http://tempuri.org/">${inner}</${action}></soap:Body></soap:Envelope>`;
}

/** Yanıttaki ilk <Tag>…</Tag> değeri (ad alanı öneki olabilir) */
export function xmlValue(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`));
  return m ? m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim() : null;
}

// Ticket önbelleği (sunucu örneği başına; 20 dk)
const tickets = new Map<string, { ticket: string; at: number }>();
const TICKET_TTL = 20 * 60 * 1000;

export class DigitalPlanetProvider implements EInvoiceProvider {
  constructor(private cred: Cred) {}

  private async call(action: string, params: Record<string, string>): Promise<string> {
    let res: Response;
    try {
      res = await fetch(this.cred.serviceUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"http://tempuri.org/${action}"` },
        body: soapEnvelope(action, params),
        signal: AbortSignal.timeout(30000),
      });
    } catch (e: any) {
      throw new EInvoiceError(`Entegratöre bağlanılamadı (${e?.name === 'TimeoutError' ? 'zaman aşımı' : 'ağ hatası'})`, 'NETWORK');
    }
    const text = await res.text();
    const fault = xmlValue(text, 'faultstring');
    if (!res.ok || fault) throw new EInvoiceError(`Entegratör hatası: ${fault || `HTTP ${res.status}`}`, 'SOAP_FAULT');
    // Digital Planet yanıtları ServiceResult / ServiceResultDescription taşır
    const result = xmlValue(text, 'ServiceResult');
    if (result && result !== 'Successful') {
      throw new EInvoiceError(xmlValue(text, 'ServiceResultDescription') || `İşlem başarısız (${result})`, xmlValue(text, 'ErrorCode') || result);
    }
    return text;
  }

  private async ticket(fresh = false): Promise<string> {
    const k = `${this.cred.serviceUrl}|${this.cred.corporateCode}|${this.cred.username}`;
    const c = tickets.get(k);
    if (!fresh && c && Date.now() - c.at < TICKET_TTL) return c.ticket;
    const xml = await this.call('GetFormsAuthenticationTicket', {
      CorporateCode: this.cred.corporateCode, LoginName: this.cred.username, Password: this.cred.password,
    });
    const t = xmlValue(xml, 'GetFormsAuthenticationTicketResult');
    if (!t) throw new EInvoiceError('Giriş başarısız: kullanıcı adı, şifre veya firma kodu hatalı', 'AUTH');
    tickets.set(k, { ticket: t, at: Date.now() });
    return t;
  }

  async ping() {
    await this.ticket(true);
  }

  async checkUser(taxId: string): Promise<UserCheck> {
    const Ticket = await this.ticket();
    const xml = await this.call('CheckCustomerTaxId', { Ticket, TaxIdOrPersonalId: taxId });
    const alias = xmlValue(xml, 'Alias') || xmlValue(xml, 'PostboxName');
    const status = (xmlValue(xml, 'StatusCode') || xmlValue(xml, 'IsEInvoiceUser') || '').toLowerCase();
    const isUser = !!alias || status === 'true' || status === '1';
    return { isUser, alias: alias || null, title: xmlValue(xml, 'Title') };
  }

  // Gönderim: InvoiceRawData = Invoices XML'inin base64'ü. ReceiverPostboxName = alıcının posta kutusu etiketi (e-Fatura).
  async send(kind: DocKind, xml: string, opts: { alias?: string | null }): Promise<SendResult> {
    const Ticket = await this.ticket();
    const res = await this.call(kind === 'EARSIV' ? 'SendEArchiveData' : 'SendInvoiceData', {
      Ticket,
      CorporateCode: this.cred.corporateCode,
      InvoiceRawData: Buffer.from(xml, 'utf8').toString('base64'),
      MapCode: '',
      ReceiverPostboxName: kind === 'EFATURA' ? opts.alias || '' : '',
    });
    return { code: xmlValue(res, 'StatusCode'), message: xmlValue(res, 'StatusDescription') || xmlValue(res, 'ServiceResultDescription') };
  }

  // Durum: yanıttaki açıklamadan eşlenir. Yöntem adları n11faturam dokümanıyla teyit edilecek.
  async status(kind: DocKind, uuid: string, documentNo: string): Promise<StatusResult> {
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoiceStatus', { Ticket, UUID: uuid })
      : await this.call('GetInvoiceStatus', { Ticket, UUID: uuid });
    const code = xmlValue(res, 'StatusCode');
    const message = xmlValue(res, 'StatusDescription');
    return { status: mapStatus(message || ''), code, message: message || `Durum kodu: ${code ?? '-'} (${documentNo})` };
  }

  async pdf(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer> {
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoice', { Ticket, Value: documentNo, ValueType: 'INVOICEID', FileType: 'PDF' })
      : await this.call('GetInvoicePDF', { Ticket, UUID: uuid });
    const b64 = largestBase64(res);
    if (!b64) throw new EInvoiceError('Entegratör PDF döndürmedi', 'NO_PDF');
    return Buffer.from(b64, 'base64');
  }

  async cancelArchive(documentNo: string) {
    const Ticket = await this.ticket();
    const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 19);
    await this.call('CancelEArchiveInvoice', { Ticket, Value: documentNo, Type: 'INVOICEID', CancelDate: now });
  }
}

/** Entegratörün durum açıklaması → bizim durumumuz */
export function mapStatus(desc: string): string | null {
  const d = desc.toLocaleLowerCase('tr-TR');
  if (!d) return null;
  if (/iptal/.test(d)) return 'CANCELLED';
  if (/(^|\s)red(\s|$)|reddedil|reject/.test(d)) return 'REJECTED';
  if (/kabul|accept|onay/.test(d)) return 'ACCEPTED';
  if (/hata|error|başarısız/.test(d)) return 'ERROR';
  return 'SENT';
}

/** Yanıttaki en uzun base64 içerik (PDF) */
export function largestBase64(xml: string): string | null {
  let best: string | null = null;
  const re = />([A-Za-z0-9+/=\s]{200,})</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const v = m[1].replace(/\s/g, '');
    if (!best || v.length > best.length) best = v;
  }
  return best;
}
