// EDM Bilişim bağdaştırıcısı (SOAP 1.1, WCF, https://docs.edmbilisim.com.tr): e-Fatura / e-Arşiv EFaturaEDM.svc, e-İrsaliye
// EIrsaliyeEDM.svc. Yalnız kök eleman http://tempuri.org/ ad alanındadır, alt elemanlar ad alansızdır; SOAPAction "<İşlem>Request". Oturum: Login → SESSION_ID (servis başına).
// REQUEST_HEADER'da CHANNEL_NAME ve REASON zorunludur; hatalar SOAP Fault içinde ERROR_CODE / ERROR_SHORT_DES olarak gelir.
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import { maxDocNo } from './digitalplanet';
import { attrs, text } from './uyumsoft';
import { GIB_DESPATCH_BOX, blocks, cachedSession, decodeContent, dropSession, esc, mapFlowStatus, newestBackwards, num, pickAlias, portalOnly, soapPost, splitRange, supplierTaxId, trCurrency, trDate, trDay, ublDocNo, ublUuid } from './soap';
import type { SoapCred } from './izibiz';

const NS = 'http://tempuri.org/';
const SESSION_MS = 20 * 60_000;

export function parseEdmInvoice(x: string): IncomingInvoice | null {
  const a = attrs(x, 'INVOICE');
  if (!a?.UUID || !a.ID) return null;
  // HEADER/TAX_TOTAL: ilk TaxAmount toplam vergidir (UBL TaxTotalType)
  return {
    uuid: a.UUID.toLowerCase(), documentNo: a.ID, issueDate: trDate(text(x, 'ISSUE_DATE')), senderTaxId: text(x, 'SENDER'), senderName: text(x, 'SUPPLIER'),
    currency: trCurrency(attrs(x, 'PAYABLE_AMOUNT')?.currencyID), payable: num(text(x, 'PAYABLE_AMOUNT')), taxTotal: text(x, 'TaxAmount') ? num(text(x, 'TaxAmount')) : null,
    profile: text(x, 'PROFILEID'), typeCode: text(x, 'INVOICE_TYPE'),
  };
}
export function parseEdmDespatch(x: string): IncomingDespatch | null {
  const a = attrs(x, 'DESPATCH');
  if (!a?.UUID || !a.ID) return null;
  return {
    uuid: a.UUID.toLowerCase(), documentNo: a.ID, issueDate: trDate(text(x, 'ISSUE_DATE')), senderTaxId: text(x, 'SENDER'), senderName: text(x, 'SUPPLIER'),
    currency: trCurrency(attrs(x, 'DESPATCH_AMOUNT')?.currencyID), total: num(text(x, 'DESPATCH_AMOUNT')), profile: text(x, 'PROFILEID'), typeCode: text(x, 'DESPATCH_TYPE') || 'SEVK',
  };
}

export class EdmProvider implements EInvoiceProvider {
  constructor(private cred: SoapCred) {}

  private header(session: string) {
    const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 19);
    return `<REQUEST_HEADER><SESSION_ID>${esc(session)}</SESSION_ID><CLIENT_TXN_ID>${crypto.randomUUID()}</CLIENT_TXN_ID><ACTION_DATE>${now}</ACTION_DATE><REASON>SoleCost</REASON>`
      + '<APPLICATION_NAME>SoleCost</APPLICATION_NAME><HOSTNAME>SoleCost</HOSTNAME><CHANNEL_NAME>SoleCost</CHANNEL_NAME><COMPRESSED>N</COMPRESSED></REQUEST_HEADER>';
  }
  private key(url: string) { return `edm|${url}|${this.cred.username}|${this.cred.password}`; }

  private async post(url: string, op: string, body: string): Promise<string> {
    const r = await soapPost(url, `${op}Request`, `<w:${op}Request xmlns:w="${NS}">${body}</w:${op}Request>`);
    const fault = text(r.xml, 'faultstring');
    if (!fault && r.ok) return r.xml;
    const msg = [text(r.xml, 'ERROR_SHORT_DES'), text(r.xml, 'ERROR_LONG_DES')].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(': ') || fault || `HTTP ${r.status}`;
    if (/oturum|session/i.test(msg)) throw new EInvoiceError(`Entegratör hatası: ${msg}`, 'SESSION');
    throw new EInvoiceError(`Entegratör hatası: ${msg}`, text(r.xml, 'ERROR_CODE') || 'SOAP_FAULT');
  }
  private session(url: string) {
    return cachedSession(this.key(url), SESSION_MS, async () => {
      let xml: string;
      try {
        xml = await this.post(url, 'Login', `${this.header('0')}<USER_NAME>${esc(this.cred.username)}</USER_NAME><PASSWORD>${esc(this.cred.password)}</PASSWORD>`);
      } catch (e) {
        if (e instanceof EInvoiceError && e.code !== 'NETWORK') throw new EInvoiceError(e.message.replace('Entegratör hatası', 'Giriş başarısız'), 'AUTH');
        throw e;
      }
      const id = text(xml, 'SESSION_ID');
      if (!id || id === '-1') throw new EInvoiceError('Giriş başarısız: kullanıcı adı veya şifre hatalı', 'AUTH');
      return id;
    });
  }
  /** Oturumlu istek; oturum hatasında bir kez yeniden giriş yapılır (istek işlenmemiştir) */
  private async call(kind: DocKind, op: string, body: string): Promise<string> {
    const url = kind === 'EIRSALIYE' ? this.cred.despatchUrl : this.cred.serviceUrl;
    const run = async () => this.post(url, op, this.header(await this.session(url)) + body);
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof EInvoiceError) || e.code !== 'SESSION') throw e;
      dropSession(this.key(url));
      return run();
    }
  }

  async ping() { dropSession(this.key(this.cred.serviceUrl)); await this.session(this.cred.serviceUrl); }

  private async aliases(kind: DocKind, taxId: string, unit: 'PK' | 'GB'): Promise<UserCheck> {
    const xml = await this.call(kind, 'CheckUser', `<USER><IDENTIFIER>${esc(taxId)}</IDENTIFIER></USER>`);
    const rows = blocks(xml, 'USER').filter((u) => text(u, 'ALIAS') && (text(u, 'UNIT') || 'PK').toUpperCase() === unit && !removed(text(u, 'ALIAS_REMOVAL_TIME')));
    return { isUser: rows.length > 0, alias: pickAlias(rows.map((u) => text(u, 'ALIAS')!)), title: rows[0] ? text(rows[0], 'TITLE') : null };
  }
  checkUser(taxId: string) { return this.aliases('EFATURA', taxId, 'PK'); }
  despatchCheckUser(taxId: string) { return this.aliases('EIRSALIYE', taxId, 'PK'); }

  private async sender(kind: DocKind, taxId: string) {
    const alias = kind === 'EARSIV' ? null : (await this.aliases(kind, taxId, 'GB')).alias;
    return `<SENDER vkn="${esc(taxId)}"${alias ? ` alias="${esc(alias)}"` : ''}/>`;
  }
  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const content = Buffer.from(buildInvoiceUbl(doc, { withExtensions: true }), 'utf8').toString('base64');
    // e-Arşiv: HEADER/EARCHIVE; alıcı etiketi yazılmaz. Rapor tarihleri şemada zorunlu, EDM'in "değer yok" karşılığı 0001-01-01
    const header = kind === 'EARSIV'
      ? `<HEADER><SENDER>${esc(doc.sender.taxId)}</SENDER><RECEIVER>${esc(doc.receiver.taxId)}</RECEIVER><PROFILEID>EARSIVFATURA</PROFILEID><INTERNETSALES>false</INTERNETSALES><EARCHIVE>true</EARCHIVE>`
        + '<EARCHIVE_REPORT_SENDDATE>0001-01-01</EARCHIVE_REPORT_SENDDATE><CANCEL_EARCHIVE_REPORT_SENDDATE>0001-01-01</CANCEL_EARCHIVE_REPORT_SENDDATE><OTHER_ENTEGRATION>0</OTHER_ENTEGRATION></HEADER>'
      : '';
    const xml = await this.call(kind, 'SendInvoice', `${await this.sender(kind, doc.sender.taxId)}<RECEIVER vkn="${esc(doc.receiver.taxId)}"${kind === 'EFATURA' && opts.alias ? ` alias="${esc(opts.alias)}"` : ''}/>`
      + `<INVOICE TRXID="0" UUID="${esc(doc.uuid.toUpperCase())}" ID="${esc(doc.documentNo)}">${header}<CONTENT>${content}</CONTENT></INVOICE>`);
    return { code: null, message: 'Kuyruğa alındı', documentNo: attrs(xml, 'INVOICE')?.ID || null };
  }
  async sendDespatch(xml: string, alias: string | null, receiver: { taxId: string; name: string }): Promise<SendResult> {
    const to = alias ? { vkn: receiver.taxId, alias } : GIB_DESPATCH_BOX;
    const res = await this.call('EIRSALIYE', 'SendDespatch', `${await this.sender('EIRSALIYE', supplierTaxId(xml))}<RECEIVER vkn="${esc(to.vkn)}" alias="${esc(to.alias)}"/>`
      + `<DESPATCH TRXID="0" UUID="${esc(ublUuid(xml))}" ID="${esc(ublDocNo(xml))}"><CONTENT>${Buffer.from(xml, 'utf8').toString('base64')}</CONTENT></DESPATCH>`);
    return { code: null, message: 'Kuyruğa alındı', documentNo: attrs(res, 'DESPATCH')?.ID || null };
  }

  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    const d = kind === 'EIRSALIYE';
    const xml = await this.call(kind, d ? 'GetDespatchStatus' : 'GetInvoiceStatus', `<${d ? 'DESPATCH' : 'INVOICE'} TRXID="0" UUID="${esc(uuid)}"/>`);
    const s = blocks(xml, d ? 'DESPATCH_STATUS' : 'INVOICE_STATUS')[0];
    const st = s && text(s, 'STATUS');
    if (!s || !st) return { status: null, message: 'Belge entegratörde bulunamadı' };
    const gib = text(s, 'GIB_STATUS_CODE');
    const code = gib && gib !== '0' ? gib : null;
    if (kind === 'EARSIV' && text(s, 'EARCHIVE_CANCEL_REPORT_STATUS')) return { status: 'CANCELLED', code, message: text(s, 'EARCHIVE_CANCEL_REPORT_STATUS_DESC') || 'İptal edildi' };
    return { status: mapFlowStatus(st, code), code, message: text(s, 'STATUS_DESCRIPTION') || text(s, 'GIB_STATUS_DESCRIPTION') || st };
  }

  private async content(kind: DocKind, dir: 'IN' | 'OUT', uuid: string, what: 'PDF' | 'XML') {
    const t = kind === 'EIRSALIYE' ? 'DESPATCH' : 'INVOICE';
    const xml = await this.call(kind, kind === 'EIRSALIYE' ? 'GetDespatch' : 'GetInvoice', `<${t}_SEARCH_KEY><LIMIT>1</LIMIT><UUID>${esc(uuid)}</UUID><DIRECTION>${dir}</DIRECTION></${t}_SEARCH_KEY>`
      + `<HEADER_ONLY>N</HEADER_ONLY><${t}_CONTENT_TYPE>${what}</${t}_CONTENT_TYPE>`);
    return decodeContent(text(xml, 'CONTENT'), what);
  }
  pdf(kind: DocKind, uuid: string) { return this.content(kind, 'OUT', uuid, 'PDF'); }
  xml(kind: DocKind, uuid: string) { return this.content(kind, 'OUT', uuid, 'XML'); }
  incomingPdf(uuid: string) { return this.content('EFATURA', 'IN', uuid, 'PDF'); }
  incomingXml(uuid: string) { return this.content('EFATURA', 'IN', uuid, 'XML'); }
  incomingDespatchPdf(uuid: string) { return this.content('EIRSALIYE', 'IN', uuid, 'PDF'); }
  incomingDespatchXml(uuid: string) { return this.content('EIRSALIYE', 'IN', uuid, 'XML'); }

  private async list(kind: DocKind, dir: 'IN' | 'OUT', start: string, end: string, budget?: { left: number }): Promise<string[]> {
    const t = kind === 'EIRSALIYE' ? 'DESPATCH' : 'INVOICE';
    return splitRange(start, end, 100, async (a, b) => blocks(await this.call(kind, kind === 'EIRSALIYE' ? 'GetDespatch' : 'GetInvoice',
      `<${t}_SEARCH_KEY><LIMIT>100</LIMIT><START_DATE>${a}</START_DATE><END_DATE>${b}</END_DATE><READ_INCLUDED>true</READ_INCLUDED><DIRECTION>${dir}</DIRECTION></${t}_SEARCH_KEY>`
      + `<HEADER_ONLY>Y</HEADER_ONLY><${t}_CONTENT_TYPE>XML</${t}_CONTENT_TYPE>`), t), budget);
  }
  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    return (await this.list('EFATURA', 'IN', trDay(start), trDay(end))).map(parseEdmInvoice).filter((x): x is IncomingInvoice => !!x);
  }
  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    return (await this.list('EIRSALIYE', 'IN', trDay(start), trDay(end))).map(parseEdmDespatch).filter((x): x is IncomingDespatch => !!x);
  }
  lastDocNo(kind: DocKind, prefix: string, now = new Date()): Promise<string | null> {
    const tag = kind === 'EIRSALIYE' ? 'DESPATCH' : 'INVOICE';
    return newestBackwards(prefix, now, async (a, b, budget) => maxDocNo((await this.list(kind, 'OUT', a, b, budget)).map((x) => (attrs(x, tag)?.ID ?? '').toUpperCase()), prefix));
  }

  async cancelArchive(documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    await this.call('EARSIV', 'CancelInvoice', `<INVOICE TRXID="0" UUID="${esc(uuid)}" ID="${esc(documentNo)}"/>`);
  }
  // Yanıt isteğindeki STATUS değerleri belgelenmemiş; yanlış resmi yanıt göndermemek için portala yönlendirilir
  async respond(): Promise<void> { throw portalOnly('EDM', 'e-Fatura yanıtı'); }
  async respondDespatch(): Promise<void> { throw portalOnly('EDM', 'e-İrsaliye yanıtı'); }
}

/** WCF boş tarihi 0001-01-01 yazar; geçmişte kaldırılmış etiket kullanılmaz */
function removed(v: string | null) {
  const d = v ? new Date(v) : null;
  return !!d && !isNaN(d.getTime()) && d.getUTCFullYear() > 1901 && d.getTime() < Date.now();
}
