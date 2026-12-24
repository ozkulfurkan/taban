// e-Belge entegratör arayüzü. Bağdaştırıcılar: n11faturam (Digital Planet), Uyumsoft, İzibiz, QNB eSolutions, EDM (SOAP),
// Nilvera ve NES (REST); firma Ayarlar → E-Fatura Ayarları'nda seçer. Testte ve yerelde
// EINVOICE_MOCK=1 ile sahte sağlayıcı kullanılır (dış servise istek gitmez).
import { credentials } from './settings';
import { DigitalPlanetProvider } from './digitalplanet';
import { MockProvider } from './mock';
import { UyumsoftProvider } from './uyumsoft';
import { NilveraProvider } from './nilvera';
import { NesProvider } from './nes';
import { IzibizProvider } from './izibiz';
import { QnbProvider } from './qnb';
import { EdmProvider } from './edm';
import type { DocInput } from './invoice-doc';

export type UserCheck = { isUser: boolean; alias?: string | null; title?: string | null };
export type SendResult = { code?: string | null; message?: string | null; documentNo?: string | null };
export type DocKind = 'EFATURA' | 'EARSIV' | 'EIRSALIYE';
/** Entegratördeki durum → bizim durumumuz (SENT | ACCEPTED | REJECTED | CANCELLED | ERROR) */
export type StatusResult = { status: string | null; code?: string | null; message?: string | null };

/** Firmaya gelen e-fatura (liste bilgisi) */
export type IncomingInvoice = {
  uuid: string;
  documentNo: string;
  issueDate: Date | null;
  senderTaxId: string | null;
  senderName: string | null;
  currency: string;
  payable: number;
  /** Vergi toplamı; entegratörün listesi vermiyorsa null (yeni belgede faturanın XML'inden okunur) */
  taxTotal: number | null;
  profile: string | null;
  typeCode: string | null;
};

/** Firmaya gelen e-irsaliye (liste bilgisi) */
export type IncomingDespatch = {
  uuid: string;
  documentNo: string;
  issueDate: Date | null;
  senderTaxId: string | null;
  senderName: string | null;
  currency: string;
  total: number;
  profile: string | null;
  typeCode: string | null;
};

export interface EInvoiceProvider {
  /** Bağlantı / kimlik denemesi */
  ping(): Promise<void>;
  /** VKN/TCKN e-Fatura mükellefi mi */
  checkUser(taxId: string): Promise<UserCheck>;
  /** Faturayı gönderir. Belge XML'ini bağdaştırıcı üretir (n11faturam: Digital Planet "Invoices", diğerleri: UBL-TR). */
  send(kind: DocKind, doc: DocInput, opts: { alias?: string | null }): Promise<SendResult>;
  status(kind: DocKind, uuid: string, documentNo: string): Promise<StatusResult>;
  pdf(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer>;
  /** GİB'deki resmi UBL XML */
  xml(kind: DocKind, uuid: string, documentNo: string): Promise<Buffer>;
  /**
   * Entegratörde bu ön ekle (seri + yıl, ör. D012026) kesilmiş en büyük belge numarası; yoksa null.
   * Portaldan ya da başka programdan kesilen belgeleri de kapsar (G-36).
   */
  lastDocNo(kind: DocKind, prefix: string): Promise<string | null>;
  /** Yalnız e-Arşiv; tutar belgedeki ödenecek tutar, uuid belgenin ETTN'si */
  cancelArchive(documentNo: string, totalAmount: number, uuid: string): Promise<void>;
  /** Düzenleme tarihine göre gelen e-faturalar */
  incoming(start: Date, end: Date): Promise<IncomingInvoice[]>;
  incomingPdf(uuid: string): Promise<Buffer>;
  incomingXml(uuid: string): Promise<Buffer>;
  /** Ticari faturaya kabul / red yanıtı */
  respond(uuid: string, accept: boolean, note?: string): Promise<void>;

  // e-İrsaliye (status / pdf / xml için kind 'EIRSALIYE' kullanılır)
  /** VKN/TCKN e-İrsaliye mükellefi mi (posta kutusu etiketi) */
  despatchCheckUser(taxId: string): Promise<UserCheck>;
  /** UBL DespatchAdvice gönderir (alıcı mükellef değilse entegratör sanal kullanıcıya iletir) */
  sendDespatch(xml: string, alias: string | null, receiver: { taxId: string; name: string }): Promise<SendResult>;
  incomingDespatches(start: Date, end: Date): Promise<IncomingDespatch[]>;
  incomingDespatchPdf(uuid: string): Promise<Buffer>;
  incomingDespatchXml(uuid: string): Promise<Buffer>;
  /** Gelen irsaliyeye kabul / red yanıtı */
  respondDespatch(uuid: string, accept: boolean, note?: string): Promise<void>;
}

export class EInvoiceError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

export function getProvider(settings: any): EInvoiceProvider {
  if (process.env.EINVOICE_MOCK === '1') return new MockProvider();
  const cred = credentials(settings);
  if (!cred) throw new EInvoiceError('Entegratör bilgileri eksik: Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri', 'NOT_CONFIGURED');
  switch (cred.provider) {
    case 'uyumsoft': return new UyumsoftProvider(cred);
    case 'nilvera': return new NilveraProvider(cred);
    case 'nes': return new NesProvider(cred);
    case 'izibiz': return new IzibizProvider(cred);
    case 'qnb': return new QnbProvider(cred, () => companyTaxId(settings?.companyId));
    case 'edm': return new EdmProvider(cred);
    default: return new DigitalPlanetProvider(cred);
  }
}

/** QNB her istekte gönderen firmanın VKN'sini ister */
async function companyTaxId(companyId: string | undefined): Promise<string> {
  const { prisma } = await import('@/lib/prisma');
  const c = companyId ? await prisma.company.findUnique({ where: { id: companyId }, select: { taxId: true } }) : null;
  const taxId = (c?.taxId ?? '').replace(/\s/g, '');
  if (!/^\d{10,11}$/.test(taxId)) throw new EInvoiceError('Firmanızın VKN / TCKN bilgisi eksik: Ayarlar → Firma Bilgileri', 'NO_TAX_ID');
  return taxId;
}
