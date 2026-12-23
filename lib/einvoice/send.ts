// Satış faturasını e-Fatura / e-Arşiv olarak entegratöre gönderir.
// Akış: eksik kontrolü → tür seçimi (mükellef → e-Fatura, değil → e-Arşiv) → EDocument (QUEUED) → sağlayıcı → SENT ya da ERROR.
// Hata alan belge aynı UUID ve numarayla yeniden denenir (entegratöre ulaşmışsa aynı UUID mükerrer kaydı önler).
import { shownLine } from '@/lib/pack';
import { bankInfoLines } from '@/lib/bank-info';
import { FOREIGN_BUYER_VKN, isTurkey } from '@/lib/countries';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { logAction } from '@/lib/audit-logger';
import { rateOn } from '@/lib/exchange-rates';
import { customerBalanceOf } from '@/lib/party-balance';
import { sizesText } from '@/lib/shipment';
import { LOCKING_STATUSES } from './lock';
import type { DocInput } from './invoice-doc';
import { docPrefix, nextDocNo, seqOf, sequenceFloor, seriesFor, trYear } from './numbering';
import { EInvoiceError, getProvider, type DocKind } from './provider';
import { credentials } from './settings';
import { CUSTOMS_ALIAS, CUSTOMS_PARTY, codeName, forcesZeroVat, hasExemptionCode, legalNote, parseExportInfo, type EInvoiceType } from './codes';
import { validateInvoiceInput } from '@/lib/invoice-input';

/** Mal faturayla teslim edildiğinde faturaya yazılan ibare (irsaliye kesilmedi) */
export const REPLACES_DESPATCH_NOTE = 'İrsaliye yerine geçer.';
/** Test Modu açıkken e-Fatura / e-Arşiv gönderilmez: test adresi tanımlı değil, belge canlıya gider */

/** suggest: ekranda alana önerilen değer (ör. ile göre posta kodu) */
export type Missing = { key: string; label: string; href: string; suggest?: string };
type User = { id: string; companyId: string; name?: string | null };
type Fail = { ok: false; status: number; error: string; missing?: Missing[] };

const CHECK_TTL = 30 * 24 * 3600_000;

export async function loadForSend(companyId: string, invoiceId: string) {
  return prisma.invoice.findFirst({
    where: { id: invoiceId, companyId },
    include: {
      items: { include: { product: { select: { code: true } } } },
      customer: true,
      company: true,
      edocument: true,
    },
  });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadForSend>>>;

const blank = (v: unknown) => !(typeof v === 'string' && v.trim());

/** Gönderim öncesi eksikler (göndermez). `kind` biliniyorsa türün e-Arşiv'e uygunluğu da denetlenir. */
export function missingFields(inv: Loaded, ref?: { documentNo?: string | null; date?: Date | null } | null, kind?: DocKind | null): Missing[] {
  const m: Missing[] = [];
  const c = inv.customer, co = inv.company;
  const cHref = `/customers/${c.id}`;
  const taxId = (c.taxId ?? '').replace(/\s/g, '');
  if (c.isForeign) {
    // Yurt dışı alıcı: Türk VKN/vergi dairesi yok (belgede GİB'in yabancı alıcı numarası 2222222222 kullanılır)
    if (isTurkey(c.country)) m.push({ key: 'customer.country', label: 'Yurt dışı müşterinin ülkesi', href: cHref });
    if (blank(c.address)) m.push({ key: 'customer.address', label: 'Müşterinin açık adresi', href: cHref });
    if (blank(c.city)) m.push({ key: 'customer.city', label: 'Müşterinin şehri', href: cHref });
  } else {
    if (!/^\d{10,11}$/.test(taxId)) m.push({ key: 'customer.taxId', label: 'Müşterinin VKN (10 hane) ya da TCKN (11 hane) bilgisi', href: cHref });
    if (/^\d{10}$/.test(taxId) && blank(c.taxOffice)) m.push({ key: 'customer.taxOffice', label: 'Müşterinin vergi dairesi', href: cHref });
    if (blank(c.address)) m.push({ key: 'customer.address', label: 'Müşterinin açık adresi', href: cHref });
    if (blank(c.city)) m.push({ key: 'customer.city', label: 'Müşterinin ili', href: cHref });
    if (blank(c.district)) m.push({ key: 'customer.district', label: 'Müşterinin ilçesi', href: cHref });
  }
  if (!/^\d{10,11}$/.test((co.taxId ?? '').replace(/\s/g, ''))) m.push({ key: 'company.taxId', label: 'Firmanızın VKN / TCKN bilgisi', href: '/settings' });
  if (blank(co.address)) m.push({ key: 'company.address', label: 'Firmanızın açık adresi', href: '/settings' });
  if (blank(co.taxOffice)) m.push({ key: 'company.taxOffice', label: 'Firmanızın vergi dairesi', href: '/settings/efatura?tab=firma' });
  if (blank(co.city)) m.push({ key: 'company.city', label: 'Firmanızın ili', href: '/settings/efatura?tab=firma' });
  if (blank(co.district)) m.push({ key: 'company.district', label: 'Firmanızın ilçesi', href: '/settings/efatura?tab=firma' });
  if (!inv.items.length) m.push({ key: 'invoice.items', label: 'Faturada en az bir kalem', href: `/invoices/${inv.id}` });
  const iHref = `/invoices/${inv.id}/edit`;
  const type = (inv.isReturn ? 'SATIS' : inv.einvoiceType) as EInvoiceType;
  if (hasExemptionCode(type) && !inv.exemptionCode) m.push({ key: 'invoice.exemptionCode', label: type === 'IHRACKAYITLI' ? 'İhraç kayıtlı satış kodu (701-703)' : 'KDV istisna kodu', href: iHref });
  if (forcesZeroVat(type)) {
    if (inv.vatRate > 0) m.push({ key: 'invoice.vatRate', label: 'İstisnalı faturada KDV %0 olmalı (satışı kaydederek yeniden hesaplayın)', href: iHref });
  } else if (!(inv.vatRate > 0)) {
    m.push({ key: 'invoice.vatRate', label: '%0 KDV için fatura tipini "İstisna" ya da "İhraç kayıtlı" seçip kodu girin', href: iHref });
  }
  if (type === 'TEVKIFAT' && (!inv.withholdingCode || !inv.withholdingRate)) m.push({ key: 'invoice.withholding', label: 'Tevkifat kodu ve oranı', href: iHref });
  // GTİP yalnız DİİB / geçici kabul (702) satışında zorunlu; 701 örnek faturalarda kalemde GTİP yok
  if (type === 'IHRACKAYITLI' && inv.exemptionCode === '702') {
    const noGtip = inv.items.filter(it => !it.gtip);
    if (noGtip.length) m.push({ key: 'items.gtip', label: `GTİP (gümrük tarife no) eksik kalemler: ${noGtip.map(it => it.description).slice(0, 5).join(', ')}. Ürün kartına GTİP girip satışı yeniden kaydedin`, href: noGtip[0].productId ? `/products/${noGtip[0].productId}` : iHref });
  }
  if (kind === 'EARSIV' && type === 'IHRACKAYITLI') m.push({ key: 'invoice.einvoiceType', label: 'İhraç kayıtlı fatura yalnız e-Fatura mükellefi alıcıya kesilir (müşteri e-Arşiv kapsamında)', href: iHref });
  if (kind === 'EARSIV' && inv.einvoiceScenario === 'TICARI' && !inv.isReturn) m.push({ key: 'invoice.einvoiceScenario', label: 'Ticari fatura yalnız e-Fatura mükellefi alıcıya kesilir; senaryoyu "Temel" seçin', href: iHref });
  if (inv.einvoiceScenario === 'IHRACAT' && !inv.isReturn) {
    // İhracat (GİB İhracat Kılavuzu): Gümrük'e e-Fatura; yabancı alıcı, kalemde 12 haneli GTİP, teslim, taşıma ve kap bilgisi
    if (!c.isForeign) m.push({ key: 'invoice.einvoiceScenario', label: 'İhracat faturası yalnız yurt dışı müşteriye kesilir (müşteri kartında "Yurt dışı müşteri" işaretli olmalı)', href: cHref });
    if (kind === 'EARSIV') m.push({ key: 'invoice.einvoiceScenario', label: 'İhracat faturası e-Arşiv olarak kesilemez', href: iHref });
    const noGtip = inv.items.filter(it => !/^\d{12}$/.test(it.gtip ?? ''));
    if (noGtip.length) m.push({ key: 'items.gtip', label: `12 haneli GTİP (gümrük tarife no) eksik kalemler: ${noGtip.map(it => it.description).slice(0, 5).join(', ')}. Ürün kartına GTİP girip satışı yeniden kaydedin`, href: noGtip[0].productId ? `/products/${noGtip[0].productId}` : iHref });
    if (!inv.exportDeliveryTerms) m.push({ key: 'invoice.exportDeliveryTerms', label: 'Teslim şartı (ör. FOB, CIF, EXW)', href: iHref });
    if (!inv.exportTransportMode) m.push({ key: 'invoice.exportTransportMode', label: 'Taşıma şekli (karayolu, denizyolu…)', href: iHref });
    if (!inv.exportPackageType) m.push({ key: 'invoice.exportPackageType', label: 'Kap cinsi (koli, palet…)', href: iHref });
    if (!inv.exportPackageCount) m.push({ key: 'invoice.exportPackageCount', label: 'Kap adedi', href: iHref });
  }
  if (inv.date.getTime() > Date.now() + 24 * 3600_000) m.push({ key: 'invoice.date', label: 'Fatura tarihi ileri bir tarih olamaz', href: `/invoices/${inv.id}` });
  if (inv.isReturn && (!ref?.documentNo || !ref?.date)) m.push({ key: 'ref', label: 'İade edilen faturanın numarası ve tarihi', href: `/invoices/${inv.id}` });
  return m;
}

/** Müşteri e-Fatura mükellefi mi (30 günlük önbellek; eskiyse entegratöre sorulur) */
async function resolveKind(inv: Loaded, settings: any): Promise<{ kind: DocKind; alias: string | null }> {
  const c = inv.customer;
  // İhracat: Gümrük'ün posta kutusuna e-Fatura (mükellef sorgusu yok)
  if (c.isForeign && inv.einvoiceScenario === 'IHRACAT' && !inv.isReturn) return { kind: 'EFATURA', alias: CUSTOMS_ALIAS };
  // Yurt dışı alıcı e-Fatura mükellefi olamaz: e-Arşiv (yabancı alıcı)
  if (c.isForeign) return { kind: 'EARSIV', alias: null };
  const taxId = (c.taxId ?? '').replace(/\s/g, '');
  const fresh = c.einvoiceCheckedAt && Date.now() - c.einvoiceCheckedAt.getTime() < CHECK_TTL && c.einvoiceUser !== null;
  let isUser = !!c.einvoiceUser, alias = c.einvoiceAlias;
  if (!fresh) {
    const r = await getProvider(settings).checkUser(taxId);
    isUser = r.isUser; alias = r.alias ?? null;
    await prisma.customer.update({ where: { id: c.id }, data: { einvoiceUser: isUser, einvoiceAlias: alias, einvoiceCheckedAt: new Date() } });
  }
  return isUser ? { kind: 'EFATURA', alias } : { kind: 'EARSIV', alias: null };
}

/** XML girdisi (veritabanından okunan fatura + ayarlar) */
export async function docInput(inv: Loaded, settings: any, doc: { kind: DocKind; documentNo: string; uuid: string; alias: string | null; refDocumentNo?: string | null; refDate?: Date | null }, opts: { replacesDespatch?: boolean; rateNote?: string | null } = {}): Promise<DocInput> {
  const c = inv.customer, co = inv.company;
  let exchangeRate: number | null = null;
  if (inv.currency !== 'TRY') {
    exchangeRate = await rateOn(inv.currency, inv.date.toISOString().slice(0, 10)).catch(() => null);
    if (!exchangeRate) exchangeRate = inv.currency === 'EUR' ? co.eurToTry : co.usdToTry;
  }
  const notes: string[] = [];
  // Dövizli satışta pencerede seçilen kur bilgisi (ör. "1 USD = 50,49360 TL")
  if (opts.rateNote) notes.push(opts.rateNote);
  // G-37: irsaliyesi kesilmeyen ve mal faturayla teslim edilen satış
  if (opts.replacesDespatch && !inv.irsaliyeNo) notes.push(REPLACES_DESPATCH_NOTE);
  if (settings?.invoiceFooterText) notes.push(settings.invoiceFooterText);
  if ((settings?.showSaleNote ?? true) && inv.notes) notes.push(inv.notes);
  if (settings?.showBalance) {
    const bal = await customerBalanceOf(co.id, c.id);
    notes.push(`Güncel bakiye: ${bal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c.currency}`);
  }
  // Banka bilgisi Ayarlar'da JSON saklanır; faturada her hesap okunur bir satır olarak yazılır
  if ((settings?.showBankInfo ?? true) && co.bankInfo) notes.push(...bankInfoLines(co.bankInfo));
  const exportDoc = doc.kind === 'EFATURA' && c.isForeign && inv.einvoiceScenario === 'IHRACAT' && !inv.isReturn;
  if (c.isForeign && !exportDoc) notes.push(`Alıcı: ${c.name}${c.taxId ? ` · Tax No: ${c.taxId}` : ''} · ${[c.city, c.country].filter(Boolean).join(' / ')}`);
  // Yasal açıklama (istisna / ihraç kayıtlı / tevkifat) notların başına
  const type = (inv.isReturn ? 'SATIS' : inv.einvoiceType) as EInvoiceType;
  const legal = legalNote({ ...inv, einvoiceType: type }, settings?.exemptionNotes as any);
  // İstisna / ihraç kayıtlıda metin "Vergi İstisna Muafiyet Sebebi" olarak basılır (TaxExemptionReason); nota ayrıca yazılmaz
  if (legal && type === 'TEVKIFAT') notes.unshift(legal);
  const showCode = settings?.showProductCode ?? true;
  return {
    documentNo: doc.documentNo,
    uuid: doc.uuid,
    kind: doc.kind as DocInput['kind'],
    isReturn: inv.isReturn,
    issuedAt: inv.date,
    currency: inv.currency,
    exchangeRate,
    vatRate: inv.vatRate,
    alias: doc.alias,
    scenario: inv.einvoiceScenario === 'TICARI' ? 'TICARI' : exportDoc ? 'IHRACAT' : 'TEMEL',
    type,
    exemption: hasExemptionCode(type) && inv.exemptionCode
      ? { code: inv.exemptionCode, reason: legal || codeName(type, inv.exemptionCode) || inv.exemptionCode } : null,
    withholding: type === 'TEVKIFAT' && inv.withholdingCode && inv.withholdingRate ? { code: inv.withholdingCode, rate: inv.withholdingRate } : null,
    dueDate: inv.dueDate,
    sender: {
      taxId: (co.taxId ?? '').replace(/\s/g, ''), name: co.name, taxOffice: co.taxOffice, address: co.address,
      city: co.city, district: co.district, email: co.email, phone: co.phone, website: co.website,
    },
    // İhracat: alıcı tarafı Gümrük, yabancı alıcı BuyerCustomerParty
    receiver: exportDoc ? { ...CUSTOMS_PARTY } : c.isForeign ? {
      // GİB: Türk vergi numarası olmayan yabancı alıcı
      taxId: FOREIGN_BUYER_VKN, name: c.name, taxOffice: null, address: c.address,
      city: c.city, district: c.district || c.city, postalCode: c.postalCode, country: c.country, email: c.email, phone: c.phone,
    } : {
      taxId: (c.taxId ?? '').replace(/\s/g, ''), name: c.name, taxOffice: c.taxOffice, address: c.address,
      city: c.city, district: c.district, country: c.country, email: c.email, phone: c.phone,
    },
    lines: inv.items.map(shownLine).map((it) => {
      const sz = sizesText(it.sizes as any);
      const note = [sz ? `Numaralar: ${sz}` : '', it.notes ?? ''].filter(Boolean).join(' · ');
      return {
        name: it.description, code: showCode ? it.product?.code ?? null : null,
        quantity: it.quantity, unit: it.unit, unitPrice: it.unitPrice, discount: it.discount, note: note || null, gtip: it.gtip,
      };
    }),
    buyer: exportDoc ? {
      taxId: (c.taxId ?? '').trim(), name: c.name, address: c.address, city: c.city, district: c.district || c.city,
      postalCode: c.postalCode, country: c.country, email: c.email, phone: c.phone,
    } : null,
    exportInfo: exportDoc ? {
      deliveryTerms: inv.exportDeliveryTerms, transportMode: inv.exportTransportMode,
      packageType: inv.exportPackageType, packageCount: inv.exportPackageCount,
    } : null,
    notes,
    ref: inv.isReturn && doc.refDocumentNo && doc.refDate ? { documentNo: doc.refDocumentNo, date: doc.refDate } : null,
    despatch: inv.irsaliyeNo ? { no: inv.irsaliyeNo, date: inv.sevkTarihi ?? inv.date } : null,
  };
}


/** Dövizli satışın kuru (önce satış günü TCMB kuru, yoksa firma kuru); TL satışta null */
async function saleRate(inv: Loaded): Promise<number | null> {
  if (inv.currency === 'TRY') return null;
  const r = await rateOn(inv.currency, inv.date.toISOString().slice(0, 10)).catch(() => null);
  return r || (inv.currency === 'EUR' ? inv.company.eurToTry : inv.company.usdToTry) || null;
}

/** Pencerede gösterilen kur bilgisi önerisi */
export async function rateNoteFor(inv: Loaded): Promise<string | null> {
  const r = await saleRate(inv);
  return r ? `1 ${inv.currency} = ${r.toLocaleString('tr-TR', { minimumFractionDigits: 5, maximumFractionDigits: 5 })} TL` : null;
}

/** Gövdedeki kur bilgisi metni (boşsa yazılmaz) */
export function parseRateNote(body: any): string | null {
  return typeof body?.rateNote === 'string' && body.rateNote.trim() ? body.rateNote.trim().replace(/\s+/g, ' ').slice(0, 300) : null;
}

/**
 * Pencerede seçilen fatura türünü (tip, senaryo, kodlar, KDV oranı) satışa uygular: tutarlar mevcut kalemlerle yeniden
 * hesaplanır (istisnada KDV %0, tevkifat, ihraç kayıtlı), ödeme durumu yeni toplama göre güncellenir. Kalem ve stok değişmez.
 */
export async function applySaleTax(inv: Loaded, body: any): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = body?.tax && typeof body.tax === 'object' ? body.tax : {};
  const v = validateInvoiceInput({
    ...t,
    vatRate: body?.vatRate ?? inv.vatRate,
    items: inv.items.map(it => ({ description: it.description, productId: it.productId, quantity: it.quantity, unitPrice: it.unitPrice, discount: it.discount, notes: it.notes, gtip: it.gtip, entered: it.entered })),
  }, { defaultVatRate: inv.vatRate, taxFallback: inv as any, isReturn: false });
  if (!v.ok) return v;
  const { subtotal, vatRate, vatAmount, total, tax } = v;
  // Kodsuz tip satışa yazılmaz (yoksa gönderim eksik bilgiyle durur, satış yarım kalır)
  if (hasExemptionCode(tax.einvoiceType) && !tax.exemptionCode) return { ok: false, error: tax.einvoiceType === 'IHRACKAYITLI' ? 'İhraç kayıtlı satış kodunu seçin' : 'İstisna kodunu seçin' };
  if (tax.einvoiceType === 'TEVKIFAT' && (!tax.withholdingCode || !tax.withholdingRate)) return { ok: false, error: 'Tevkifat kodunu ve oranını seçin' };
  // İhracat: teslim şartı, taşıma şekli, kap cinsi ve adedi (diğer senaryolarda temizlenir)
  const ex = parseExportInfo(t, inv);
  if (!ex.ok) return ex;
  const exportData = tax.einvoiceScenario === 'IHRACAT'
    ? { exportDeliveryTerms: ex.info.deliveryTerms, exportTransportMode: ex.info.transportMode, exportPackageType: ex.info.packageType, exportPackageCount: ex.info.packageCount }
    : { exportDeliveryTerms: null, exportTransportMode: null, exportPackageType: null, exportPackageCount: null };
  const paid = inv.paidAmount;
  const status = ['CANCELLED', 'DRAFT'].includes(inv.status) ? inv.status : paid <= 0 ? 'PENDING' : paid < total - 0.005 ? 'PARTIAL' : 'PAID';
  await prisma.invoice.update({ where: { id: inv.id }, data: { subtotal, vatRate, vatAmount, total, ...tax, ...exportData, status: status as any } });
  return { ok: true };
}

export function parseRef(body: any): { documentNo: string | null; date: Date | null } {
  const documentNo = typeof body?.refDocumentNo === 'string' ? body.refDocumentNo.trim().toUpperCase().slice(0, 40) : '';
  const d = typeof body?.refDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.refDate) ? new Date(`${body.refDate.slice(0, 10)}T12:00:00.000Z`) : null;
  return { documentNo: documentNo || null, date: d && !isNaN(d.getTime()) ? d : null };
}

/** Gönderim öncesi özet (tür + eksikler); entegratöre belge göndermez */
export async function previewSend(user: User, invoiceId: string) {
  const inv = await loadForSend(user.companyId, invoiceId);
  if (!inv) return null;
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  const c = inv.customer;
  const kind: DocKind | null = c.isForeign ? (inv.einvoiceScenario === 'IHRACAT' && !inv.isReturn ? 'EFATURA' : 'EARSIV') : c.einvoiceUser === true ? 'EFATURA' : c.einvoiceUser === false ? 'EARSIV' : null;
  return {
    configured: process.env.EINVOICE_MOCK === '1' ? !!settings : !!credentials(settings),
    customerId: c.id,
    // Pencerede tür seçimi ve tutar önizlemesi için satışın tutarları ve kayıtlı türü
    sale: {
      subtotal: inv.subtotal, vatRate: inv.vatRate, vatAmount: inv.vatAmount, total: inv.total, currency: inv.currency,
      einvoiceScenario: inv.einvoiceScenario, einvoiceType: inv.einvoiceType, exemptionCode: inv.exemptionCode,
      withholdingCode: inv.withholdingCode, withholdingRate: inv.withholdingRate, exemptionNote: inv.exemptionNote,
      exportDeliveryTerms: inv.exportDeliveryTerms, exportTransportMode: inv.exportTransportMode,
      exportPackageType: inv.exportPackageType, exportPackageCount: inv.exportPackageCount,
    },
    // Yurt dışı müşteri: pencerede İhracat / e-Arşiv seçimi; GTİP'i eksik kalemler
    isForeign: c.isForeign,
    items: inv.items.map(it => ({ id: it.id, description: it.description, productId: it.productId, gtip: it.gtip })),
    rateNote: await rateNoteFor(inv),
    exemptionNotes: settings?.exemptionNotes ?? null,
    kind,
    checkedAt: c.einvoiceCheckedAt,
    missing: missingFields(inv, { documentNo: 'x', date: new Date() }, kind).filter((x) => x.key !== 'ref'),
    needsRef: inv.isReturn,
    edocument: inv.edocument,
    testMode: !!settings?.testMode,
    // G-37: irsaliye durumu (irsaliyesiz satışta e-Fatura öncesi uyarı)
    irsaliyeNo: inv.irsaliyeNo,
    warnNoDespatch: settings?.warnNoDespatch ?? true,
  };
}

export async function sendInvoiceDoc(user: User, invoiceId: string, body: any): Promise<{ ok: true; doc: any } | Fail> {
  let inv = await loadForSend(user.companyId, invoiceId);
  if (!inv) return { ok: false, status: 404, error: 'Fatura bulunamadı' };
  const existing = inv.edocument;
  if (existing && (LOCKING_STATUSES as readonly string[]).includes(existing.status)) {
    return { ok: false, status: 409, error: `Bu satışın e-belgesi zaten gönderildi (${existing.documentNo})` };
  }
  // Pencerede seçilen fatura türü önce satışa yazılır (tutarlar yeniden hesaplanır)
  if (!inv.isReturn && body?.tax && typeof body.tax === 'object') {
    // e-Arşiv alıcısına uymayan tür satışa yazılmadan reddedilir
    const toExport = body.tax.einvoiceScenario === 'IHRACAT';
    if (toExport && !inv.customer.isForeign) return { ok: false, status: 422, error: 'İhracat faturası yalnız yurt dışı müşteriye kesilir' };
    if (toExport && existing?.status === 'ERROR' && existing.kind === 'EARSIV') return { ok: false, status: 422, error: 'Bu satışın hata almış e-Arşiv belgesi var; ihracat faturası olarak gönderilemez' };
    const knownKind = existing?.status === 'ERROR' ? existing.kind : toExport ? 'EFATURA' : (inv.customer.isForeign || inv.customer.einvoiceUser === false) ? 'EARSIV' : null;
    if (knownKind === 'EARSIV' && (body.tax.einvoiceScenario === 'TICARI' || body.tax.einvoiceType === 'IHRACKAYITLI')) {
      return { ok: false, status: 422, error: body.tax.einvoiceType === 'IHRACKAYITLI' ? 'İhraç kayıtlı fatura e-Arşiv olarak kesilemez' : 'Ticari fatura yalnız e-Fatura mükellefine kesilir' };
    }
    const a = await applySaleTax(inv, body);
    if (!a.ok) return { ok: false, status: 400, error: a.error };
    inv = (await loadForSend(user.companyId, invoiceId))!;
  }
  const sale = inv;
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  if (process.env.EINVOICE_MOCK !== '1' && !credentials(settings)) {
    return { ok: false, status: 400, error: 'Entegratör bilgileri girilmemiş: Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri' };
  }
  const bodyRef = parseRef(body);
  const ref = inv.isReturn
    ? { documentNo: bodyRef.documentNo ?? existing?.refDocumentNo ?? null, date: bodyRef.date ?? existing?.refDate ?? null }
    : null;
  const missing = missingFields(inv, ref);
  if (missing.length) return { ok: false, status: 422, error: 'e-Belge için eksik bilgiler var', missing };

  let kind: DocKind, alias: string | null;
  try {
    if (existing?.status === 'ERROR') {
      kind = existing.kind as DocKind;
      alias = kind === 'EFATURA' ? (await resolveKind(inv, settings)).alias ?? inv.customer.einvoiceAlias : null;
    } else {
      ({ kind, alias } = await resolveKind(inv, settings));
    }
  } catch (e: any) {
    return { ok: false, status: 502, error: e instanceof EInvoiceError ? `Mükellef sorgusu yapılamadı: ${e.message}` : 'Mükellef sorgusu yapılamadı' };
  }
  const kindMissing = missingFields(inv, ref, kind).filter(x => x.key === 'invoice.einvoiceType' || x.key === 'invoice.einvoiceScenario');
  if (kindMissing.length) return { ok: false, status: 422, error: 'e-Belge için eksik bilgiler var', missing: kindMissing };

  // Sıradaki numara entegratördeki ve elle girilen son numaradan geriye gitmez (portaldan kesilen belgeler, G-36)
  const series = seriesFor(kind, settings);
  const year = trYear(inv.date);
  const floor = await sequenceFloor(getProvider(settings), settings, kind, docPrefix(series, year));

  // Belge kaydı: hata almış kayıt aynı numarayla yeniden kuyruğa alınır (numarası entegratördeki son numaranın gerisinde
  // kaldıysa yenisini alır); red/iptal edilmiş kayıt geçmişte kalır, yeni numara alınır
  let doc: any;
  try {
    doc = await prisma.$transaction(async (tx) => {
      if (existing?.status === 'ERROR') {
        const n = await tx.eDocument.updateMany({ where: { id: existing.id, status: 'ERROR' }, data: { status: 'QUEUED', refDocumentNo: ref?.documentNo ?? null, refDate: ref?.date ?? null } });
        if (!n.count) throw new EInvoiceError('Belge şu an gönderiliyor', 'BUSY');
        const behind = existing.kind === kind && seqOf(existing.documentNo, docPrefix(series, year)) > 0
          && seqOf(existing.documentNo, docPrefix(series, year)) <= floor;
        if (behind) {
          return tx.eDocument.update({ where: { id: existing.id }, data: { documentNo: await nextDocNo(tx, user.companyId, series, year, floor) } });
        }
        return tx.eDocument.findUniqueOrThrow({ where: { id: existing.id } });
      }
      if (existing) await tx.eDocument.update({ where: { id: existing.id }, data: { invoiceId: null } });
      const documentNo = await nextDocNo(tx, user.companyId, series, year, floor);
      return tx.eDocument.create({
        data: {
          companyId: user.companyId, kind, profile: kind === 'EARSIV' ? 'EARSIVFATURA' : sale.isReturn ? 'TEMELFATURA' : sale.einvoiceScenario === 'TICARI' ? 'TICARIFATURA' : sale.einvoiceScenario === 'IHRACAT' ? 'IHRACAT' : 'TEMELFATURA',
          invoiceId: sale.id, uuid: randomUUID(), documentNo, status: 'QUEUED', createdById: user.id,
          refDocumentNo: ref?.documentNo ?? null, refDate: ref?.date ?? null,
        },
      });
    });
  } catch (e: any) {
    if (e instanceof EInvoiceError) return { ok: false, status: 409, error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as any)?.target ?? '');
      // Aynı anda iki gönderim ya da numara çakışması: kullanıcı tekrar denesin
      return { ok: false, status: 409, error: target.includes('invoiceId') ? 'Bu satış şu an gönderiliyor' : 'Belge numarası çakıştı; tekrar deneyin' };
    }
    throw e;
  }

  let status = 'SENT', code: string | null = null, message: string | null = null;
  try {
    const input = await docInput(inv, settings, { kind, documentNo: doc.documentNo, uuid: doc.uuid, alias, refDocumentNo: doc.refDocumentNo, refDate: doc.refDate }, { replacesDespatch: body?.despatchNote === 'REPLACES', rateNote: parseRateNote(body) });
    const r = await getProvider(settings).send(kind, input, { alias });
    code = r.code ?? null; message = r.message ?? null;
  } catch (e: any) {
    status = 'ERROR';
    code = e instanceof EInvoiceError ? e.code ?? null : 'INTERNAL';
    message = e instanceof EInvoiceError ? e.message : 'Beklenmeyen hata';
    if (!(e instanceof EInvoiceError)) console.error('einvoice send', e);
  }
  const saved = await prisma.eDocument.update({
    where: { id: doc.id },
    data: { status, providerCode: code, message, attempts: { increment: 1 }, sentAt: status === 'SENT' ? new Date() : undefined },
  });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name ?? undefined,
    action: status === 'SENT' ? 'CREATE' : 'ERROR', entity: 'EDocument', entityId: saved.id,
    detail: `${kind === 'EFATURA' ? 'e-Fatura' : 'e-Arşiv'} ${saved.documentNo} (${inv.invoiceNo}): ${status}${message ? ` - ${message}` : ''}`,
  });
  return { ok: true, doc: saved };
}
