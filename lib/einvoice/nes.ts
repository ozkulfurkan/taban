// NES Bilgi bağdaştırıcısı (REST, https://developertest.nes.com.tr): /einvoice/v1, /earchive/v1, /edespatch/v1.
// Kimlik: Authorization: Bearer <API anahtarı>. Belgeler UBL-TR dosyası olarak yüklenir; gönderici etiketi zorunludur.
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import { maxDocNo } from './digitalplanet';
import { GIB_DESPATCH_BOX, gibError, pickAlias, portalOnly, supplierTaxId, trCurrency, trDate, trDay } from './soap';
import { RestClient, xmlFile } from './rest';
import type { RestCred } from './nilvera';

const root = (kind: DocKind) => (kind === 'EFATURA' ? '/einvoice/v1' : kind === 'EARSIV' ? '/earchive/v1' : '/edespatch/v1');
const box = (kind: DocKind) => `${root(kind)}/${kind === 'EFATURA' ? 'outgoing/invoices' : kind === 'EARSIV' ? 'invoices' : 'outgoing/despatches'}`;
const partyName = (p: any): string | null => p?.partyName || [p?.firstName, p?.familyName].filter(Boolean).join(' ') || null;

/** NES belge ayrıntısı → bizim durumumuz */
export function mapNesStatus(kind: DocKind, j: any): StatusResult {
  if (kind === 'EARSIV') {
    if (j?.isCanceled) return { status: 'CANCELLED', message: 'İptal edildi' };
    const s: string = j?.archiveDocumentStatus ?? '';
    if (!s || s === 'None') return { status: null };
    return /Error|DoesNotExist/.test(s) ? { status: 'ERROR', message: j.errorDescription || s } : { status: 'SENT', message: s === 'Signed' ? 'İmzalandı' : 'İşleniyor' };
  }
  const env = j?.outgoingEnvelope ?? {}, code = env.code ? String(env.code) : null;
  // e-İrsaliyede yalnız "yanıtlandı" bilgisi gelir (None | Waiting | Answered); kabul / red ayrımı portaldadır
  const answer = (kind === 'EIRSALIYE' ? j?.despatchAnswer : j?.documentAnswer) ?? '';
  const note = j?.incomingAnswer?.answerNote;
  if (answer === 'Rejected') return { status: 'REJECTED', code, message: note ? `Reddedildi: ${note}` : 'Reddedildi' };
  if (answer === 'Accepted') return { status: 'ACCEPTED', code, message: 'Kabul edildi' };
  const o: string = j?.outgoingStatus ?? '';
  if (j?.recordStatus === 'Error' || /Error|CouldNot|NotFound/.test(o) || gibError(code)) return { status: 'ERROR', code, message: j?.errorDescription || env.description || o || 'Hata' };
  if (answer === 'Answered') return { status: 'SENT', code, message: 'Alıcı yanıtladı; ayrıntı NES portalında' };
  if (!o && !j?.recordStatus) return { status: null, code };
  return { status: 'SENT', code, message: env.description || (o === 'EnvelopeHasBeenTransferredToReceiverSuccessfully' ? 'Alıcıya ulaştı' : 'İşleniyor') };
}

export class NesProvider implements EInvoiceProvider {
  private api: RestClient;
  private despatch: RestClient;
  constructor(cred: RestCred) {
    this.api = new RestClient(cred.serviceUrl, cred.password);
    this.despatch = new RestClient(cred.despatchUrl, cred.password);
  }
  private client(kind: DocKind) { return kind === 'EIRSALIYE' ? this.despatch : this.api; }

  async ping() { await this.api.json('GET', box('EFATURA'), { query: { sort: 'CreatedAt desc', page: 1, pageSize: 1 } }); }

  private async user(kind: DocKind, taxId: string, type: 'Pk' | 'Gb'): Promise<UserCheck> {
    const c = this.client(kind);
    const r = await c.orNull(c.json<any>('GET', `${root(kind)}/users/${encodeURIComponent(taxId)}/${type}`));
    const list = (Array.isArray(r?.aliases) ? r.aliases : []).map((a: any) => a?.alias).filter((a: any) => typeof a === 'string' && a);
    return { isUser: list.length > 0, alias: pickAlias(list), title: r?.title ?? null };
  }
  checkUser(taxId: string) { return this.user('EFATURA', taxId, 'Pk'); }
  despatchCheckUser(taxId: string) { return this.user('EIRSALIYE', taxId, 'Pk'); }

  private async upload(kind: DocKind, name: string, xml: string, senderTaxId: string, alias?: string | null) {
    const form = new FormData();
    form.append('File', xmlFile(xml), `${name}.xml`);
    form.append('IsDirectSend', 'true');
    form.append('PreviewType', 'None');
    form.append('SourceApp', 'SoleCost');
    form.append('AutoSaveCompany', 'false');
    if (kind !== 'EARSIV') {
      const sender = (await this.user(kind, senderTaxId, 'Gb')).alias;
      if (!sender) throw new EInvoiceError(`Firmanızın ${kind === 'EFATURA' ? 'e-Fatura' : 'e-İrsaliye'} gönderici etiketi NES'te bulunamadı`, 'NO_SENDER_ALIAS');
      form.append('SenderAlias', sender);
      if (alias) form.append('ReceiverAlias', alias);
    }
    return this.client(kind).json<any>('POST', `${root(kind)}/uploads/document`, { form });
  }
  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const r = await this.upload(kind, doc.documentNo, buildInvoiceUbl(doc, { withExtensions: true }), doc.sender.taxId, opts.alias);
    return { code: null, message: 'Kuyruğa alındı', documentNo: r?.documentNumber || null };
  }
  async sendDespatch(xml: string, alias: string | null): Promise<SendResult> {
    const r = await this.upload('EIRSALIYE', 'irsaliye', xml, supplierTaxId(xml), alias || GIB_DESPATCH_BOX.alias);
    return { code: null, message: 'Kuyruğa alındı', documentNo: r?.documentNumber || null };
  }

  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    const c = this.client(kind);
    const j = await c.orNull(c.json('GET', `${box(kind)}/${encodeURIComponent(uuid)}`));
    return j ? mapNesStatus(kind, j) : { status: null, message: 'Belge entegratörde bulunamadı' };
  }
  pdf(kind: DocKind, uuid: string) { return this.client(kind).file(`${box(kind)}/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  xml(kind: DocKind, uuid: string) { return this.client(kind).file(`${box(kind)}/${encodeURIComponent(uuid)}/xml`, 'XML'); }

  private async list(kind: DocKind, path: string, start: string, end: string, maxPages: number): Promise<any[]> {
    const rows: any[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const r = await this.client(kind).json<any>('GET', path, { query: { sort: 'CreatedAt desc', page, pageSize: 100, startDate: start, endDate: end } });
      const data = Array.isArray(r?.data) ? r.data : [];
      rows.push(...data);
      if (!data.length || rows.length >= Number(r?.totalCount ?? 0)) break;
    }
    return rows;
  }
  // En yeni belgeler önce gelir; aynı yılda birden çok seri kullanılabildiğinden birkaç sayfa bakılır
  async lastDocNo(kind: DocKind, prefix: string): Promise<string | null> {
    const year = prefix.slice(-4);
    const rows = await this.list(kind, box(kind), `${year}-01-01`, `${year}-12-31`, 3);
    return maxDocNo(rows.map((x) => String(x?.documentNumber ?? '').toUpperCase()), prefix);
  }

  async cancelArchive(_documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    await this.api.json('POST', '/earchive/v1/invoices/cancel', { json: { uuids: [uuid] } });
  }

  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    return (await this.list('EFATURA', '/einvoice/v1/incoming/invoices', trDay(start), trDay(end), 50)).filter((x) => x?.id && x?.documentNumber).map((x) => ({
      uuid: String(x.id).toLowerCase(), documentNo: x.documentNumber, issueDate: trDate(x.issueDate), senderTaxId: x.accountingSupplierParty?.partyIdentification ?? null,
      senderName: partyName(x.accountingSupplierParty), currency: trCurrency(x.documentCurrencyCode), payable: Number(x.payableAmount) || 0, taxTotal: nesTax(x),
      profile: x.profileId ?? null, typeCode: x.invoiceTypeCode ?? null,
    }));
  }
  incomingPdf(uuid: string) { return this.api.file(`/einvoice/v1/incoming/invoices/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  incomingXml(uuid: string) { return this.api.file(`/einvoice/v1/incoming/invoices/${encodeURIComponent(uuid)}/xml`, 'XML'); }
  async respond(uuid: string, accept: boolean, note?: string) {
    await this.api.json('POST', `/einvoice/v1/incoming/invoices/${encodeURIComponent(uuid)}/documentAnswer`, {
      json: { incomingInvoiceAnswerParameter: accept ? 'KABUL' : 'RED', answerNote: note || (accept ? 'Kabul edildi' : 'Reddedildi') },
    });
  }

  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    return (await this.list('EIRSALIYE', '/edespatch/v1/incoming/despatches', trDay(start), trDay(end), 50)).filter((x) => x?.id && x?.documentNumber).map((x) => ({
      uuid: String(x.id).toLowerCase(), documentNo: x.documentNumber, issueDate: trDate(x.issueDate), senderTaxId: x.despatchSupplierParty?.partyIdentification ?? null,
      senderName: partyName(x.despatchSupplierParty), currency: trCurrency(x.valueAmountCurrencyId), total: Number(x.valueAmount) || 0, profile: x.profileId ?? null,
      typeCode: x.despatchAdviceTypeCode ?? 'SEVK',
    }));
  }
  incomingDespatchPdf(uuid: string) { return this.despatch.file(`/edespatch/v1/incoming/despatches/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  incomingDespatchXml(uuid: string) { return this.despatch.file(`/edespatch/v1/incoming/despatches/${encodeURIComponent(uuid)}/xml`, 'XML'); }
  // Yanıt, firmanın kendi numarasıyla hazırladığı ReceiptAdvice belgesi ister; belge portalda düzenlenir
  async respondDespatch(): Promise<void> { throw portalOnly('NES', 'e-İrsaliye yanıtı'); }
}

/** Liste kaleminde vergi toplamı (taxes: [{taxTypeCode, percent, taxableAmount, taxAmount}]) */
export const nesTax = (x: any): number => (Array.isArray(x?.taxes) ? x.taxes : []).reduce((t: number, r: any) => t + (Number(r?.taxAmount) || 0), 0);
