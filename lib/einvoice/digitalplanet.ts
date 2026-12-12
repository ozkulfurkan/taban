// n11faturam bağdaştırıcısı: Digital Planet IntegrationService (SOAP 1.1, ad alanı http://tempuri.org/).
// Kimlik: GetFormsAuthenticationTicket(CorporateCode, LoginName, Password) → ticket; sonraki çağrılar ticket ile.
import type { DocKind, EInvoiceProvider, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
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
    checkServiceResult(text);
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
    return parseCustomerCheck(await this.call('CheckCustomerTaxId', { Ticket, TaxIdOrPersonalId: taxId }));
  }

  // Gönderim (WSDL): FileType zorunlu; bizim gönderdiğimiz Digital Planet "Invoices" XML'i → Xml.
  // e-Arşiv'de ReceiverPostboxName alanı yok. Alan sırası WSDL ile aynı.
  async send(kind: DocKind, xml: string, opts: { alias?: string | null }): Promise<SendResult> {
    const Ticket = await this.ticket();
    const raw = Buffer.from(xml, 'utf8').toString('base64');
    const res = kind === 'EARSIV'
      ? await this.call('SendEArchiveData', { Ticket, FileType: 'Xml', InvoiceRawData: raw, CorporateCode: this.cred.corporateCode, MapCode: '' })
      : await this.call('SendInvoiceData', { Ticket, FileType: 'Xml', InvoiceRawData: raw, CorporateCode: this.cred.corporateCode, MapCode: '', ReceiverPostboxName: opts.alias || '' });
    return { code: xmlValue(res, 'StatusCode'), message: xmlValue(res, 'StatusDescription') || xmlValue(res, 'ServiceResultDescription') };
  }

  // Durum: e-Fatura CheckInvoiceState(UUID), e-Arşiv CheckEArchiveInvoiceState(belge no)
  async status(kind: DocKind, uuid: string, documentNo: string): Promise<StatusResult> {
    const Ticket = await this.ticket();
    if (kind === 'EARSIV') {
      return parseArchiveState(await this.call('CheckEArchiveInvoiceState', { Ticket, InvoiceNumber: documentNo, InvoiceNumberType: 'INVOICEID' }));
    }
    const res = await this.call('CheckInvoiceState', { Ticket, UUID: uuid });
    const code = xmlValue(res, 'StatusCode');
    const message = xmlValue(res, 'StatusDescription');
    return { status: mapStatus(message || ''), code, message: message || `Durum kodu: ${code ?? '-'}` };
  }

  async pdf(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer> {
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoice', { Ticket, Value: documentNo, ValueType: 'INVOICEID', FileType: 'PDF' })
      : await this.call('GetInvoicePDF', { Ticket, UUID: uuid });
    return returnValue(res, 'PDF');
  }

  // GİB'deki resmi UBL XML: e-Fatura GetInvoiceXML(UUID), e-Arşiv GetEArchiveInvoice(FileType XML)
  async xml(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer> {
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoice', { Ticket, Value: documentNo, ValueType: 'INVOICEID', FileType: 'XML' })
      : await this.call('GetInvoiceXML', { Ticket, UUID: uuid });
    return returnValue(res, 'XML');
  }

  async cancelArchive(documentNo: string, totalAmount: number) {
    const Ticket = await this.ticket();
    const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 19);
    await this.call('CancelEArchiveInvoice', { Ticket, Value: documentNo, Type: 'INVOICEID', TotalAmount: totalAmount.toFixed(2), CancelDate: now });
  }

  // Gelen faturalar: GetIncomingInvoicesByIssueDate(Ticket, CorporateCode, StartDate, EndDate) → InvoiceInfoResult listesi
  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    const Ticket = await this.ticket();
    const fmt = (d: Date) => d.toISOString().slice(0, 19);
    return parseIncoming(await this.call('GetIncomingInvoicesByIssueDate', {
      Ticket, CorporateCode: this.cred.corporateCode, StartDate: fmt(start), EndDate: fmt(end),
    }));
  }

  async incomingPdf(uuid: string): Promise<Buffer> {
    const Ticket = await this.ticket();
    return returnValue(await this.call('GetInvoicePDF', { Ticket, UUID: uuid }), 'PDF');
  }

  async incomingXml(uuid: string): Promise<Buffer> {
    const Ticket = await this.ticket();
    return returnValue(await this.call('GetInvoice', { Ticket, UUID: uuid }), 'XML');
  }

  async respond(uuid: string, accept: boolean, note?: string) {
    const Ticket = await this.ticket();
    if (accept) await this.call('AcceptInvoice', { Ticket, UUID: uuid });
    else await this.call('RejectInvoice', { Ticket, UUID: uuid, Description: note || 'Reddedildi' });
  }
}

const num = (v: string | null) => {
  const n = parseFloat((v || '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

/** GetIncomingInvoicesByIssueDate yanıtı: her InvoiceInfoResult bir gelen fatura */
export function parseIncoming(xml: string): IncomingInvoice[] {
  const blocks = xml.match(/<(?:\w+:)?InvoiceInfoResult>[\s\S]*?<\/(?:\w+:)?InvoiceInfoResult>/g) ?? [];
  const out: IncomingInvoice[] = [];
  for (const b of blocks) {
    // Base64 içerik ayrıştırmayı yavaşlatmasın
    const x = b.replace(/<(?:\w+:)?ReturnValue>[\s\S]*?<\/(?:\w+:)?ReturnValue>/, '');
    const uuid = xmlValue(x, 'UUID');
    const documentNo = xmlValue(x, 'InvoiceId');
    if (!uuid || !documentNo) continue;
    const tax = num(xmlValue(x, 'TaxTotalAmount'));
    const issue = xmlValue(x, 'Issuedate');
    const d = issue ? new Date(issue.length <= 10 ? `${issue}T00:00:00Z` : issue) : null;
    out.push({
      uuid: uuid.toLowerCase(),
      documentNo,
      issueDate: d && !isNaN(d.getTime()) ? d : null,
      senderTaxId: xmlValue(x, 'Sendertaxid'),
      senderName: xmlValue(x, 'Partyname'),
      currency: (xmlValue(x, 'DocumentCurrency') || 'TRY').toUpperCase().replace('TL', 'TRY'),
      payable: num(xmlValue(x, 'Payableamount')),
      taxTotal: tax,
      profile: xmlValue(x, 'Profileid'),
      typeCode: xmlValue(x, 'Invoicetypecode'),
    });
  }
  return out;
}

/** Yanıttaki tüm ServiceResult değerleri: dış zarf başarılı olsa da belge düzeyinde Error olabilir */
export function checkServiceResult(text: string) {
  const re = /<(?:\w+:)?ServiceResult>([^<]*)<\/(?:\w+:)?ServiceResult>[\s\S]*?(?:<(?:\w+:)?ServiceResultDescription>([^<]*)<\/(?:\w+:)?ServiceResultDescription>)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1].trim() && m[1].trim() !== 'Successful') {
      const desc = (m[2] || '').trim() || `İşlem başarısız (${m[1].trim()})`;
      throw new EInvoiceError(desc, xmlValue(text, 'ErrorCode') || m[1].trim());
    }
  }
}

/** CheckCustomerTaxId: EInvoiceCustomerResult listesi. Posta kutusu (PK) etiketi tercih edilir. */
export function parseCustomerCheck(xml: string): UserCheck {
  const blocks = xml.match(/<(?:\w+:)?EInvoiceCustomerResult>[\s\S]*?<\/(?:\w+:)?EInvoiceCustomerResult>/g) ?? [];
  const rows = blocks.map((b) => ({ alias: xmlValue(b, 'Alias'), exist: (xmlValue(b, 'IsExist') || '').toLowerCase() === 'true', name: xmlValue(b, 'Name') }))
    .filter((r) => r.alias || r.exist);
  if (!rows.length) {
    // Eski/farklı biçim: tek Alias alanı
    const alias = xmlValue(xml, 'Alias');
    return { isUser: !!alias, alias: alias || null, title: xmlValue(xml, 'Name') };
  }
  const pk = rows.find((r) => /pk@/i.test(r.alias || '')) ?? rows.find((r) => !/gb@/i.test(r.alias || '')) ?? rows[0];
  return { isUser: true, alias: pk.alias || null, title: pk.name };
}

/** CheckEArchiveInvoiceState yanıtı */
export function parseArchiveState(xml: string): StatusResult {
  const cancelled = (xmlValue(xml, 'HasCancelInvoice') || '').toLowerCase() === 'true';
  const code = xmlValue(xml, 'InvoiceStatusCode');
  const message = cancelled ? (xmlValue(xml, 'CancelStatusDescription') || 'İptal edildi') : xmlValue(xml, 'InvoiceStatusDescription');
  return { status: cancelled ? 'CANCELLED' : mapStatus(message || ''), code, message: message || `Durum kodu: ${code ?? '-'}` };
}

/** InvoiceInfoResult.ReturnValue (base64) → dosya */
export function returnValue(xml: string, what: string): Buffer {
  const b64 = xmlValue(xml, 'ReturnValue') || largestBase64(xml);
  if (!b64) throw new EInvoiceError(`Entegratör ${what} döndürmedi`, `NO_${what}`);
  return Buffer.from(b64.replace(/\s/g, ''), 'base64');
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
