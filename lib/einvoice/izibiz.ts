// İzibiz bağdaştırıcısı (SOAP 1.1, https://dev.izibiz.com.tr): giriş (AuthenticationWS), e-Fatura (EInvoiceWS), e-Arşiv
// (EIArchiveWS) ve e-İrsaliye (EIrsaliyeWS). Gövde kökü "<İşlem>Request", alt elemanlar ad alansız, SOAPAction boş.
// Oturum: Login → SESSION_ID (8 saat); her istekte REQUEST_HEADER içinde gönderilir. İş hataları HTTP 200 içinde ERROR_TYPE gelir.
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import { maxDocNo } from './digitalplanet';
import { attrs, text } from './uyumsoft';
import { GIB_DESPATCH_BOX, blocks, cachedSession, decodeContent, dropSession, eitherCase, isMissing, esc, mapFlowStatus, newestBackwards, num, pickAlias, soapPost, splitRange, trCurrency, trDate, trDay, ublDocNo, ublUuid, zipBase64 } from './soap';

export type SoapCred = { username: string; password: string; serviceUrl: string; despatchUrl: string };

const NS = 'http://schemas.i2i.com/ei/wsdl';
const NS_ARCHIVE = 'http://schemas.i2i.com/ei/wsdl/archive';

/** Giriş ve e-Arşiv adresleri: canlıda ayrı alan adlarında, testte e-Fatura ile aynı alan adında */
export function izibizUrls(serviceUrl: string) {
  const u = new URL(serviceUrl);
  const live = u.hostname === 'efaturaws.izibiz.com.tr';
  return {
    auth: `${live ? 'https://authenticationws.izibiz.com.tr' : u.origin}/AuthenticationWS`,
    archive: `${live ? 'https://earsivws.izibiz.com.tr' : u.origin}/EIArchiveWS/EFaturaArchive`,
  };
}

/** e-Arşiv gönderim şekli (İzibiz zorunlu tutar): imza bilgisinden önce ek belge referansı */
export function withSendingType(ubl: string, issueDate: Date): string {
  const ref = `<cac:AdditionalDocumentReference><cbc:ID>1</cbc:ID><cbc:IssueDate>${trDay(issueDate)}</cbc:IssueDate>`
    + '<cbc:DocumentTypeCode>SendingType</cbc:DocumentTypeCode><cbc:DocumentType>ELEKTRONIK</cbc:DocumentType></cac:AdditionalDocumentReference>';
  return ubl.replace('<cac:Signature>', `${ref}<cac:Signature>`);
}

export function parseIzibizInvoice(x: string): IncomingInvoice | null {
  const a = attrs(x, 'INVOICE');
  if (!a?.UUID || !a.ID) return null;
  const incl = text(x, 'TAX_INCLUSIVE_TOTAL_AMOUNT'), excl = text(x, 'TAX_EXCLUSIVE_TOTAL_AMOUNT');
  return {
    uuid: a.UUID.toLowerCase(), documentNo: a.ID, issueDate: trDate(text(x, 'ISSUE_DATE')), senderTaxId: text(x, 'SENDER'), senderName: text(x, 'SUPPLIER'),
    currency: trCurrency(attrs(x, 'PAYABLE_AMOUNT')?.currencyID), payable: num(text(x, 'PAYABLE_AMOUNT')),
    taxTotal: incl && excl ? Math.max(0, Math.round((num(incl) - num(excl)) * 100) / 100) : null,
    profile: text(x, 'PROFILEID'), typeCode: text(x, 'INVOICE_TYPE_CODE'),
  };
}
export function parseIzibizDespatch(x: string): IncomingDespatch | null {
  const a = attrs(x, 'DESPATCHADVICE');
  const uuid = a?.UUID || text(x, 'UUID'), documentNo = a?.ID || text(x, 'ID');
  if (!uuid || !documentNo) return null;
  const s = attrs(x, 'SENDER') ?? {};
  return {
    uuid: uuid.toLowerCase(), documentNo, issueDate: trDate(text(x, 'ISSUE_DATE')), senderTaxId: s.VKN || null, senderName: s.IDENTIFIER || null,
    currency: trCurrency(attrs(x, 'AMOUNT')?.currencyID), total: num(text(x, 'AMOUNT')), profile: text(x, 'PROFILEID'), typeCode: text(x, 'TYPE_CODE') || 'SEVK',
  };
}

export class IzibizProvider implements EInvoiceProvider {
  private urls: ReturnType<typeof izibizUrls>;
  constructor(private cred: SoapCred) { this.urls = izibizUrls(cred.serviceUrl); }

  private header(session: string, compressed: 'Y' | 'N') {
    return `<REQUEST_HEADER><SESSION_ID>${esc(session)}</SESSION_ID><APPLICATION_NAME>SoleCost</APPLICATION_NAME><COMPRESSED>${compressed}</COMPRESSED></REQUEST_HEADER>`;
  }
  private get key() { return `izibiz|${this.urls.auth}|${this.cred.username}|${this.cred.password}`; }

  private async post(url: string, ns: string, op: string, body: string): Promise<string> {
    const r = await soapPost(url, '', `<w:${op} xmlns:w="${ns}">${body}</w:${op}>`);
    const err = blocks(r.xml, 'ERROR_TYPE')[0];
    const code = err ? text(err, 'ERROR_CODE') : null;
    if (err && code !== '0') {
      const msg = [text(err, 'ERROR_SHORT_DES'), text(err, 'ERROR_LONG_DES')].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(': ') || `Hata ${code}`;
      throw new EInvoiceError(`Entegratör hatası: ${msg}`, code ?? 'IZIBIZ');
    }
    const fault = text(r.xml, 'faultstring');
    if (fault || !r.ok) throw new EInvoiceError(`Entegratör hatası: ${fault || `HTTP ${r.status}`}`, 'SOAP_FAULT');
    return r.xml;
  }

  private async login(): Promise<string> {
    let xml: string;
    try {
      xml = await this.post(this.urls.auth, NS, 'LoginRequest', `${this.header('-1', 'N')}<USER_NAME>${esc(this.cred.username)}</USER_NAME><PASSWORD>${esc(this.cred.password)}</PASSWORD>`);
    } catch (e) {
      if (e instanceof EInvoiceError && e.code !== 'NETWORK' && e.code !== 'SOAP_FAULT') throw new EInvoiceError(e.message.replace('Entegratör hatası', 'Giriş başarısız'), 'AUTH');
      throw e;
    }
    const id = text(xml, 'SESSION_ID');
    if (!id || id === '-1') throw new EInvoiceError('Giriş başarısız: kullanıcı adı veya şifre hatalı', 'AUTH');
    return id;
  }

  /** Oturumlu istek; oturum düşmüşse (10004 / 2005) bir kez yeniden giriş yapılır. Bu kodlarda istek işlenmemiştir. */
  private async call(url: string, op: string, body: string, opt: { ns?: string; compressed?: 'Y' | 'N' } = {}): Promise<string> {
    const run = async () => this.post(url, opt.ns ?? NS, op, this.header(await cachedSession(this.key, 7 * 3600_000, () => this.login()), opt.compressed ?? 'N') + body);
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof EInvoiceError) || (e.code !== '10004' && e.code !== '2005')) throw e;
      dropSession(this.key);
      return run();
    }
  }

  async ping() { dropSession(this.key); await cachedSession(this.key, 7 * 3600_000, () => this.login()); }

  private async user(taxId: string, type: 'INVOICE' | 'DESPATCHADVICE'): Promise<UserCheck> {
    const xml = await this.call(this.urls.auth, 'CheckUserRequest', `<USER><IDENTIFIER>${esc(taxId)}</IDENTIFIER></USER><DOCUMENT_TYPE>${type}</DOCUMENT_TYPE>`);
    const rows = blocks(xml, 'USER').filter((u) => text(u, 'ALIAS') && (text(u, 'UNIT') ?? 'PK').toUpperCase() !== 'GB' && text(u, 'DELETED') !== 'Y');
    return { isUser: rows.length > 0, alias: pickAlias(rows.map((u) => text(u, 'ALIAS')!)), title: rows[0] ? text(rows[0], 'TITLE') : null };
  }
  checkUser(taxId: string) { return this.user(taxId, 'INVOICE'); }
  despatchCheckUser(taxId: string) { return this.user(taxId, 'DESPATCHADVICE'); }

  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const ubl = buildInvoiceUbl(doc, { withExtensions: true });
    if (kind === 'EARSIV') {
      const xml = await this.call(this.urls.archive, 'ArchiveInvoiceExtendedRequest', '<ArchiveInvoiceExtendedContent><INVOICE_PROPERTIES><EARSIV_FLAG>Y</EARSIV_FLAG>'
        + '<EARSIV_PROPERTIES><EARSIV_TYPE>NORMAL</EARSIV_TYPE><EARSIV_EMAIL_FLAG>N</EARSIV_EMAIL_FLAG><SUB_STATUS>NEW</SUB_STATUS><XSLT_NAME>DEFAULT</XSLT_NAME></EARSIV_PROPERTIES>'
        + `<INVOICE_CONTENT>${zipBase64(`${doc.uuid}.xml`, withSendingType(ubl, doc.issuedAt))}</INVOICE_CONTENT></INVOICE_PROPERTIES></ArchiveInvoiceExtendedContent>`, { ns: NS_ARCHIVE, compressed: 'Y' });
      return { code: null, message: 'Kuyruğa alındı', documentNo: text(xml, 'INVOICE_ID') || null };
    }
    const xml = await this.call(this.cred.serviceUrl, 'SendInvoiceRequest', `<RECEIVER vkn="${esc(doc.receiver.taxId)}" alias="${esc(opts.alias ?? '')}"/><XSLT_NAME>DEFAULT</XSLT_NAME>`
      + `<INVOICE ID="${esc(doc.documentNo)}" UUID="${esc(doc.uuid.toUpperCase())}"><CONTENT>${zipBase64(`${doc.uuid}.xml`, ubl)}</CONTENT></INVOICE>`, { compressed: 'Y' });
    return { code: null, message: 'Kuyruğa alındı', documentNo: text(xml, 'INVOICE_ID') || null };
  }

  async sendDespatch(xml: string, alias: string | null, receiver: { taxId: string; name: string }): Promise<SendResult> {
    const to = alias ? { vkn: receiver.taxId, alias } : GIB_DESPATCH_BOX;
    const uuid = ublUuid(xml);
    const res = await this.call(this.cred.despatchUrl, 'SendDespatchAdviceRequest', `<RECEIVER vkn="${esc(to.vkn)}" alias="${esc(to.alias)}"/><XSLT_NAME>DEFAULT</XSLT_NAME>`
      + `<DESPATCHADVICE ID="${esc(ublDocNo(xml))}" UUID="${esc(uuid)}"><CONTENT>${zipBase64(`${uuid}.xml`, xml)}</CONTENT></DESPATCHADVICE>`, { compressed: 'Y' });
    return { code: null, message: 'Kuyruğa alındı', documentNo: text(res, 'DESPATCH_ID') || null };
  }

  /** ETTN'nin iki yazımıyla arar; bulunamazsa null */
  private async find<T>(uuid: string, fn: (uuid: string) => Promise<T | null>): Promise<T | null> {
    try {
      return await eitherCase(uuid, isMissing, fn);
    } catch (e) {
      if (e instanceof EInvoiceError && isMissing(e)) return null;
      throw e;
    }
  }
  private async must<T>(uuid: string, fn: (uuid: string) => Promise<T | null>): Promise<T> {
    const r = await this.find(uuid, fn);
    if (r === null) throw new EInvoiceError('Belge entegratörde bulunamadı', 'NOT_FOUND');
    return r;
  }

  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    const r = await this.find<StatusResult>(uuid, async (id) => {
      if (kind === 'EARSIV') {
        const xml = await this.call(this.urls.archive, 'GetEArchiveInvoiceStatusRequest', `<UUID>${esc(id)}</UUID>`, { ns: NS_ARCHIVE });
        const code = text(xml, 'STATUS'), message = text(xml, 'STATUS_DESC');
        return !code || /BULUNAMADI/i.test(message ?? '') ? null : { status: mapIzibizArchive(message ?? ''), code, message };
      }
      const xml = kind === 'EIRSALIYE'
        ? await this.call(this.cred.despatchUrl, 'GetDespatchAdviceStatusRequest', `<UUID>${esc(id)}</UUID>`)
        : await this.call(this.cred.serviceUrl, 'GetInvoiceStatusAllRequest', `<UUID>${esc(id)}</UUID>`);
      const s = blocks(xml, kind === 'EIRSALIYE' ? 'DESPATCHADVICE_STATUS' : 'INVOICE_STATUS')[0];
      const st = s && text(s, 'STATUS');
      return s && st ? { status: mapFlowStatus(st, text(s, 'GIB_STATUS_CODE')), code: text(s, 'STATUS_CODE') || null, message: text(s, 'STATUS_DESCRIPTION') || st } : null;
    });
    return r ?? { status: null, message: 'Belge entegratörde bulunamadı' };
  }

  private content(kind: DocKind, dir: 'IN' | 'OUT', uuid: string, what: 'PDF' | 'XML'): Promise<Buffer> {
    return this.must(uuid, async (id) => {
      let b64: string | null;
      if (kind === 'EARSIV') {
        // Belge okuma işlemi (ArchiveInvoiceRead) PDF'te hata verebiliyor; liste işlemi içerikle birlikte döner
        b64 = text(await this.call(this.urls.archive, 'GetEArchiveInvoiceListRequest', `<LIMIT>1</LIMIT><UUID>${esc(id)}</UUID><HEADER_ONLY>N</HEADER_ONLY>`
          + `<CONTENT_TYPE>${what}</CONTENT_TYPE><READ_INCLUDED>Y</READ_INCLUDED>`, { ns: NS_ARCHIVE }), 'CONTENT');
      } else if (kind === 'EIRSALIYE') {
        b64 = text(await this.call(this.cred.despatchUrl, 'GetDespatchAdviceRequest', `<SEARCH_KEY><LIMIT>1</LIMIT><UUID>${esc(id)}</UUID><READ_INCLUDED>true</READ_INCLUDED>`
          + `<DIRECTION>${dir}</DIRECTION><CONTENT_TYPE>${what}</CONTENT_TYPE></SEARCH_KEY><HEADER_ONLY>N</HEADER_ONLY>`), 'CONTENT');
      } else {
        b64 = text(await this.call(this.cred.serviceUrl, 'GetInvoiceWithTypeRequest', `<INVOICE_SEARCH_KEY><LIMIT>1</LIMIT><UUID>${esc(id)}</UUID><TYPE>${what}</TYPE>`
          + `<READ_INCLUDED>true</READ_INCLUDED><DIRECTION>${dir}</DIRECTION></INVOICE_SEARCH_KEY><HEADER_ONLY>N</HEADER_ONLY>`), 'CONTENT');
      }
      return b64 ? decodeContent(b64, what) : null;
    });
  }
  pdf(kind: DocKind, uuid: string) { return this.content(kind, 'OUT', uuid, 'PDF'); }
  xml(kind: DocKind, uuid: string) { return this.content(kind, 'OUT', uuid, 'XML'); }
  incomingPdf(uuid: string) { return this.content('EFATURA', 'IN', uuid, 'PDF'); }
  incomingXml(uuid: string) { return this.content('EFATURA', 'IN', uuid, 'XML'); }
  incomingDespatchPdf(uuid: string) { return this.content('EIRSALIYE', 'IN', uuid, 'PDF'); }
  incomingDespatchXml(uuid: string) { return this.content('EIRSALIYE', 'IN', uuid, 'XML'); }

  private async listInvoices(dir: 'IN' | 'OUT', start: string, end: string): Promise<string[]> {
    const xml = await this.call(this.cred.serviceUrl, 'GetInvoiceRequest', `<INVOICE_SEARCH_KEY><LIMIT>100</LIMIT><DATE_TYPE>ISSUE</DATE_TYPE><START_DATE>${start}</START_DATE><END_DATE>${end}</END_DATE>`
      + `<READ_INCLUDED>true</READ_INCLUDED><DIRECTION>${dir}</DIRECTION></INVOICE_SEARCH_KEY><HEADER_ONLY>Y</HEADER_ONLY>`);
    return blocks(xml, 'INVOICE');
  }
  private async listDespatches(dir: 'IN' | 'OUT', start: string, end: string): Promise<string[]> {
    const xml = await this.call(this.cred.despatchUrl, 'GetDespatchAdviceRequest', `<SEARCH_KEY><LIMIT>100</LIMIT><START_DATE>${start}</START_DATE><END_DATE>${end}</END_DATE>`
      + `<READ_INCLUDED>true</READ_INCLUDED><DIRECTION>${dir}</DIRECTION><DATE_TYPE>ISSUE</DATE_TYPE></SEARCH_KEY><HEADER_ONLY>Y</HEADER_ONLY>`);
    return blocks(xml, 'DESPATCHADVICE');
  }

  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    const rows = await splitRange(trDay(start), trDay(end), 100, (a, b) => this.listInvoices('IN', a, b));
    return rows.map(parseIzibizInvoice).filter((x): x is IncomingInvoice => !!x);
  }
  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    const rows = await splitRange(trDay(start), trDay(end), 100, (a, b) => this.listDespatches('IN', a, b));
    return rows.map(parseIzibizDespatch).filter((x): x is IncomingDespatch => !!x);
  }

  async lastDocNo(kind: DocKind, prefix: string, now = new Date()): Promise<string | null> {
    if (kind === 'EARSIV') {
      const xml = await this.call(this.urls.archive, 'GetEArchiveInvoiceListRequest', `<LIMIT>100</LIMIT><START_DATE>${prefix.slice(-4)}-01-01T00:00:00</START_DATE><END_DATE>${prefix.slice(-4)}-12-31T23:59:59</END_DATE>`
        + `<PREFIX>${esc(prefix.slice(0, 3))}</PREFIX><HEADER_ONLY>Y</HEADER_ONLY><READ_INCLUDED>Y</READ_INCLUDED>`, { ns: NS_ARCHIVE });
      return maxDocNo(blocks(xml, 'INVOICE_ID').map((b) => (text(b, 'INVOICE_ID') ?? '').toUpperCase()), prefix);
    }
    const tag = kind === 'EIRSALIYE' ? 'DESPATCHADVICE' : 'INVOICE';
    return newestBackwards(prefix, now, async (a, b, budget) => {
      const rows = await splitRange(a, b, 100, (x, y) => (kind === 'EIRSALIYE' ? this.listDespatches('OUT', x, y) : this.listInvoices('OUT', x, y)), budget);
      return maxDocNo(rows.map((x) => (attrs(x, tag)?.ID ?? '').toUpperCase()), prefix);
    });
  }

  async cancelArchive(_documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    await this.must(uuid, (id) => this.call(this.urls.archive, 'CancelEArchiveInvoiceRequest', `<CancelEArsivInvoiceContent><FATURA_UUID>${esc(id)}</FATURA_UUID><IPTAL_NOTU>Satış iptal edildi</IPTAL_NOTU></CancelEArsivInvoiceContent>`, { ns: NS_ARCHIVE }));
  }
  async respond(uuid: string, accept: boolean, note?: string) {
    await this.must(uuid, (id) => this.call(this.cred.serviceUrl, 'SendInvoiceResponseWithServerSignRequest', `<STATUS>${accept ? 'KABUL' : 'RED'}</STATUS><INVOICE UUID="${esc(id)}"/><DESCRIPTION>${esc(note || (accept ? 'Kabul edildi' : 'Reddedildi'))}</DESCRIPTION>`));
  }
  async respondDespatch(uuid: string, accept: boolean, note?: string) {
    // İrsaliye numarası zorunlu; belgenin kendisinden okunur
    const no = ublDocNo((await this.incomingDespatchXml(uuid)).toString('utf8'));
    await this.must(uuid, (id) => this.call(this.cred.despatchUrl, 'SendDespatchResponseRequest', `<DESPATCHADVICE ID="${esc(no)}" UUID="${esc(id)}"/><STATUS>${accept ? 'KABUL' : 'RED'}</STATUS><DESCRIPTION>${esc(note || (accept ? 'Kabul edildi' : 'Reddedildi'))}</DESCRIPTION>`));
  }
}

/** e-Arşiv durumu açıklamadan okunur (kod listesi yayınlanmıyor) */
export function mapIzibizArchive(desc: string): string | null {
  const s = desc.toLocaleUpperCase('tr-TR');
  if (/TASLAK/.test(s)) return null;
  if (/İPTAL|IPTAL/.test(s)) return 'CANCELLED';
  if (/HATA|BAŞARISIZ/.test(s)) return 'ERROR';
  return 'SENT';
}
