// n11faturam bağdaştırıcısı: Digital Planet IntegrationService (SOAP 1.1, ad alanı http://tempuri.org/).
// Kimlik: GetFormsAuthenticationTicket(CorporateCode, LoginName, Password) → ticket; sonraki çağrılar ticket ile.
import { buildInvoiceUbl } from './invoice-ubl';
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import { DESPATCH_URL_LIVE } from './settings';
import { buildInvoiceXml, type DocInput } from './invoice-doc';

/** İrsaliye yanıtı (kabul/red) şablon kodu: Digital Planet verir; verilmediyse boş gönderilir */
const RECEIPT_TEMPLATE = process.env.EDESPATCH_TEMPLATE_CODE || '';

type Cred = { username: string; password: string; corporateCode: string; serviceUrl: string; despatchUrl?: string };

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

  private get despatchUrl() { return this.cred.despatchUrl || DESPATCH_URL_LIVE; }

  private async call(action: string, params: Record<string, string>, url = this.cred.serviceUrl): Promise<string> {
    let res: Response;
    try {
      const body = soapEnvelope(action, params);
      const post = (u: string) => fetch(u, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"http://tempuri.org/${action}"` },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(30000),
      });
      // n11faturam adresleri Digital Planet sunucusuna 302 ile yönlendirebilir (yolu düşürerek). fetch'in kendi
      // yönlendirmesi POST'u GET'e çevirir; aynı isteği yeni adrese yolu koruyarak tekrar gönderiyoruz.
      res = await post(url);
      for (let i = 0; i < 2 && res.status >= 300 && res.status < 400 && res.headers.get('location'); i++) {
        url = redirectTarget(url, res.headers.get('location')!);
        res = await post(url);
      }
    } catch (e: any) {
      if (e instanceof EInvoiceError) throw e;
      throw new EInvoiceError(`Entegratöre bağlanılamadı (${e?.name === 'TimeoutError' ? 'zaman aşımı' : 'ağ hatası'})`, 'NETWORK');
    }
    const text = await res.text();
    const fault = xmlValue(text, 'faultstring');
    if (!res.ok || fault) throw new EInvoiceError(`Entegratör hatası: ${fault || `HTTP ${res.status}`}`, 'SOAP_FAULT');
    checkServiceResult(text);
    return text;
  }

  private async ticket(fresh = false, url = this.cred.serviceUrl): Promise<string> {
    const k = `${url}|${this.cred.corporateCode}|${this.cred.username}`;
    const c = tickets.get(k);
    if (!fresh && c && Date.now() - c.at < TICKET_TTL) return c.ticket;
    const xml = await this.call('GetFormsAuthenticationTicket', {
      CorporateCode: this.cred.corporateCode, LoginName: this.cred.username, Password: this.cred.password,
    }, url);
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
  // İHRACAT: Digital Planet XML'inde alıcı (BuyerCustomerParty) ve kalem teslim alanları yok → UBL gönderilir (FileType UBL,
  // e-İrsaliyedeki gibi imzayı entegratör atar).
  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const ubl = kind === 'EFATURA' && doc.scenario === 'IHRACAT';
    const xml = ubl ? buildInvoiceUbl(doc, { withExtensions: true }) : buildInvoiceXml(doc);
    const FileType = ubl ? 'UBL' : 'Xml';
    const Ticket = await this.ticket();
    const raw = Buffer.from(xml, 'utf8').toString('base64');
    const res = kind === 'EARSIV'
      ? await this.call('SendEArchiveData', { Ticket, FileType, InvoiceRawData: raw, CorporateCode: this.cred.corporateCode, MapCode: '' })
      : await this.call('SendInvoiceData', { Ticket, FileType, InvoiceRawData: raw, CorporateCode: this.cred.corporateCode, MapCode: '', ReceiverPostboxName: opts.alias || '' });
    return { code: xmlValue(res, 'StatusCode'), message: xmlValue(res, 'StatusDescription') || xmlValue(res, 'ServiceResultDescription') };
  }

  // Durum: e-Fatura CheckInvoiceState(UUID), e-Arşiv CheckEArchiveInvoiceState(belge no)
  async status(kind: DocKind, uuid: string, documentNo: string): Promise<StatusResult> {
    if (kind === 'EIRSALIYE') {
      const Ticket = await this.ticket(false, this.despatchUrl);
      return parseDespatchState(await this.call('CheckDespatchState', { Ticket, UUID: uuid, Direction: 'Outgoing' }, this.despatchUrl));
    }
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
    if (kind === 'EIRSALIYE') return this.getDespatch(uuid, 'PDF', 'Outgoing');
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoice', { Ticket, Value: documentNo, ValueType: 'INVOICEID', FileType: 'PDF' })
      : await this.call('GetInvoicePDF', { Ticket, UUID: uuid });
    return returnValue(res, 'PDF');
  }

  // GİB'deki resmi UBL XML: e-Fatura GetInvoiceXML(UUID), e-Arşiv GetEArchiveInvoice(FileType XML)
  async xml(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer> {
    if (kind === 'EIRSALIYE') return this.getDespatch(uuid, 'UBL', 'Outgoing');
    const Ticket = await this.ticket();
    const res = kind === 'EARSIV'
      ? await this.call('GetEArchiveInvoice', { Ticket, Value: documentNo, ValueType: 'INVOICEID', FileType: 'XML' })
      : await this.call('GetInvoiceXML', { Ticket, UUID: uuid });
    return returnValue(res, 'XML');
  }

  // Son numara (G-36): yılbaşından bugüne gönderilen belgeler 90 günlük parçalarla listelenir (irsaliye servisi
  // en çok 90 gün kabul eder). e-Fatura: GetAvailableSentInvoicesByIssueDate; e-Arşiv: GetEArchiveInvoicesByDate;
  // e-İrsaliye: GetAvailableSentDespatchesByIssueDate (irsaliye servisi).
  async lastDocNo(kind: DocKind, prefix: string): Promise<string | null> {
    const year = Number(prefix.slice(-4));
    const now = new Date();
    const end = new Date(Math.min(now.getTime() + 86_400_000, Date.UTC(year, 11, 31, 23, 59, 59)));
    const url = kind === 'EIRSALIYE' ? this.despatchUrl : this.cred.serviceUrl;
    const Ticket = await this.ticket(false, url);
    const fmt = (d: Date) => d.toISOString().slice(0, 19);
    let best: string | null = null;
    for (let from = new Date(Date.UTC(year, 0, 1)); from < end; from = new Date(from.getTime() + 90 * 86_400_000)) {
      const to = new Date(Math.min(from.getTime() + 90 * 86_400_000 - 1000, end.getTime()));
      const range = { StartDate: fmt(from), EndDate: fmt(to) };
      let xml: string;
      try {
        xml = kind === 'EIRSALIYE'
          ? await this.call('GetAvailableSentDespatchesByIssueDate', { Ticket, CorporateCode: this.cred.corporateCode, ...range }, url)
          : kind === 'EARSIV'
            ? await this.call('GetEArchiveInvoicesByDate', { Ticket, ...range })
            : await this.call('GetAvailableSentInvoicesByIssueDate', { Ticket, CorporateCode: this.cred.corporateCode, ...range });
      } catch (e) {
        // Aralıkta belge yoksa servis "kayıt bulunamadı" hatası dönebilir
        if (e instanceof EInvoiceError && /bulunamad|kay[ıi]t yok|no record|not found/i.test(e.message)) continue;
        throw e;
      }
      const found = maxDocNo(parseDocNumbers(xml, kind === 'EIRSALIYE' ? 'DespatchId' : 'InvoiceId'), prefix);
      if (found && (!best || found > best)) best = found;
    }
    return best;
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

  // ── e-İrsaliye (ayrı servis adresi) ──

  async despatchCheckUser(taxId: string): Promise<UserCheck> {
    const Ticket = await this.ticket(false, this.despatchUrl);
    return parseCustomerCheck(await this.call('CheckCustomerTaxId', { Ticket, TaxIdOrPersonalId: taxId }, this.despatchUrl), 'EDespatchCustomerResult');
  }

  // SendDespatchData: alıcı e-irsaliye mükellefi değilse servis belgeyi sanal kullanıcıya kendisi yönlendirir.
  // Parametre adı belgede "despatchRawData" (küçük d); sıra örnek istekle aynı.
  async sendDespatch(xml: string, alias: string | null): Promise<SendResult> {
    const Ticket = await this.ticket(false, this.despatchUrl);
    const res = await this.call('SendDespatchData', {
      Ticket, FileType: 'UBL', despatchRawData: Buffer.from(xml, 'utf8').toString('base64'),
      CorporateCode: this.cred.corporateCode, MapCode: '', ReceiverPostboxName: alias || '',
    }, this.despatchUrl);
    return { code: xmlValue(res, 'StatusCode'), message: xmlValue(res, 'StatusDescription') || xmlValue(res, 'ServiceResultDescription'), documentNo: xmlValue(res, 'DespatchId') };
  }

  private async getDespatch(uuid: string, fileType: 'PDF' | 'UBL', direction: 'Outgoing' | 'Incoming'): Promise<Buffer> {
    const Ticket = await this.ticket(false, this.despatchUrl);
    const res = await this.call('GetDespatch', { Ticket, Value: uuid, ValueType: 'UUID', direction, FileType: fileType }, this.despatchUrl);
    return returnValue(res, fileType === 'PDF' ? 'PDF' : 'XML');
  }

  // Gelen irsaliyeler: en çok 90 günlük aralık
  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    const Ticket = await this.ticket(false, this.despatchUrl);
    const fmt = (d: Date) => d.toISOString().slice(0, 19);
    return parseIncomingDespatches(await this.call('GetAvailableDespatchesByDate', {
      Ticket, CorporateCode: this.cred.corporateCode, StartDate: fmt(start), EndDate: fmt(end),
    }, this.despatchUrl));
  }

  async incomingDespatchPdf(uuid: string): Promise<Buffer> {
    return this.getDespatch(uuid, 'PDF', 'Incoming');
  }

  async incomingDespatchXml(uuid: string): Promise<Buffer> {
    return this.getDespatch(uuid, 'UBL', 'Incoming');
  }

  async respondDespatch(uuid: string, accept: boolean, note?: string) {
    const Ticket = await this.ticket(false, this.despatchUrl);
    await this.call(accept ? 'AcceptDespatch' : 'RejectDespatch', {
      Ticket, UUID: uuid, TemplateCode: RECEIPT_TEMPLATE, Description: note || (accept ? 'İrsaliye kabul edildi' : 'İrsaliye reddedildi'),
    }, this.despatchUrl);
  }
}

/**
 * Yönlendirme adresi: yalnız https. Hedef yol vermediyse servis dosyası (…/IntegrationService.asmx) hedef sunucunun
 * köküne eklenir: www.n11faturam.com/<servis>/IntegrationService.asmx → <servis>.digitalplanet.com.tr/IntegrationService.asmx
 */
export function redirectTarget(from: string, location: string): string {
  const to = new URL(location, from);
  if (to.protocol !== 'https:') throw new EInvoiceError('Entegratör güvenli olmayan bir adrese yönlendirdi', 'REDIRECT');
  if (to.pathname === '/' || to.pathname === '') {
    const orig = new URL(from);
    to.pathname = '/' + (orig.pathname.split('/').filter(Boolean).pop() ?? '');
    if (!to.search) to.search = orig.search;
  }
  return to.toString();
}

/** GetAvailableDespatchesByDate yanıtı: yalnız gelen (Direction Incoming ya da boş) irsaliyeler */
export function parseIncomingDespatches(xml: string): IncomingDespatch[] {
  const blocks = xml.match(/<(?:\w+:)?DespatchInfoResult>[\s\S]*?<\/(?:\w+:)?DespatchInfoResult>/g) ?? [];
  const out: IncomingDespatch[] = [];
  for (const b of blocks) {
    const x = b.replace(/<(?:\w+:)?ReturnValue>[\s\S]*?<\/(?:\w+:)?ReturnValue>/, '');
    const uuid = xmlValue(x, 'UUID');
    const documentNo = xmlValue(x, 'DespatchId');
    if (!uuid || !documentNo) continue;
    if (/^outgoing$/i.test(xmlValue(x, 'Direction') || '')) continue;
    const issue = xmlValue(x, 'Issuedate');
    const d = issue ? new Date(issue.length <= 10 ? `${issue}T00:00:00Z` : /[zZ]|[+-]\d\d:\d\d$/.test(issue) ? issue : `${issue}Z`) : null;
    out.push({
      uuid: uuid.toLowerCase(),
      documentNo,
      issueDate: d && !isNaN(d.getTime()) ? d : null,
      senderTaxId: xmlValue(x, 'Sendertaxid'),
      senderName: xmlValue(x, 'Partyname'),
      currency: (xmlValue(x, 'DocumentCurreny') || xmlValue(x, 'DocumentCurrency') || 'TRY').toUpperCase().replace('TL', 'TRY'),
      total: num(xmlValue(x, 'TotalAmount')),
      profile: xmlValue(x, 'Profileid'),
      typeCode: xmlValue(x, 'Despatchadvicetypecode'),
    });
  }
  return out;
}

// Ek-1 durum kodlarından hata olanlar (belge GİB'e ulaşmadı ya da reddedildi; düzeltilip aynı UUID ile yeniden gönderilir)
const DESPATCH_ERROR_CODES = new Set([12, 14, 16, 18, 20, 22, 26, 28, 30, 31, 34, 38, 40, 44, 99,
  1110, 1111, 1120, 1130, 1131, 1132, 1133, 1140, 1141, 1142, 1143, 1150, 1160, 1161, 1162, 1170, 1171, 1172, 1175, 1176,
  1180, 1181, 1190, 1195, 1210, 1215, 1230, 2000, 2001, 2002, 2003, 2004, 2005, 2006]);

/** İrsaliye durum kodu + açıklama → bizim durumumuz. Açıklamada GİB kodu da geçebilir ("… 1300- BAŞARIYLA TAMAMLANDI"). */
export function mapDespatchStatus(code: string | null, desc: string): string | null {
  const codes = [code, ...Array.from(desc.matchAll(/(\d{2,4})\s*-\s*[A-Za-zÇĞİÖŞÜçğıöşü]/g), (m) => m[1])].filter((c): c is string => !!c && /^\d+$/.test(c.trim())).map((c) => Number(c)).filter((n) => Number.isFinite(n));
  const d = desc.toLocaleLowerCase('tr-TR');
  if (!codes.length && !d) return null;
  if (codes.includes(42) || /reddedil/.test(d)) return 'REJECTED';
  if (codes.includes(9101) || /kabul edil/.test(d)) return 'ACCEPTED';
  // Son (en sağdaki) GİB kodu belirleyicidir: önce hata alıp sonra başarıyla tamamlanan belge hata sayılmaz
  if (codes.includes(1300) || codes.includes(1200)) return 'SENT';
  if (codes.some((c) => DESPATCH_ERROR_CODES.has(c))) return 'ERROR';
  return 'SENT';
}

/** CheckDespatchState yanıtı */
export function parseDespatchState(xml: string): StatusResult {
  const code = xmlValue(xml, 'StatusCode');
  const message = xmlValue(xml, 'StatusDescription') || '';
  return { status: mapDespatchStatus(code, message), code, message: message || `Durum kodu: ${code ?? '-'}` };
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
export function parseCustomerCheck(xml: string, block = 'EInvoiceCustomerResult'): UserCheck {
  const blocks = xml.match(new RegExp(`<(?:\\w+:)?${block}>[\\s\\S]*?<\\/(?:\\w+:)?${block}>`, 'g')) ?? [];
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
  // "GÖNDERİM ONAYI BEKLENİYOR" (41) gibi bekleyen durumlar kabul sayılmaz
  if (/bekleniyor|bekliyor/.test(d)) return 'SENT';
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

/** Liste yanıtındaki belge numaraları (InvoiceId ya da DespatchId); base64 içerikler atlanır */
export function parseDocNumbers(xml: string, tag: 'InvoiceId' | 'DespatchId'): string[] {
  const clean = xml.replace(/<(?:\w+:)?ReturnValue(?:BySovos)?>[\s\S]*?<\/(?:\w+:)?ReturnValue(?:BySovos)?>/g, '');
  const re = new RegExp(`<(?:\\w+:)?${tag}>\\s*([^<\\s]+)\\s*</(?:\\w+:)?${tag}>`, 'g');
  return Array.from(clean.matchAll(re), (m) => m[1].toUpperCase());
}

/** Bu ön eke ait 16 haneli numaraların en büyüğü */
export function maxDocNo(numbers: string[], prefix: string): string | null {
  const p = prefix.toUpperCase();
  let best: string | null = null;
  for (const n of numbers) {
    if (n.length === 16 && n.startsWith(p) && /^\d{9}$/.test(n.slice(p.length)) && (!best || n > best)) best = n;
  }
  return best;
}
