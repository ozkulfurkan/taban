// Sahte entegratör (EINVOICE_MOCK=1): testler ve demo için. Dış servise istek gitmez.
// Kurallar: 10 haneli VKN'nin son hanesi çiftse mükellef. Alıcı VKN'si 9999999990 ise gönderim hata verir.
import { buildInvoiceXml, type DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';

export const MOCK_FAIL_TAX_ID = '9999999990';
/** Sahte entegratör, son numara sorgusu (G-36): 'D0' ile başlayan serilerde portalda daha önce 139 belge kesilmiş sayılır; 'ERR' serisinde sorgu hata verir */
export const MOCK_PORTAL_LAST_SEQ = 139;
/** Sahte gelen faturalar (tümü uydurma VKN ve unvanlarla) */
export const MOCK_INCOMING_UUIDS = ['0f3c2a10-0000-4000-8000-00000000a001', '0f3c2a10-0000-4000-8000-00000000a002'];
/** Sahte gelen irsaliyeler */
export const MOCK_DESPATCH_UUIDS = ['0f3c2a10-0000-4000-8000-0000000d0001', '0f3c2a10-0000-4000-8000-0000000d0002'];

// Bellekte: uuid → durum (sunucu yeniden başlayınca sıfırlanır)
const sent = new Map<string, { kind: DocKind; cancelled: boolean; xml: string }>();

export class MockProvider implements EInvoiceProvider {
  async ping() {}
  async checkUser(taxId: string): Promise<UserCheck> {
    const isUser = /^\d{10}$/.test(taxId) && Number(taxId[9]) % 2 === 0;
    return { isUser, alias: isUser ? `urn:mail:defaultpk@${taxId}.test` : null };
  }
  async send(kind: DocKind, doc: DocInput): Promise<SendResult> {
    // İHRACAT gerçek entegratörlerde de UBL gönderilir
    const xml = kind === 'EFATURA' && doc.scenario === 'IHRACAT' ? buildInvoiceUbl(doc) : buildInvoiceXml(doc);
    if (xml.includes(`<Value>${MOCK_FAIL_TAX_ID}</Value>`)) throw new EInvoiceError('Alıcı posta kutusu bulunamadı (deneme hatası)', 'MOCK_FAIL');
    const uuid = xml.match(/<(?:cbc:)?UUID>([^<]+)<\/(?:cbc:)?UUID>/)?.[1] || '';
    sent.set(uuid.toLowerCase(), { kind, cancelled: false, xml });
    return { code: '100', message: 'Kuyruğa alındı' };
  }
  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    const s = sent.get(uuid.toLowerCase());
    if (!s) return { status: null, message: 'Belge entegratörde bulunamadı' };
    if (s.cancelled) return { status: 'CANCELLED', code: '150', message: 'İptal edildi' };
    if (kind === 'EIRSALIYE') return { status: 'SENT', code: '54', message: 'İrsaliye alıcıya ulaştı - 1300- BAŞARIYLA TAMAMLANDI' };
    return kind === 'EFATURA' ? { status: 'ACCEPTED', code: '130', message: 'Alıcı kabul etti' } : { status: 'SENT', code: '100', message: 'Raporlanacak' };
  }
  async pdf(_kind: DocKind, _uuid: string, documentNo: string): Promise<Buffer> {
    // En küçük geçerli PDF
    const body = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]>>endobj\ntrailer<</Root 1 0 R>>\n%${documentNo}\n%%EOF`;
    return Buffer.from(body);
  }
  async xml(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer> {
    if (kind === 'EIRSALIYE') return Buffer.from(sent.get(uuid.toLowerCase())?.xml ?? `<DespatchAdvice><ID>${documentNo}</ID></DespatchAdvice>`);
    // Testlerde gönderilen içerik (irsaliye referansı, notlar) yorum olarak eklenir
    const payload = sent.get(uuid.toLowerCase())?.xml;
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"><ID>${documentNo}</ID><UUID>${uuid}</UUID></Invoice>${payload ? `\n<!-- gönderilen\n${payload.replace(/--/g, '- -')}\n-->` : ''}`);
  }
  async lastDocNo(_kind: DocKind, prefix: string): Promise<string | null> {
    if (/^ERR/i.test(prefix)) throw new EInvoiceError('Entegratöre bağlanılamadı (deneme hatası)', 'NETWORK');
    return /^D0/i.test(prefix) ? `${prefix.toUpperCase()}${String(MOCK_PORTAL_LAST_SEQ).padStart(9, '0')}` : null;
  }
  async cancelArchive(documentNo: string, _totalAmount: number) {
    sent.forEach((v) => { if (v.xml.includes(`<InvoiceID>${documentNo}</InvoiceID>`)) v.cancelled = true; });
  }
  async incoming(): Promise<IncomingInvoice[]> {
    const day = (n: number) => new Date(Date.now() - n * 86400000);
    return [
      { uuid: MOCK_INCOMING_UUIDS[0], documentNo: 'DNM2026000000101', issueDate: day(2), senderTaxId: '3333333330', senderName: 'Deneme Hammadde A.Ş.', currency: 'TRY', payable: 1200, taxTotal: 200, profile: 'TICARIFATURA', typeCode: 'SATIS' },
      { uuid: MOCK_INCOMING_UUIDS[1], documentNo: 'ORN2026000000007', issueDate: day(5), senderTaxId: '3333333341', senderName: 'Örnek Kimya Ltd. Şti.', currency: 'USD', payable: 590, taxTotal: 90, profile: 'TEMELFATURA', typeCode: 'SATIS' },
    ];
  }
  async incomingPdf(uuid: string): Promise<Buffer> {
    return this.pdf('EFATURA', uuid, uuid);
  }
  async incomingXml(uuid: string): Promise<Buffer> {
    // Uydurma kalemler (toplamlar sahte listedeki tutarlarla tutarlı: KDV hariç 1000 TRY ve 500 USD)
    const cur = uuid === MOCK_INCOMING_UUIDS[1] ? 'USD' : 'TRY';
    const line = (id: number, name: string, code: string | null, qty: number, unit: string, price: number, vat: number) =>
      `<cac:InvoiceLine><cbc:ID>${id}</cbc:ID><cbc:InvoicedQuantity unitCode="${unit}">${qty}</cbc:InvoicedQuantity>`
      + `<cbc:LineExtensionAmount currencyID="${cur}">${(qty * price).toFixed(2)}</cbc:LineExtensionAmount>`
      + `<cac:TaxTotal><cbc:TaxAmount currencyID="${cur}">${(qty * price * vat / 100).toFixed(2)}</cbc:TaxAmount><cac:TaxSubtotal><cbc:Percent>${vat}</cbc:Percent></cac:TaxSubtotal></cac:TaxTotal>`
      + `<cac:Item><cbc:Name>${name}</cbc:Name>${code ? `<cac:SellersItemIdentification><cbc:ID>${code}</cbc:ID></cac:SellersItemIdentification>` : ''}</cac:Item>`
      + `<cac:Price><cbc:PriceAmount currencyID="${cur}">${price}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`;
    const lines = uuid === MOCK_INCOMING_UUIDS[1]
      ? line(1, 'Kauçuk Hammadde SBR', 'KC-1502', 0.5, 'TNE', 900, 18) + line(2, 'Kalıp ayırıcı sprey', null, 10, 'C62', 5, 18)
      : line(1, 'PU Granül Siyah', 'PU-SYH-25', 400, 'KGM', 2, 20) + line(2, 'Nakliye bedeli', null, 1, 'C62', 200, 20);
    // İlk sahte fatura ilk sahte irsaliyeye atıf yapar (irsaliye–fatura bağlama önerisi)
    const ref = uuid === MOCK_INCOMING_UUIDS[0] ? '<cac:DespatchDocumentReference><cbc:ID>DNI2026000000031</cbc:ID><cbc:IssueDate>2026-01-01</cbc:IssueDate></cac:DespatchDocumentReference>' : '';
    // USD faturanın TL kuru (Ödenecek Tutar TL = 590 × 34,5 = 20.355)
    const fx = cur === 'USD' ? '<cac:PricingExchangeRate><cbc:SourceCurrencyCode>USD</cbc:SourceCurrencyCode><cbc:TargetCurrencyCode>TRY</cbc:TargetCurrencyCode><cbc:CalculationRate>34.5</cbc:CalculationRate></cac:PricingExchangeRate>' : '';
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:UUID>${uuid}</cbc:UUID>${ref}${fx}${lines}</Invoice>`);
  }
  async respond() {}

  async despatchCheckUser(taxId: string): Promise<UserCheck> {
    const isUser = /^\d{10}$/.test(taxId) && Number(taxId[9]) % 2 === 0;
    return { isUser, alias: isUser ? `urn:mail:irsaliyepk@${taxId}.test` : null };
  }
  async sendDespatch(xml: string): Promise<SendResult> {
    if (xml.includes(`>${MOCK_FAIL_TAX_ID}</cbc:ID>`)) throw new EInvoiceError('Alıcı posta kutusu bulunamadı (deneme hatası)', 'MOCK_FAIL');
    const uuid = xml.match(/<cbc:UUID>([^<]+)<\/cbc:UUID>/)?.[1] || '';
    sent.set(uuid.toLowerCase(), { kind: 'EIRSALIYE', cancelled: false, xml });
    return { code: '1', message: 'GÖNDERİLİYOR', documentNo: xml.match(/<cbc:ID>([A-Z0-9]{16})<\/cbc:ID>/)?.[1] ?? null };
  }
  async incomingDespatches(): Promise<IncomingDespatch[]> {
    const day = (n: number) => new Date(Date.now() - n * 86400000);
    return [
      { uuid: MOCK_DESPATCH_UUIDS[0], documentNo: 'DNI2026000000031', issueDate: day(1), senderTaxId: '3333333330', senderName: 'Deneme Hammadde A.Ş.', currency: 'TRY', total: 0, profile: 'TEMELIRSALIYE', typeCode: 'SEVK' },
      { uuid: MOCK_DESPATCH_UUIDS[1], documentNo: 'ORI2026000000004', issueDate: day(3), senderTaxId: '3333333341', senderName: 'Örnek Kimya Ltd. Şti.', currency: 'TRY', total: 0, profile: 'TEMELIRSALIYE', typeCode: 'SEVK' },
    ];
  }
  async incomingDespatchPdf(uuid: string): Promise<Buffer> {
    return this.pdf('EIRSALIYE', uuid, uuid);
  }
  async incomingDespatchXml(uuid: string): Promise<Buffer> {
    // Uydurma kalemler: ilk irsaliye ilk sahte faturanın malı (400 kg granül), ikincisi ikinci faturanınki
    const line = (id: number, name: string, code: string | null, qty: number, unit: string) =>
      `<cac:DespatchLine><cbc:ID>${id}</cbc:ID><cbc:DeliveredQuantity unitCode="${unit}">${qty}</cbc:DeliveredQuantity>`
      + `<cac:OrderLineReference><cbc:LineID>${id}</cbc:LineID></cac:OrderLineReference>`
      + `<cac:Item><cbc:Name>${name}</cbc:Name>${code ? `<cac:SellersItemIdentification><cbc:ID>${code}</cbc:ID></cac:SellersItemIdentification>` : ''}</cac:Item></cac:DespatchLine>`;
    const lines = uuid === MOCK_DESPATCH_UUIDS[1]
      ? line(1, 'Kauçuk Hammadde SBR', 'KC-1502', 0.5, 'TNE') + line(2, 'Kalıp ayırıcı sprey', null, 10, 'C62')
      : line(1, 'PU Granül Siyah', 'PU-SYH-25', 400, 'KGM');
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:UUID>${uuid}</cbc:UUID>${lines}</DespatchAdvice>`);
  }
  async respondDespatch() {}
}
