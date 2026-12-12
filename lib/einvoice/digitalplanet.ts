// n11faturam bağdaştırıcısı: Digital Planet IntegrationService (SOAP 1.1, ad alanı http://tempuri.org/).
// Kimlik: GetFormsAuthenticationTicket(CorporateCode, LoginName, Password) → ticket; sonraki çağrılar ticket ile.
import type { EInvoiceProvider, UserCheck } from './provider';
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
}
