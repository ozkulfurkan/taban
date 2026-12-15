// Uyumsoft bağdaştırıcısı: e-Fatura / e-Arşiv (Services/Integration) ve e-İrsaliye (Services/DespatchIntegration).
// WSDL: SOAP 1.1, ad alanı http://tempuri.org/, SOAPAction http://tempuri.org/<Arayüz>/<İşlem>. Kimlik: HTTPS üzerinden
// WS-Security UsernameToken (düz şifre) + Timestamp. Faturalar UBL-TR olarak satır içi gönderilir (invoice-ubl.ts).
// Sonuç elemanları IsSucceded / Message özniteliği taşır; belge kimliği (Id) ETTN'dir (UUID), Number belge numarası.
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { UBL_NS, invoiceUblContent } from './invoice-ubl';
import { maxDocNo } from './digitalplanet';

export type UyumsoftCred = { username: string; password: string; serviceUrl: string; despatchUrl: string };

const TNS = 'http://tempuri.org/';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const iso = (d: Date) => d.toISOString().slice(0, 19);
/** Uyumsoft sorgularında "filtre yok" tarihi (zorunlu alan; DateTime.MinValue) */
const NONE = '0001-01-01T00:00:00';
/** İrsaliye sorgusunun zorunlu tarih aralıkları; verilmeyen aralık filtrelenmez */
function despatchDates(r: { create?: [string, string] }) {
  const [cs, ce] = r.create ?? [NONE, NONE];
  return `<ExecutionStartDate>${NONE}</ExecutionStartDate><ExecutionEndDate>${NONE}</ExecutionEndDate>`
    + `<ActualDespatchStartDate>${NONE}</ActualDespatchStartDate><ActualDespatchEndDate>${NONE}</ActualDespatchEndDate>`
    + `<CreateStartDate>${cs}</CreateStartDate><CreateEndDate>${ce}</CreateEndDate>`;
}
/** Liste yanıtındaki <Tag>değer</Tag> metinleri (büyük harf) */
export function listValues(xml: string, tag: string) {
  return Array.from(xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}>([^<]+)</`, 'g')), (m) => unesc(m[1]).toUpperCase());
}

/** SOAP zarfı: WS-Security başlığı + gövde (gövde hazır XML) */
export function uyumEnvelope(username: string, password: string, body: string, now = new Date()) {
  const created = now.toISOString();
  const expires = new Date(now.getTime() + 5 * 60_000).toISOString();
  return '<?xml version="1.0" encoding="utf-8"?>'
    + '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:u="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">'
    + '<s:Header><o:Security s:mustUnderstand="1" xmlns:o="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">'
    + `<u:Timestamp u:Id="_0"><u:Created>${created}</u:Created><u:Expires>${expires}</u:Expires></u:Timestamp>`
    + `<o:UsernameToken u:Id="uuid-1"><o:Username>${esc(username)}</o:Username>`
    + `<o:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${esc(password)}</o:Password>`
    + '</o:UsernameToken></o:Security></s:Header>'
    + `<s:Body>${body}</s:Body></s:Envelope>`;
}

/** Elemanın öznitelikleri (ilk eşleşme) */
export function attrs(xml: string, tag: string): Record<string, string> | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}(\\s[^>]*?)?/?>`));
  if (!m) return null;
  return parseAttrs(m[1]);
}

function parseAttrs(src: string | undefined) {
  const out: Record<string, string> = {};
  Array.from((src || '').matchAll(/([\w:]+)="([^"]*)"/g), (a) => { out[a[1]] = unesc(a[2]); });
  return out;
}

/** Elemanın tüm eşleşmelerinin öznitelikleri */
export function allAttrs(xml: string, tag: string): Record<string, string>[] {
  return Array.from(xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(\\s[^>]*?)?/?>`, 'g')), (m) => parseAttrs(m[1]));
}

/** İlk <Tag>metin</Tag> */
export function text(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`));
  return m ? unesc(m[1]).trim() : null;
}

/** <İşlemResult IsSucceded="false" Message="…"> → EInvoiceError */
export function checkResult(xml: string, op: string) {
  const r = attrs(xml, `${op}Result`);
  if (!r) throw new EInvoiceError(`Entegratör yanıtı okunamadı (${op})`, 'BAD_RESPONSE');
  if (r.IsSucceded !== 'true') {
    const msg = r.Message || 'İşlem başarısız';
    throw new EInvoiceError(/yetki|authentication|unauthori|kullanıcı adı|şifre/i.test(msg) ? `Giriş başarısız: ${msg}` : msg, /yetki|authentication|unauthori/i.test(msg) ? 'AUTH' : 'UYUMSOFT');
  }
  return r;
}

/** Uyumsoft fatura durumu → bizim durumumuz */
export function mapInvoiceStatus(status: string): string | null {
  switch (status) {
    case 'Queued': case 'Processing': case 'SentToGib': case 'WaitingForAprovement': return 'SENT';
    case 'Approved': return 'ACCEPTED';
    case 'Declined': case 'Return': return 'REJECTED';
    case 'Canceled': case 'EArchivedCanceled': return 'CANCELLED';
    case 'Error': return 'ERROR';
    default: return null;
  }
}
const INVOICE_STATUS_TR: Record<string, string> = {
  Draft: 'Taslak', Queued: 'Kuyrukta', Processing: 'İşleniyor', SentToGib: "GİB'e gönderildi", Approved: 'Onaylandı',
  WaitingForAprovement: 'Alıcı yanıtı bekleniyor', Declined: 'Reddedildi', Return: 'İade edildi', Canceled: 'İptal edildi',
  EArchivedCanceled: 'e-Arşiv iptal edildi', Error: 'Hata', NotSend: 'Gönderilmedi', NotPrepared: 'Hazırlanmadı',
};

const DESPATCH_STATUS_TR: Record<string, string> = {
  Draft: 'Taslak', Queued: 'Kuyrukta', Processing: 'İşleniyor', SentToGib: "GİB'e gönderildi", Approved: 'Kabul edildi',
  PartialApproved: 'Kısmen kabul edildi', WaitingForApprovement: 'Alıcı yanıtı bekleniyor', Canceled: 'İptal edildi', Deleted: 'Silindi', Error: 'Hata',
};

/** Uyumsoft irsaliye durumu → bizim durumumuz */
export function mapDespatchStatusEnum(status: string): string | null {
  switch (status) {
    case 'Queued': case 'Processing': case 'SentToGib': case 'WaitingForApprovement': return 'SENT';
    case 'Approved': case 'PartialApproved': return 'ACCEPTED';
    case 'Canceled': case 'Deleted': return 'CANCELLED';
    case 'Error': return 'ERROR';
    default: return null;
  }
}

/** Belge numarası taşıyabilen fatura durumları (son numara sorgusu) */
const NUMBERED_STATUSES = ['Queued', 'Processing', 'SentToGib', 'Approved', 'WaitingForAprovement', 'Declined', 'Return', 'Canceled', 'EArchivedCanceled', 'Error'];

/** UBL kök elemanından XML bildirimini ve boş UBLExtensions'ı atar (SOAP gövdesine gömmek için) */
export function embedUbl(xml: string) {
  return xml.replace(/^<\?xml[^>]*\?>/, '').replace(/<ext:UBLExtensions>[\s\S]*?<\/ext:UBLExtensions>/, '');
}

export class UyumsoftProvider implements EInvoiceProvider {
  constructor(private cred: UyumsoftCred) {}

  private async call(op: string, body: string, despatch = false): Promise<string> {
    const url = despatch ? this.cred.despatchUrl : this.cred.serviceUrl;
    const iface = despatch ? 'IDespatchIntegration' : 'IIntegration';
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${TNS}${iface}/${op}"` },
        body: uyumEnvelope(this.cred.username, this.cred.password, body),
        signal: AbortSignal.timeout(45000),
      });
    } catch (e: any) {
      throw new EInvoiceError(`Entegratöre bağlanılamadı (${e?.name === 'TimeoutError' ? 'zaman aşımı' : 'ağ hatası'})`, 'NETWORK');
    }
    const xml = await res.text();
    const fault = text(xml, 'faultstring');
    if (fault || !res.ok) {
      const msg = fault || `HTTP ${res.status}`;
      // Yanlış kullanıcı adı / şifre WS-Security hatası olarak döner
      if (/security|authenticat|password|kimlik/i.test(msg)) throw new EInvoiceError('Giriş başarısız: kullanıcı adı veya şifre hatalı', 'AUTH');
      throw new EInvoiceError(`Entegratör hatası: ${msg}`, 'SOAP_FAULT');
    }
    checkResult(xml, op);
    return xml;
  }

  async ping() {
    await this.call('WhoAmI', `<WhoAmI xmlns="${TNS}"/>`);
  }

  /** Posta kutusu etiketleri: alıcı (pk) etiketi tercih edilir */
  private async aliases(taxId: string, despatch: boolean): Promise<UserCheck> {
    const xml = await this.call('GetUserAliasses', `<GetUserAliasses xmlns="${TNS}"><vknTckn>${esc(taxId)}</vknTckn></GetUserAliasses>`, despatch);
    const def = attrs(xml, 'Definition');
    const boxes = allAttrs(xml, despatch ? 'DespatchReceiverboxAliases' : 'ReceiverboxAliases').filter((a) => a.Enabled !== 'false' && a.Alias);
    if (!def || !boxes.length) return { isUser: false, alias: null, title: def?.Title ?? null };
    const pick = boxes.find((a) => /^urn:mail:/i.test(a.Alias) && /pk@/i.test(a.Alias)) ?? boxes.find((a) => /^urn:mail:/i.test(a.Alias)) ?? boxes[0];
    return { isUser: true, alias: pick.Alias, title: def.Title ?? null };
  }

  checkUser(taxId: string) { return this.aliases(taxId, false); }
  despatchCheckUser(taxId: string) { return this.aliases(taxId, true); }

  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const target = `<TargetCustomer VknTckn="${esc(doc.receiver.taxId)}"${opts.alias && kind === 'EFATURA' ? ` Alias="${esc(opts.alias)}"` : ''} Title="${esc(doc.receiver.name)}"/>`;
    const info = `<InvoiceInfo LocalDocumentId="${esc(doc.uuid)}">`
      + `<Invoice xmlns:cac="${UBL_NS.cac}" xmlns:cbc="${UBL_NS.cbc}">${invoiceUblContent(doc)}</Invoice>`
      + target
      + (kind === 'EARSIV' ? '<EArchiveInvoiceInfo DeliveryType="Electronic"/>' : '')
      + `<Scenario>${kind === 'EARSIV' ? 'eArchive' : 'eInvoice'}</Scenario>`
      + `<CreateDateUtc>${iso(new Date())}</CreateDateUtc>`
      + '</InvoiceInfo>';
    const xml = await this.call('SendInvoice', `<SendInvoice xmlns="${TNS}"><invoices>${info}</invoices></SendInvoice>`);
    const id = attrs(xml.replace(/<SendInvoiceResult[^>]*>/, ''), 'Value');
    return { code: null, message: attrs(xml, 'SendInvoiceResult')?.Message || 'Kuyruğa alındı', documentNo: id?.Number || null };
  }

  async status(kind: DocKind, uuid: string, _documentNo?: string): Promise<StatusResult> {
    if (kind === 'EIRSALIYE') {
      const xml = await this.call('QueryOutboxDespatchStatus', `<QueryOutboxDespatchStatus xmlns="${TNS}"><despatchIds><string>${esc(uuid)}</string></despatchIds></QueryOutboxDespatchStatus>`, true);
      const v = attrs(xml.replace(/<QueryOutboxDespatchStatusResult[^>]*>/, ''), 'Value');
      if (!v) return { status: null, message: 'Belge entegratörde bulunamadı' };
      const label = DESPATCH_STATUS_TR[v.StatusEnum] ?? v.StatusEnum;
      return { status: mapDespatchStatusEnum(v.StatusEnum), code: v.StatusCode ?? null, message: v.Message ? `${label}: ${v.Message}` : label };
    }
    const xml = await this.call('QueryOutboxInvoiceStatus', `<QueryOutboxInvoiceStatus xmlns="${TNS}"><invoiceIds><string>${esc(uuid)}</string></invoiceIds></QueryOutboxInvoiceStatus>`);
    const v = attrs(xml.replace(/<QueryOutboxInvoiceStatusResult[^>]*>/, ''), 'Value');
    if (!v) return { status: null, message: 'Belge entegratörde bulunamadı' };
    const label = INVOICE_STATUS_TR[v.Status] ?? v.Status;
    return { status: mapInvoiceStatus(v.Status), code: v.StatusCode ?? null, message: v.Message ? `${label}: ${v.Message}` : label };
  }

  private data(xml: string, what: string): Buffer {
    const b64 = text(xml, 'Data');
    if (!b64) throw new EInvoiceError(`Entegratör ${what} döndürmedi`, `NO_${what}`);
    return Buffer.from(b64.replace(/\s/g, ''), 'base64');
  }

  async pdf(kind: DocKind, uuid: string, _documentNo?: string): Promise<Buffer> {
    if (kind === 'EIRSALIYE') {
      return this.data(await this.call('GetOutboxDespatchPdf', `<GetOutboxDespatchPdf xmlns="${TNS}"><despatchId>${esc(uuid)}</despatchId></GetOutboxDespatchPdf>`, true), 'PDF');
    }
    return this.data(await this.call('GetOutboxInvoicePdf', `<GetOutboxInvoicePdf xmlns="${TNS}"><invoiceId>${esc(uuid)}</invoiceId></GetOutboxInvoicePdf>`), 'PDF');
  }

  async xml(kind: DocKind, uuid: string, _documentNo?: string): Promise<Buffer> {
    if (kind === 'EIRSALIYE') {
      const query = despatchDates({}) + `<DespatchIds>${esc(uuid)}</DespatchIds>` + `<ReceiptAdviceStartDate>${NONE}</ReceiptAdviceStartDate><ReceiptAdviceEndDate>${NONE}</ReceiptAdviceEndDate>`;
      return this.data(await this.call('GetOutboxDespatchesData', `<GetOutboxDespatchesData xmlns="${TNS}"><query PageIndex="0" PageSize="1" IsOnlyNewReceiptAdviceTaken="false">${query}</query></GetOutboxDespatchesData>`, true), 'XML');
    }
    return this.data(await this.call('GetOutboxInvoiceData', `<GetOutboxInvoiceData xmlns="${TNS}"><invoiceId>${esc(uuid)}</invoiceId></GetOutboxInvoiceData>`), 'XML');
  }

  // Son numara (G-36): bu yıl oluşturulan belgelerden en yeni sayfa, ön eke uyan en büyük numara. Fatura listesinde durum
  // filtresi zorunlu ve tek değer aldığından numara alan her durum ayrı sorgulanır.
  async lastDocNo(kind: DocKind, prefix: string): Promise<string | null> {
    const year = Number(prefix.slice(-4));
    // Türkiye saati yıl başı / sonu (UTC+3)
    const start = iso(new Date(Date.UTC(year, 0, 1) - 3 * 3600_000)), end = iso(new Date(Date.UTC(year + 1, 0, 1) - 3 * 3600_000 - 1000));
    if (kind === 'EIRSALIYE') {
      const xml = await this.call('GetOutboxDespatchList', `<GetOutboxDespatchList xmlns="${TNS}"><query PageIndex="0" PageSize="200" IsOnlyNewReceiptAdvice="false">`
        + despatchDates({ create: [start, end] }) + '<SortColumn>Id</SortColumn><SortMode>Descending</SortMode><IsArchived>false</IsArchived>'
        + `<ReceiptAdviceStartDate>${NONE}</ReceiptAdviceStartDate><ReceiptAdviceEndDate>${NONE}</ReceiptAdviceEndDate></query></GetOutboxDespatchList>`, true);
      return maxDocNo(listValues(xml, 'DespatchNumber'), prefix);
    }
    const scenario = kind === 'EARSIV' ? 'eArchive' : 'eInvoice';
    const found: string[] = [];
    for (const status of NUMBERED_STATUSES) {
      const xml = await this.call('GetOutboxInvoiceList', `<GetOutboxInvoiceList xmlns="${TNS}"><query PageIndex="0" PageSize="100">`
        + `<ExecutionStartDate>${NONE}</ExecutionStartDate><ExecutionEndDate>${NONE}</ExecutionEndDate><CreateStartDate>${start}</CreateStartDate><CreateEndDate>${end}</CreateEndDate>`
        + `<Status>${status}</Status><SortColumn>Id</SortColumn><SortMode>Descending</SortMode><IsArchived>false</IsArchived><IncludeTagList>false</IncludeTagList>`
        + `<Scenario>${scenario}</Scenario></query></GetOutboxInvoiceList>`);
      const no = maxDocNo(listValues(xml, 'InvoiceId'), prefix);
      if (no) found.push(no);
    }
    return maxDocNo(found, prefix);
  }

  async cancelArchive(_documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 19);
    await this.call('CancelEArchiveInvoice', `<CancelEArchiveInvoice xmlns="${TNS}"><request InvoiceId="${esc(uuid)}" CancelDate="${now}"/></CancelEArchiveInvoice>`);
  }

  async sendDespatch(xml: string, alias: string | null, receiver: { taxId: string; name: string }): Promise<SendResult> {
    const uuid = xml.match(/<cbc:UUID>([^<]+)<\/cbc:UUID>/)?.[1] ?? '';
    const info = `<DespatchInfo LocalDocumentId="${esc(uuid)}">${embedUbl(xml)}`
      + `<TargetCustomer VknTckn="${esc(receiver.taxId)}"${alias ? ` Alias="${esc(alias)}"` : ''} Title="${esc(receiver.name)}"/></DespatchInfo>`;
    const res = await this.call('SendDespatch', `<SendDespatch xmlns="${TNS}"><despatches>${info}</despatches></SendDespatch>`, true);
    const id = attrs(res.replace(/<SendDespatchResult[^>]*>/, ''), 'Value');
    return { code: null, message: attrs(res, 'SendDespatchResult')?.Message || 'Kuyruğa alındı', documentNo: id?.Number || null };
  }

  // ── Gelen belgeler ──
  // Liste: düzenleme (Execution) tarihine göre, durum filtresi verilmez (tüm durumlar), 100'erli sayfalar.

  private async inboxPages(op: string, despatch: boolean, query: (page: number) => string, tag: string): Promise<string[]> {
    const items: string[] = [];
    for (let page = 0; page < 50; page++) {
      const xml = await this.call(op, `<${op} xmlns="${TNS}">${query(page)}</${op}>`, despatch);
      items.push(...(xml.match(new RegExp(`<(?:\\w+:)?${tag}>[\\s\\S]*?</(?:\\w+:)?${tag}>`, 'g')) ?? []));
      const pages = Number(attrs(xml.replace(new RegExp(`<${op}Result[^>]*>`), ''), 'Value')?.TotalPages ?? 0);
      if (page + 1 >= pages) break;
    }
    return items;
  }

  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    const items = await this.inboxPages('GetInboxInvoiceList', false, (page) => `<query PageIndex="${page}" PageSize="100" OnlyNewestInvoices="false">`
      + `<ExecutionStartDate>${trIso(start)}</ExecutionStartDate><ExecutionEndDate>${trIso(end)}</ExecutionEndDate>`
      + `<CreateStartDate>${NONE}</CreateStartDate><CreateEndDate>${NONE}</CreateEndDate>`
      + '<SortColumn>Id</SortColumn><SortMode>Descending</SortMode><IsArchived>false</IsArchived><IncludeTagList>false</IncludeTagList></query>', 'Items');
    return items.map(parseInboxInvoice).filter((x): x is IncomingInvoice => !!x);
  }
  async incomingPdf(uuid: string): Promise<Buffer> {
    return this.data(await this.call('GetInboxInvoicePdf', `<GetInboxInvoicePdf xmlns="${TNS}"><invoiceId>${esc(uuid)}</invoiceId></GetInboxInvoicePdf>`), 'PDF');
  }
  async incomingXml(uuid: string): Promise<Buffer> {
    return this.data(await this.call('GetInboxInvoiceData', `<GetInboxInvoiceData xmlns="${TNS}"><invoiceId>${esc(uuid)}</invoiceId></GetInboxInvoiceData>`), 'XML');
  }
  /** Ticari faturaya kabul / red (uygulama yanıtı) */
  async respond(uuid: string, accept: boolean, note?: string) {
    await this.call('SendDocumentResponse', `<SendDocumentResponse xmlns="${TNS}"><responses><DocumentResponseInfo>`
      + `<InvoiceId>${esc(uuid)}</InvoiceId><ResponseStatus>${accept ? 'Approved' : 'Declined'}</ResponseStatus>`
      + (accept ? '' : `<Reason>${esc(note || 'Reddedildi')}</Reason>`)
      + '</DocumentResponseInfo></responses></SendDocumentResponse>');
  }

  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    const items = await this.inboxPages('GetInboxDespatchList', true, (page) => `<query PageIndex="${page}" PageSize="100" OnlyNewestDespatches="false">`
      + `<ExecutionStartDate>${trIso(start)}</ExecutionStartDate><ExecutionEndDate>${trIso(end)}</ExecutionEndDate>`
      + `<ActualDespatchStartDate>${NONE}</ActualDespatchStartDate><ActualDespatchEndDate>${NONE}</ActualDespatchEndDate>`
      + `<CreateStartDate>${NONE}</CreateStartDate><CreateEndDate>${NONE}</CreateEndDate>`
      + '<SortColumn>Id</SortColumn><SortMode>Descending</SortMode><IsArchived>false</IsArchived></query>', 'Items');
    return items.map(parseInboxDespatch).filter((x): x is IncomingDespatch => !!x);
  }
  async incomingDespatchPdf(uuid: string): Promise<Buffer> {
    return this.data(await this.call('GetInboxDespatchPdf', `<GetInboxDespatchPdf xmlns="${TNS}"><despatchId>${esc(uuid)}</despatchId></GetInboxDespatchPdf>`, true), 'PDF');
  }
  async incomingDespatchXml(uuid: string): Promise<Buffer> {
    const query = despatchDates({}) + `<DespatchIds>${esc(uuid)}</DespatchIds>`;
    return this.data(await this.call('GetInboxDespatchesData', `<GetInboxDespatchesData xmlns="${TNS}"><query PageIndex="0" PageSize="1" SetTaken="false" OnlyNewestDespatches="false">${query}</query></GetInboxDespatchesData>`, true), 'XML');
  }
  /**
   * İrsaliye yanıtı (Teslim Alındı belgesi): kabulde tüm kalemler teslim alındı, redde tümü reddedildi.
   * Kalem numarası ve miktar irsaliyenin UBL'inden okunur; belge numarasını Uyumsoft verir.
   */
  async respondDespatch(uuid: string, accept: boolean, note?: string) {
    const ubl = (await this.incomingDespatchXml(uuid)).toString('utf8');
    const lines = despatchLines(ubl);
    if (!lines.length) throw new EInvoiceError('İrsaliye kalemleri okunamadı', 'BAD_DESPATCH');
    const now = trIso(new Date());
    const reason = note || (accept ? '' : 'İrsaliye reddedildi');
    const body = '<ReceiptAdviceInfo>'
      + `<InboxDespatchId>${esc(uuid)}</InboxDespatchId>`
      + (reason ? `<Note>${esc(reason)}</Note>` : '')
      + `<ActualDeliveryDate>${now}</ActualDeliveryDate>`
      + lines.map((l) => '<ReceiptAdviceLineInfos>'
        + `<LineId>${esc(l.id)}</LineId>`
        + `<ReceivedQuantity>${accept ? l.qty : 0}</ReceivedQuantity><RejectedQuantity>${accept ? 0 : l.qty}</RejectedQuantity>`
        + (accept ? '' : `<RejectReason>${esc(reason)}</RejectReason>`)
        + '<ShortQuantity>0</ShortQuantity><OversupplyQuantity>0</OversupplyQuantity></ReceiptAdviceLineInfos>').join('')
      + `<IssueDate>${now}</IssueDate></ReceiptAdviceInfo>`;
    await this.call('SendReceiptAdvice', `<SendReceiptAdvice xmlns="${TNS}"><receiptAdvices>${body}</receiptAdvices></SendReceiptAdvice>`, true);
  }
}

/** Türkiye saatiyle yerel tarih-saat (Uyumsoft sorgu tarihleri yerel saattir) */
const trIso = (d: Date) => iso(new Date(d.getTime() + 3 * 3600_000));
/** Uyumsoft'un yerel (Türkiye) tarih-saati → Date */
function trDate(v: string | null): Date | null {
  if (!v) return null;
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : `${v}+03:00`);
  return isNaN(d.getTime()) ? null : d;
}
const num = (v: string | null) => (v && !isNaN(Number(v)) ? Number(v) : 0);

const PROFILE: Record<string, string> = {
  BaseInvoice: 'TEMELFATURA', ComercialInvoice: 'TICARIFATURA', InvoiceWithPassanger: 'YOLCUBERABERFATURA', Export: 'IHRACAT',
  eArchive: 'EARSIVFATURA', Hks: 'HKS', PublicAdministration: 'KAMU', Energy: 'ENERJI', MedicineAndMedicalDevices: 'ILAC_TIBBICIHAZ',
  InvestmentIncentive: 'YATIRIMTESVIK', IdisSystem: 'IDIS',
};
const TYPE_CODE: Record<string, string> = {
  Sales: 'SATIS', Return: 'IADE', Tax: 'TEVKIFAT', Exception: 'ISTISNA', TaxBase: 'MATRAHFARKI', ExportSaved: 'IHRACKAYITLI',
  Sgk: 'SGK', Broker: 'KOMISYONCU', HksSales: 'HKSSATIS', HksBroker: 'HKSKOMISYONCU', WithholdingReturn: 'TEVKIFATIADE',
  Accomodation: 'KONAKLAMAVERGISI', Charge: 'SARJ', ChargeInstant: 'SARJANLIK', TechSupport: 'TEKNOLOJIDESTEK',
  InvestmentIncentiveSales: 'SATIS', InvestmentIncentiveException: 'ISTISNA', InvestmentIncentiveReturn: 'IADE',
  InvestmentIncentiveWitholding: 'TEVKIFAT', InvestmentIncentiveWitholdingReturn: 'TEVKIFATIADE',
};

/** Gelen fatura liste kalemi (Items) → IncomingInvoice. Gelen kutusunda Target* gönderen firmadır. */
export function parseInboxInvoice(x: string): IncomingInvoice | null {
  const uuid = text(x, 'DocumentId'), documentNo = text(x, 'InvoiceId');
  if (!uuid || !documentNo) return null;
  return {
    uuid: uuid.toLowerCase(),
    documentNo,
    issueDate: trDate(text(x, 'ExecutionDate')),
    senderTaxId: text(x, 'TargetTcknVkn'),
    senderName: text(x, 'TargetTitle'),
    currency: (text(x, 'DocumentCurrencyCode') || 'TRY').toUpperCase().replace(/^TL$/, 'TRY'),
    payable: num(text(x, 'PayableAmount')),
    taxTotal: num(text(x, 'TaxTotal')),
    profile: PROFILE[text(x, 'Type') ?? ''] ?? text(x, 'Type'),
    typeCode: TYPE_CODE[text(x, 'InvoiceTipType') ?? ''] ?? text(x, 'InvoiceTipType'),
  };
}

/** Gelen irsaliye liste kalemi → IncomingDespatch (listede tutar yok) */
export function parseInboxDespatch(x: string): IncomingDespatch | null {
  const head = x.replace(/<(?:\w+:)?Lines>[\s\S]*?<\/(?:\w+:)?Lines>/g, '');
  const uuid = text(head, 'DespatchId'), documentNo = text(head, 'DespatchNumber');
  if (!uuid || !documentNo) return null;
  return {
    uuid: uuid.toLowerCase(),
    documentNo,
    issueDate: trDate(text(head, 'IssueDate')),
    senderTaxId: text(head, 'TargetTcknVkn'),
    senderName: text(head, 'TargetTitle'),
    currency: 'TRY',
    total: 0,
    profile: text(head, 'ProfileTypeEnum') === 'Base' ? 'TEMELIRSALIYE' : text(head, 'ProfileTypeEnum'),
    typeCode: 'SEVK',
  };
}

/** UBL DespatchAdvice kalemleri: numara ve gönderilen miktar */
export function despatchLines(ubl: string): { id: string; qty: number }[] {
  return (ubl.match(/<cac:DespatchLine>[\s\S]*?<\/cac:DespatchLine>/g) ?? []).map((l) => ({
    id: l.match(/<cbc:ID>([^<]+)<\/cbc:ID>/)?.[1] ?? '',
    qty: Number(l.match(/<cbc:DeliveredQuantity[^>]*>([^<]+)</)?.[1] ?? 0),
  })).filter((l) => l.id);
}
