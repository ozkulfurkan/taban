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

  // ── Gelen belgeler: sonraki adımda. Listeler boş döner (eşitleme hata vermesin), diğer işlemler desteklenmiyor. ──
  private notYet(): never {
    throw new EInvoiceError('Uyumsoft için gelen belgeler henüz desteklenmiyor', 'NOT_SUPPORTED');
  }
  async incoming(_s: Date, _e: Date): Promise<IncomingInvoice[]> { return []; }
  async incomingPdf(_u: string): Promise<Buffer> { return this.notYet(); }
  async incomingXml(_u: string): Promise<Buffer> { return this.notYet(); }
  async respond(_u: string, _a: boolean): Promise<void> { return this.notYet(); }
  async incomingDespatches(_s: Date, _e: Date): Promise<IncomingDespatch[]> { return []; }
  async incomingDespatchPdf(_u: string): Promise<Buffer> { return this.notYet(); }
  async incomingDespatchXml(_u: string): Promise<Buffer> { return this.notYet(); }
  async respondDespatch(_u: string, _a: boolean): Promise<void> { return this.notYet(); }
}
