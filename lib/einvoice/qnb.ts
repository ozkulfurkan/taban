// QNB eSolutions bağdaştırıcısı (SOAP 1.1, https://www.qnbesolutions.com.tr/api-docs-tr-final.html): e-Fatura ve e-İrsaliye
// connectorService, e-Arşiv EarsivWebService (girdisi JSON metindir). Kimlik: her istekte WS-Security UsernameToken.
// Belgeler "yerel belge numarası" olarak ETTN ile gönderilir; durum ve indirme bu numarayla bulunur.
import { createHash } from 'crypto';
import type { DocKind, EInvoiceProvider, IncomingDespatch, IncomingInvoice, SendResult, StatusResult, UserCheck } from './provider';
import { EInvoiceError } from './provider';
import type { DocInput } from './invoice-doc';
import { buildInvoiceUbl } from './invoice-ubl';
import { text } from './uyumsoft';
import { GIB_DESPATCH_BOX, blocks, decodeContent, eitherCase, esc, gibError, isMissing, num, pickAlias, portalOnly, soapPost, supplierTaxId, trCurrency, trDate, trDay, ublUuid } from './soap';

export type QnbCred = { username: string; password: string; corporateCode: string; serviceUrl: string; despatchUrl: string };

const NS = 'http://service.connector.uut.cs.com.tr/';
const NS_ARCHIVE = 'http://service.earsiv.uut.cs.com.tr/';
const WSSE = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';

/** e-Arşiv servisi ayrı alan adındadır: canlı connector'da canlı, diğer her adreste test */
export const qnbArchiveUrl = (serviceUrl: string) => `https://${new URL(serviceUrl).hostname === 'connector.qnbesolutions.com.tr' ? 'earsiv' : 'earsivtest'}.qnbesolutions.com.tr/earsiv/ws/EarsivWebService`;

/** yyyyMMdd → Date (Türkiye günü) */
const day = (v: string | null) => (v && /^\d{8}/.test(v) ? trDate(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`) : trDate(v));

/** gidenBelgeDurumSorgulaExt yanıtı → bizim durumumuz */
export function mapQnbStatus(r: string): StatusResult {
  const durum = text(r, 'durum'), gonderim = text(r, 'gonderimDurumu'), yanit = text(r, 'yanitDurumu');
  const code = text(r, 'gonderimCevabiKodu') || null;
  const detail = text(r, 'gonderimCevabiDetayi') || text(r, 'aciklama') || null;
  if (!durum) return { status: null, message: 'Belge entegratörde bulunamadı' };
  if (durum === '2') return { status: 'ERROR', code, message: text(r, 'aciklama') || detail || 'Belge işlenemedi' };
  if (gonderim === '-2') return { status: 'CANCELLED', code, message: 'İptal edildi' };
  if (yanit === '1') return { status: 'REJECTED', code, message: text(r, 'yanitDetayi') ? `Reddedildi: ${text(r, 'yanitDetayi')}` : 'Reddedildi' };
  if (yanit === '2') return { status: 'ACCEPTED', code, message: 'Kabul edildi' };
  if (gibError(code)) return { status: 'ERROR', code, message: detail || 'GİB hatası' };
  return { status: 'SENT', code, message: detail || (durum === '1' ? 'Alındı, işleniyor' : 'İşlendi') };
}

export class QnbProvider implements EInvoiceProvider {
  private taxIdOnce?: Promise<string>;
  constructor(private cred: QnbCred, private companyTaxId: () => Promise<string>) {}
  private taxId() { return (this.taxIdOnce ??= this.companyTaxId()); }

  private async call(url: string, ns: string, op: string, body: string): Promise<string> {
    // Sunucu başlığı yalnız `wsse` önekiyle tanıyor (başka önekle "session required" döner)
    const header = `<wsse:Security xmlns:wsse="${WSSE}"><wsse:UsernameToken><wsse:Username>${esc(this.cred.username)}</wsse:Username><wsse:Password>${esc(this.cred.password)}</wsse:Password></wsse:UsernameToken></wsse:Security>`;
    const r = await soapPost(url, '', `<w:${op} xmlns:w="${ns}">${body}</w:${op}>`, header);
    const fault = text(r.xml, 'faultstring');
    if (/username\.pwd\.mismatch/i.test(fault ?? '')) throw new EInvoiceError('Giriş başarısız: kullanıcı adı veya şifre hatalı', 'AUTH');
    if (r.status === 401 || /session required|authenti|yetki|MessageCode:(user|username|password)\b/i.test(fault ?? '')) throw new EInvoiceError(`Giriş başarısız: ${fault || 'kullanıcı adı veya şifre hatalı'}`, 'AUTH');
    if (fault || !r.ok) throw new EInvoiceError(`Entegratör hatası: ${fault || `HTTP ${r.status}`}`, 'SOAP_FAULT');
    return r.xml;
  }
  private connector(kind: DocKind, op: string, body: string) { return this.call(kind === 'EIRSALIYE' ? this.cred.despatchUrl : this.cred.serviceUrl, NS, op, body); }
  private async archive(op: string, input: Record<string, unknown>, extra = ''): Promise<string> {
    const xml = await this.call(qnbArchiveUrl(this.cred.serviceUrl), NS_ARCHIVE, op, `<input>${esc(JSON.stringify(input))}</input>${extra}`);
    const code = text(xml, 'resultCode');
    if (code === 'AE00990') throw new EInvoiceError('Giriş başarısız: e-Arşiv servisi kullanıcı adını veya şifreyi kabul etmedi', 'AUTH');
    if (code !== 'AE00000') throw new EInvoiceError(`Entegratör hatası: ${text(xml, 'resultText') || code || 'yanıt okunamadı'}`, code || 'BAD_RESPONSE');
    return xml;
  }

  async ping() { await this.checkUser(await this.taxId()); }

  private async user(kind: DocKind, op: string, taxId: string): Promise<UserCheck> {
    const rows = blocks(await this.connector(kind, op, `<vergiTcKimlikNo>${esc(taxId)}</vergiTcKimlikNo>`), 'return').filter((r) => text(r, 'etiket'));
    return { isUser: rows.length > 0, alias: pickAlias(rows.map((r) => text(r, 'etiket')!)), title: rows[0] ? text(rows[0], 'unvan') : null };
  }
  checkUser(taxId: string) { return this.user('EFATURA', 'efaturaKullaniciBilgisi', taxId); }
  despatchCheckUser(taxId: string) { return this.user('EIRSALIYE', 'eIrsaliyeKullanicisi', taxId); }

  private async upload(kind: DocKind, xml: string, uuid: string, senderTaxId: string, alias: string | null | undefined): Promise<SendResult> {
    const data = Buffer.from(xml, 'utf8');
    const res = await this.connector(kind, 'belgeGonderExt', `<parametreler><vergiTcKimlikNo>${esc(senderTaxId)}</vergiTcKimlikNo>`
      + `<belgeTuru>${kind === 'EIRSALIYE' ? 'IRSALIYE_UBL' : 'FATURA_UBL'}</belgeTuru><belgeNo>${esc(uuid)}</belgeNo><veri>${data.toString('base64')}</veri>`
      + `<belgeHash>${createHash('md5').update(data).digest('hex').toUpperCase()}</belgeHash><mimeType>application/xml</mimeType><belgeVersiyon>1.0</belgeVersiyon>`
      + (this.cred.corporateCode ? `<erpKodu>${esc(this.cred.corporateCode)}</erpKodu>` : '')
      + (alias ? `<alanEtiket>${esc(alias)}</alanEtiket>` : '') + '</parametreler>');
    return { code: text(res, 'belgeOid'), message: 'Kuyruğa alındı', documentNo: null };
  }
  async send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult> {
    const ubl = buildInvoiceUbl(doc, { withExtensions: true });
    if (kind !== 'EARSIV') return this.upload(kind, ubl, doc.uuid, doc.sender.taxId, opts.alias);
    // Belge numarasını uygulama verir (numaraVerilsinMi 0); yanıtta belge dönmesi istenmez (9)
    const xml = await this.archive('faturaOlusturExt', {
      donenBelgeFormati: '9', islemId: doc.uuid.toUpperCase(), vkn: doc.sender.taxId, sube: 'DFLT', kasa: 'DFLT', numaraVerilsinMi: '0',
      ...(this.cred.corporateCode ? { erpKodu: this.cred.corporateCode } : {}),
    }, `<fatura><belgeFormati>UBL</belgeFormati><belgeIcerigi>${Buffer.from(ubl, 'utf8').toString('base64')}</belgeIcerigi></fatura>`);
    return { code: 'AE00000', message: text(xml, 'resultText') || 'Oluşturuldu', documentNo: null };
  }
  sendDespatch(xml: string, alias: string | null): Promise<SendResult> {
    return this.upload('EIRSALIYE', xml, ublUuid(xml), supplierTaxId(xml), alias || GIB_DESPATCH_BOX.alias);
  }

  private async statusXml(kind: DocKind, uuid: string) {
    const xml = await this.connector(kind, 'gidenBelgeDurumSorgulaExt', `<vergiTcKimlikNo>${esc(await this.taxId())}</vergiTcKimlikNo><parametreler><belgeNo>${esc(uuid)}</belgeNo>`
      + `<belgeNoTipi>YEREL</belgeNoTipi><belgeTuru>${kind === 'EIRSALIYE' ? 'IRSALIYE' : 'FATURA'}</belgeTuru><donusTipiVersiyon>6.0</donusTipiVersiyon></parametreler>`);
    return blocks(xml, 'return')[0] ?? '';
  }
  async status(kind: DocKind, uuid: string): Promise<StatusResult> {
    if (kind !== 'EARSIV') {
      try {
        return mapQnbStatus(await this.statusXml(kind, uuid));
      } catch (e) {
        if (e instanceof EInvoiceError && isMissing(e)) return { status: null, message: 'Belge entegratörde bulunamadı' };
        throw e;
      }
    }
    const xml = await this.archive('faturaSorgulaExt', { vkn: await this.taxId(), faturaUuid: uuid.toUpperCase(), donenBelgeFormati: '9' });
    return iptalDate(xml) ? { status: 'CANCELLED', code: 'AE00000', message: 'İptal edildi' } : { status: 'SENT', code: 'AE00000', message: 'e-Arşiv faturası oluşturuldu' };
  }

  private async outgoing(kind: DocKind, uuid: string, what: 'PDF' | 'XML'): Promise<Buffer> {
    if (kind === 'EARSIV') {
      return decodeContent(text(await this.archive('faturaSorgulaExt', { vkn: await this.taxId(), faturaUuid: uuid.toUpperCase(), donenBelgeFormati: what === 'PDF' ? '3' : '0' }), 'belgeIcerigi'), what);
    }
    const oid = text(await this.statusXml(kind, uuid), 'yerelBelgeOid');
    if (!oid) throw new EInvoiceError('Belge entegratörde bulunamadı', 'NOT_FOUND');
    const xml = await this.connector(kind, 'gidenBelgeleriIndir', `<vergiTcKimlikNo>${esc(await this.taxId())}</vergiTcKimlikNo><belgeOidListesi>${esc(oid)}</belgeOidListesi>`
      + `<belgeTuru>${kind === 'EIRSALIYE' ? 'IRSALIYE' : 'FATURA'}</belgeTuru><belgeFormati>${what === 'PDF' ? 'PDF' : 'UBL'}</belgeFormati>`);
    return decodeContent(text(xml, 'return'), what);
  }
  pdf(kind: DocKind, uuid: string) { return this.outgoing(kind, uuid, 'PDF'); }
  xml(kind: DocKind, uuid: string) { return this.outgoing(kind, uuid, 'XML'); }

  async lastDocNo(): Promise<string | null> {
    throw new EInvoiceError('QNB eSolutions son belge numarasını bildirmiyor; son numarayı elle girin', 'NOT_SUPPORTED');
  }
  async cancelArchive(_documentNo: string, _totalAmount: number, uuid: string) {
    if (!uuid) throw new EInvoiceError('Belge kimliği (ETTN) yok', 'NO_UUID');
    await this.archive('faturaIptalEt', { vkn: await this.taxId(), faturaUuid: uuid.toUpperCase() });
  }

  /** Gelen belgeler: 100'erli; sıradaki sayfa son belgenin sıra numarasından devam eder */
  private async inbox(kind: 'EFATURA' | 'EIRSALIYE', start: Date, end: Date): Promise<string[]> {
    const d = (x: Date) => trDay(x).replace(/-/g, '');
    const vkn = await this.taxId();
    const rows: string[] = [];
    let after = '0';
    for (let i = 0; i < 50; i++) {
      const xml = await this.connector(kind, 'gelenBelgeleriListeleExt', `<parametreler><belgeTuru>${kind === 'EFATURA' ? 'FATURA' : 'IRSALIYE'}</belgeTuru><donusTipiVersiyon>6.0</donusTipiVersiyon>`
        + `<sonAlinanBelgeSiraNumarasi>${after}</sonAlinanBelgeSiraNumarasi><vergiTcKimlikNo>${esc(vkn)}</vergiTcKimlikNo>`
        + `<faturaTarihiBaslangic>${d(start)}</faturaTarihiBaslangic><faturaTarihiBitis>${d(end)}</faturaTarihiBitis></parametreler>`);
      const page = blocks(xml, 'return').filter((r) => text(r, 'ettn'));
      rows.push(...page);
      const next = page.map((r) => num(text(r, 'belgeSiraNo'))).reduce((a, b) => Math.max(a, b), 0);
      if (page.length < 100 || String(next) === after) break;
      after = String(next);
    }
    return rows;
  }
  async incoming(start: Date, end: Date): Promise<IncomingInvoice[]> {
    return (await this.inbox('EFATURA', start, end)).map(parseQnbIncoming).map(({ total, ...x }) => ({ ...x, payable: total, taxTotal: null }));
  }
  async incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]> {
    return (await this.inbox('EIRSALIYE', start, end)).map(parseQnbIncoming).map((x) => ({ ...x, typeCode: 'SEVK' }));
  }
  /** Gelen belgenin ETTN'si göndericiye göre büyük ya da küçük harf olabilir */
  private async inboxFile(kind: DocKind, uuid: string, what: 'PDF' | 'XML') {
    const vkn = await this.taxId();
    const b64 = await eitherCase(uuid, isMissing, async (id) => text(await this.connector(kind, 'gelenBelgeleriIndirExt', `<parametreler><belgeFormati>${what === 'PDF' ? 'PDF' : 'UBL'}</belgeFormati>`
      + `<belgeTuru>${kind === 'EIRSALIYE' ? 'IRSALIYE' : 'FATURA'}</belgeTuru><ettn>${esc(id)}</ettn><vergiTcKimlikNo>${esc(vkn)}</vergiTcKimlikNo></parametreler>`), 'return') || null);
    return decodeContent(b64, what);
  }
  incomingPdf(uuid: string) { return this.inboxFile('EFATURA', uuid, 'PDF'); }
  incomingXml(uuid: string) { return this.inboxFile('EFATURA', uuid, 'XML'); }
  incomingDespatchPdf(uuid: string) { return this.inboxFile('EIRSALIYE', uuid, 'PDF'); }
  incomingDespatchXml(uuid: string) { return this.inboxFile('EIRSALIYE', uuid, 'XML'); }

  async respond(uuid: string, accept: boolean, note?: string) {
    await eitherCase(uuid, isMissing, async (id) => {
      const xml = await this.connector('EFATURA', 'uygulamaYanitiOlusturVeGonder', `<parametreler><belgeTuru>UYGULAMA_YANITI_UBL</belgeTuru><ettn>${esc(id)}</ettn>`
        + `<cevapKodu>${accept ? 'KABUL' : 'RED'}</cevapKodu><cevapNotu>${esc(note || (accept ? 'Kabul edildi' : 'Reddedildi'))}</cevapNotu></parametreler>`);
      if (text(xml, 'success') !== 'true') throw new EInvoiceError(`Entegratör hatası: ${text(xml, 'errorMessage') || 'yanıt gönderilemedi'}`, 'QNB');
      return true;
    });
  }
  // Yanıt, firmanın hazırlayacağı ReceiptAdvice belgesi ister; belge portalda düzenlenir
  async respondDespatch(): Promise<void> { throw portalOnly('QNB eSolutions', 'e-İrsaliye yanıtı'); }
}

/** resultExtra içinde iptalTarihi dolu mu (<entry><key>iptalTarihi</key><value>…</value></entry>) */
function iptalDate(xml: string) {
  const e = blocks(xml, 'entry').find((x) => text(x, 'key') === 'iptalTarihi');
  return e ? text(e, 'value') : text(xml, 'iptalTarihi');
}

export function parseQnbIncoming(r: string) {
  return {
    uuid: (text(r, 'ettn') ?? '').toLowerCase(), documentNo: text(r, 'belgeNo') ?? '', issueDate: day(text(r, 'belgeTarihi')), senderTaxId: text(r, 'gonderenVknTckn'),
    senderName: text(r, 'saticiUnvan'), currency: trCurrency(text(r, 'odenecekTutarDovizCinsi')), total: num(text(r, 'odenecekTutar')), profile: text(r, 'profileId'), typeCode: text(r, 'faturaTipi'),
  };
}
