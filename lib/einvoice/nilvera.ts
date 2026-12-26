// Nilvera bağdaştırıcısı (REST, https://developer.nilvera.com): kök adres altında /general, /einvoice, /earchive,
// /edespatch. Kimlik: Authorization: Bearer <API anahtarı>. Belgeler UBL-TR dosyası olarak yüklenir.
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import { maxDocNo } from './digitalplanet';
import { GIB_DESPATCH_BOX, gibError, pickAlias, trCurrency, trDate } from './soap';
import { RestClient, xmlFile } from './rest';

export type RestCred = { password: string; serviceUrl: string; despatchUrl: string };
type Page = { TotalPages?: number; Content?: any[] | null };

const box = (kind: DocKind) => (kind === 'EFATURA' ? '/einvoice/Sale' : kind === 'EARSIV' ? '/earchive/Invoices' : '/edespatch/Sale');

/** Nilvera durum yanıtı → bizim durumumuz */
export function mapNilveraStatus(kind: DocKind, j: any): StatusResult {
  if (kind === 'EARSIV') {
    if (j?.CancelStatus) return { status: 'CANCELLED', message: 'İptal edildi' };
    const c = j?.StatusCode;
    return { status: c === 'error' ? 'ERROR' : c === 'succeed' || c === 'waiting' ? 'SENT' : null, code: null, message: j?.StatusDetail || (c === 'waiting' ? 'İşleniyor' : null) };
  }
  const st = (kind === 'EIRSALIYE' ? j?.DespatchStatus : j?.InvoiceStatus) ?? {};
  const answer = j?.Answer?.AnswerCode, gib = j?.EnvelopeInfo?.GIBCode;
  const code = gib ? String(gib) : null;
  const text = [st.Description, st.DetailDescription].filter(Boolean).join(': ') || j?.EnvelopeInfo?.GIBDescription || null;
  if (answer === 'rejected' || answer === 'rejectAll') return { status: 'REJECTED', code, message: j.Answer.AnswerNote ? `Reddedildi: ${j.Answer.AnswerNote}` : 'Reddedildi' };
  if (answer === 'approved' || answer === 'acceptAll' || answer === 'documentAnswered') return { status: 'ACCEPTED', code, message: answer === 'documentAnswered' ? 'Alıcı yanıtladı' : 'Kabul edildi' };
  if (st.Code === 'error' || gibError(code)) return { status: 'ERROR', code, message: text };
  return { status: st.Code === 'waiting' || st.Code === 'succeed' ? 'SENT' : null, code, message: text };
}

export class NilveraProvider implements EInvoiceProvider {
  private api: RestClient;
  private despatch: RestClient;
  constructor(cred: RestCred) {
    this.api = new RestClient(cred.serviceUrl, cred.password);
    this.despatch = new RestClient(cred.despatchUrl, cred.password);
  }
  private client(kind: DocKind) { return kind === 'EIRSALIYE' ? this.despatch : this.api; }

  async ping() { await this.api.json('GET', '/general/Company'); }

  private async user(client: RestClient, taxId: string, type: 'Invoice' | 'DespatchAdvice'): Promise<UserCheck> {
    const r = await client.orNull(client.json<any>('GET', `/general/GlobalCompany/Check/TaxNumber/${encodeURIComponent(taxId)}`, { query: { globalUserType: type } }));
    const rows = (Array.isArray(r) ? r : []).filter((x) => typeof x?.Name === 'string' && x.Name);
    return { isUser: rows.length > 0, alias: pickAlias(rows.map((x) => x.Name)), title: rows[0]?.Title ?? null };
  }
  checkUser(taxId: string) { return this.user(this.api, taxId, 'Invoice'); }
  despatchCheckUser(taxId: string) { return this.user(this.despatch, taxId, 'DespatchAdvice'); }

  private async upload(client: RestClient, path: string, name: string, xml: string, alias?: string | null) {
    const form = new FormData();
    form.append('file', xmlFile(xml), `${name}.xml`);
    return client.json<any>('POST', path, { form, query: { Alias: alias || undefined } });
  }
  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const archive = kind === 'EARSIV';
    const r = await this.upload(this.api, archive ? '/earchive/Send/Xml' : '/einvoice/Send/Xml', doc.documentNo, buildInvoiceUbl(doc, { withExtensions: true }), archive ? null : opts.alias);
    return { code: null, message: 'Kuyruğa alındı', documentNo: r?.InvoiceNumber || null };
  }
  async sendDespatch(xml: string, alias: string | null): Promise<SendResult> {
    const r = await this.upload(this.despatch, '/edespatch/Send/Xml', 'irsaliye', xml, alias || GIB_DESPATCH_BOX.alias);
    return { code: null, message: 'Kuyruğa alındı', documentNo: r?.DespatchNumber || null };
  }

  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    const c = this.client(kind);
    const j = await c.orNull(c.json('GET', `${box(kind)}/${encodeURIComponent(uuid)}/Status`));
    return j ? mapNilveraStatus(kind, j) : { status: null, message: 'Belge entegratörde bulunamadı' };
  }
  pdf(kind: DocKind, uuid: string) { return this.client(kind).file(`${box(kind)}/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  xml(kind: DocKind, uuid: string) { return this.client(kind).file(`${box(kind)}/${encodeURIComponent(uuid)}/xml`, 'XML'); }

  // Ön ekle arama; sıralama belgelenmediğinden ilk ve son sayfa okunur (en yeni belge ikisinden birindedir)
  async lastDocNo(kind: DocKind, prefix: string): Promise<string | null> {
    const get = (page: number) => this.client(kind).json<Page>('GET', box(kind), { query: { Search: prefix, Page: page, PageSize: 100 } });
    const first = await get(1);
    const last = Number(first?.TotalPages ?? 1);
    const rows = [...(first?.Content ?? []), ...(last > 1 ? (await get(last))?.Content ?? [] : [])];
    return maxDocNo(rows.map((x) => String((kind === 'EIRSALIYE' ? x?.DespatchNumber : x?.InvoiceNumber) ?? '').toUpperCase()), prefix);
  }

  async cancelArchive(_documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    await this.api.json('PUT', `/earchive/Invoices/${encodeURIComponent(uuid)}/Cancel`);
  }

  private async inbox(client: RestClient, path: string, start: Date, end: Date): Promise<any[]> {
    const rows: any[] = [];
    for (let page = 1; page <= 50; page++) {
      const r = await client.json<Page>('GET', path, { query: { StartDate: start.toISOString(), EndDate: end.toISOString(), DateFilterType: 'IssueDate', Page: page, PageSize: 100 } });
      rows.push(...(r?.Content ?? []));
      if (page >= Number(r?.TotalPages ?? 0)) break;
    }
    return rows;
  }
  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    return (await this.inbox(this.api, '/einvoice/Purchase', start, end)).filter((x) => x?.UUID && x?.InvoiceNumber).map((x) => ({
      uuid: String(x.UUID).toLowerCase(), documentNo: x.InvoiceNumber, issueDate: trDate(x.IssueDate), senderTaxId: x.SenderTaxNumber ?? null,
      senderName: x.SenderName ?? null, currency: trCurrency(x.CurrencyCode), payable: Number(x.PayableAmount) || 0, taxTotal: Number(x.TaxTotalAmount) || 0,
      profile: x.InvoiceProfile ?? null, typeCode: x.InvoiceType ?? null,
    }));
  }
  incomingPdf(uuid: string) { return this.api.file(`/einvoice/Purchase/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  incomingXml(uuid: string) { return this.api.file(`/einvoice/Purchase/${encodeURIComponent(uuid)}/xml`, 'XML'); }
  async respond(uuid: string, accept: boolean, note?: string) {
    await this.api.json('POST', '/einvoice/Purchase/SendAnswer', { json: { UUID: uuid, AnswerCode: accept ? 'approved' : 'rejected', ...(accept ? {} : { RejectNote: note || 'Reddedildi' }) } });
  }

  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    return (await this.inbox(this.despatch, '/edespatch/Purchase', start, end)).filter((x) => x?.UUID && x?.DespatchNumber).map((x) => ({
      uuid: String(x.UUID).toLowerCase(), documentNo: x.DespatchNumber, issueDate: trDate(x.IssueDate), senderTaxId: x.SenderTaxNumber ?? null,
      senderName: x.SenderName ?? null, currency: trCurrency(x.CurrencyCode), total: Number(x.TotalAmount) || 0, profile: x.DespatchProfile ?? null, typeCode: x.DespatchType ?? 'SEVK',
    }));
  }
  incomingDespatchPdf(uuid: string) { return this.despatch.file(`/edespatch/Purchase/${encodeURIComponent(uuid)}/pdf`, 'PDF'); }
  incomingDespatchXml(uuid: string) { return this.despatch.file(`/edespatch/Purchase/${encodeURIComponent(uuid)}/xml`, 'XML'); }
  async respondDespatch(uuid: string, accept: boolean, note?: string) {
    await this.despatch.json('POST', '/edespatch/Purchase/SendAnswer', {
      json: { DespatchUUID: uuid, AcceptAll: accept, RejectAll: !accept, DeliveryDateTime: new Date().toISOString(), Notes: note ? [note] : accept ? [] : ['İrsaliye reddedildi'] },
    });
  }
}
