// Satış / iade faturasından UBL-TR 1.2 Invoice (Invoice-2). Saf fonksiyon: veritabanına dokunmaz, birim testli.
// Uyumsoft gibi UBL alan entegratörler için (n11faturam kendi "Invoices" biçimini alır: invoice-doc.ts). Aynı DocInput ve
// aynı tutar hesabı (computeTotals) kullanılır. Eleman sırası UBL 2.1 Invoice şemasıyla aynıdır. İmzayı entegratör atar.
import { countryCode } from '@/lib/countries';
import { round2 } from '@/lib/money';
import { NON_EXEMPT_ZERO_VAT, codeName, forcesZeroVat, hasExemptionCode, vatNotCollected, type EInvoiceType } from './codes';
import { amountInWords } from './amount-words';
import { computeTotals, splitPersonName, unitCode, type DocInput, type DocParty } from './invoice-doc';

export const UBL_NS = {
  invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** <tag attr="…">metin</tag>; değer boşsa hiç yazılmaz */
const el = (tag: string, v: string | number | null | undefined, attrs?: Record<string, string>) => {
  if (v === null || v === undefined || v === '') return '';
  const a = attrs ? Object.entries(attrs).map(([k, x]) => ` ${k}="${esc(x)}"`).join('') : '';
  return `<${tag}${a}>${typeof v === 'number' ? String(v) : esc(v)}</${tag}>`;
};
/** İç içe eleman: içerik boşsa yazılmaz */
const wrap = (tag: string, ...inner: string[]) => {
  const s = inner.join('');
  return s ? `<${tag}>${s}</${tag}>` : '';
};

// Türkiye saati (UTC+3, yaz saati yok)
const trDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const trTime = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(11, 19);
const day = (d: Date) => d.toISOString().slice(0, 10);
const qty = (n: number) => String(Math.round(n * 1000) / 1000);

const isPerson = (taxId: string) => /^\d{11}$/.test(taxId);

function address(p: DocParty) {
  return wrap('cac:PostalAddress',
    el('cbc:StreetName', p.address),
    el('cbc:CitySubdivisionName', p.district),
    el('cbc:CityName', p.city),
    el('cbc:PostalZone', p.postalCode),
    wrap('cac:Country', el('cbc:IdentificationCode', countryCode(p.country) ?? 'TR'), el('cbc:Name', p.country || 'Türkiye')),
  );
}

function party(p: DocParty) {
  const person = isPerson(p.taxId) ? splitPersonName(p.name) : null;
  return wrap('cac:Party',
    el('cbc:WebsiteURI', p.website),
    wrap('cac:PartyIdentification', el('cbc:ID', p.taxId, { schemeID: person ? 'TCKN' : 'VKN' })),
    person ? '' : wrap('cac:PartyName', el('cbc:Name', p.name)),
    address(p),
    p.taxOffice ? wrap('cac:PartyTaxScheme', wrap('cac:TaxScheme', el('cbc:Name', p.taxOffice))) : '',
    (p.phone || p.email) ? wrap('cac:Contact', el('cbc:Telephone', p.phone), el('cbc:ElectronicMail', p.email)) : '',
    person ? wrap('cac:Person', el('cbc:FirstName', person.first), el('cbc:FamilyName', person.family)) : '',
  );
}

/** İHRACAT: yabancı alıcı (PARTYTYPE=EXPORT); vergi / şirket no PartyLegalEntity/CompanyID'de */
function buyerParty(p: DocParty) {
  return wrap('cac:Party',
    wrap('cac:PartyIdentification', el('cbc:ID', 'EXPORT', { schemeID: 'PARTYTYPE' })),
    wrap('cac:PartyName', el('cbc:Name', p.name)),
    address(p),
    wrap('cac:PartyLegalEntity', el('cbc:RegistrationName', p.name), el('cbc:CompanyID', p.taxId || p.name)),
    (p.phone || p.email) ? wrap('cac:Contact', el('cbc:Telephone', p.phone), el('cbc:ElectronicMail', p.email)) : '',
  );
}

/** İHRACAT kalem teslimi: teslim adresi (alıcı), Incoterms, GTİP, taşıma şekli, kap */
function exportDelivery(d: DocInput, gtip: string | null | undefined) {
  const x = d.exportInfo;
  const b = d.buyer ?? d.receiver;
  const count = x?.packageCount ?? null;
  return wrap('cac:Delivery',
    wrap('cac:DeliveryAddress',
      el('cbc:StreetName', b.address), el('cbc:CitySubdivisionName', b.district || b.city), el('cbc:CityName', b.city),
      el('cbc:PostalZone', b.postalCode),
      wrap('cac:Country', el('cbc:IdentificationCode', countryCode(b.country)), el('cbc:Name', b.country))),
    x?.deliveryTerms ? wrap('cac:DeliveryTerms', el('cbc:ID', x.deliveryTerms, { schemeID: 'INCOTERMS' })) : '',
    wrap('cac:Shipment',
      el('cbc:ID', '1'),
      wrap('cac:GoodsItem', el('cbc:RequiredCustomsID', gtip)),
      x?.transportMode ? wrap('cac:ShipmentStage', el('cbc:TransportModeCode', x.transportMode)) : '',
      x?.packageType || count ? wrap('cac:TransportHandlingUnit', wrap('cac:ActualPackage',
        el('cbc:ID', count && count > 1 ? `1-${count}` : '1'),
        el('cbc:Quantity', count ?? 1),
        el('cbc:PackagingTypeCode', x?.packageType))) : ''));
}

/** Ödenecek tutar + profil + tip (testte ve gönderimde aynı) */
export function invoiceProfile(d: Pick<DocInput, 'kind' | 'scenario' | 'isReturn' | 'type'>) {
  const type: EInvoiceType = d.type ?? 'SATIS';
  if (d.kind === 'EFATURA' && d.scenario === 'IHRACAT' && !d.isReturn) return { profile: 'IHRACAT', typeCode: 'ISTISNA' };
  return {
    profile: d.kind === 'EARSIV' ? 'EARSIVFATURA' : d.scenario === 'TICARI' && !d.isReturn ? 'TICARIFATURA' : 'TEMELFATURA',
    typeCode: d.isReturn ? 'IADE' : type,
  };
}

/**
 * Faturanın UBL içeriği (kök elemanın çocukları). `buildInvoiceUbl` bağımsız belge üretir; Uyumsoft SOAP isteğinde aynı
 * içerik InvoiceInfo/Invoice elemanına yazılır.
 */
export function invoiceUblContent(d: DocInput): string {
  const cur = d.currency || 'TRY';
  const type: EInvoiceType = d.type ?? 'SATIS';
  const vatRate = forcesZeroVat(type) ? 0 : d.vatRate;
  // KDV %0 satış/iade (istisna değil): GİB muafiyet sebebi ister → 351
  const ex = hasExemptionCode(type) ? d.exemption ?? null
    : (type === 'SATIS' && vatRate === 0) ? { code: NON_EXEMPT_ZERO_VAT.code, reason: NON_EXEMPT_ZERO_VAT.reason } : null;
  const wh = type === 'TEVKIFAT' ? d.withholding ?? null : null;
  const t = computeTotals(d.lines, vatRate, wh?.rate, vatNotCollected(type));
  const { profile, typeCode } = invoiceProfile(d);
  const isExport = profile === 'IHRACAT';
  const money = (v: number) => round2(v).toFixed(2);
  const amt = (tag: string, v: number) => el(tag, money(v), { currencyID: cur });

  const kdvCategory = wrap('cac:TaxCategory',
    ex ? el('cbc:TaxExemptionReasonCode', ex.code) : '',
    ex ? el('cbc:TaxExemptionReason', ex.reason) : '',
    wrap('cac:TaxScheme', el('cbc:Name', 'KDV'), el('cbc:TaxTypeCode', '0015')),
  );
  const kdvSubtotal = (base: number, tax: number) => wrap('cac:TaxSubtotal',
    amt('cbc:TaxableAmount', base), amt('cbc:TaxAmount', tax),
    el('cbc:CalculationSequenceNumeric', '1'), el('cbc:Percent', String(vatRate)), kdvCategory);

  const lines = d.lines.map((l, i) => {
    const r = t.rows[i];
    const disc = Number(l.discount) || 0;
    return wrap('cac:InvoiceLine',
      el('cbc:ID', i + 1),
      el('cbc:Note', l.note),
      el('cbc:InvoicedQuantity', qty(l.quantity), { unitCode: unitCode(l.unit) }),
      amt('cbc:LineExtensionAmount', r.net),
      // İhracat: kalemde teslim bilgileri. İhraç kayıtlı 702: kalemde GTİP (GoodsItem/RequiredCustomsID)
      isExport ? exportDelivery(d, l.gtip) : type === 'IHRACKAYITLI' && l.gtip
        ? wrap('cac:Delivery', wrap('cac:Shipment', el('cbc:ID', '1'), wrap('cac:GoodsItem', el('cbc:RequiredCustomsID', l.gtip))))
        : '',
      disc > 0 ? wrap('cac:AllowanceCharge',
        el('cbc:ChargeIndicator', 'false'),
        el('cbc:AllowanceChargeReason', 'İskonto'),
        el('cbc:MultiplierFactorNumeric', String(round2(disc) / 100)),
        amt('cbc:Amount', r.allowance),
        amt('cbc:BaseAmount', r.gross)) : '',
      wrap('cac:TaxTotal', amt('cbc:TaxAmount', t.lineVats[i]), kdvSubtotal(r.net, t.lineVats[i])),
      wrap('cac:Item',
        el('cbc:Name', l.name),
        l.code ? wrap('cac:SellersItemIdentification', el('cbc:ID', l.code)) : '',
      ),
      wrap('cac:Price', amt('cbc:PriceAmount', l.unitPrice)),
    );
  });

  const sender = d.sender;
  return el('cbc:UBLVersionID', '2.1')
    + el('cbc:CustomizationID', 'TR1.2')
    + el('cbc:ProfileID', profile)
    + el('cbc:ID', d.documentNo)
    + el('cbc:CopyIndicator', 'false')
    + el('cbc:UUID', d.uuid.toUpperCase())
    + el('cbc:IssueDate', trDay(d.issuedAt))
    + el('cbc:IssueTime', trTime(d.issuedAt))
    + el('cbc:InvoiceTypeCode', typeCode)
    // İlk not: ödenecek tutar yazıyla
    + [amountInWords(t.payable, cur), ...(d.notes ?? []).filter(Boolean)].map((n) => el('cbc:Note', n)).join('')
    + el('cbc:DocumentCurrencyCode', cur)
    + (cur !== 'TRY' ? el('cbc:PricingCurrencyCode', cur) : '')
    + el('cbc:LineCountNumeric', d.lines.length)
    + (d.isReturn && d.ref ? wrap('cac:BillingReference', wrap('cac:InvoiceDocumentReference',
      el('cbc:ID', d.ref.documentNo), el('cbc:IssueDate', day(d.ref.date)), el('cbc:DocumentTypeCode', 'IADE'))) : '')
    + (d.despatch ? wrap('cac:DespatchDocumentReference', el('cbc:ID', d.despatch.no), el('cbc:IssueDate', day(d.despatch.date))) : '')
    + wrap('cac:Signature',
      el('cbc:ID', sender.taxId, { schemeID: 'VKN_TCKN' }),
      wrap('cac:SignatoryParty',
        wrap('cac:PartyIdentification', el('cbc:ID', sender.taxId, { schemeID: isPerson(sender.taxId) ? 'TCKN' : 'VKN' })),
        address(sender)),
      wrap('cac:DigitalSignatureAttachment', wrap('cac:ExternalReference', el('cbc:URI', `#Signature_${d.documentNo}`))))
    + wrap('cac:AccountingSupplierParty', party(sender))
    + wrap('cac:AccountingCustomerParty', party(d.receiver))
    + (isExport && d.buyer ? wrap('cac:BuyerCustomerParty', buyerParty(d.buyer)) : '')
    + (d.dueDate ? wrap('cac:PaymentMeans', el('cbc:PaymentMeansCode', '1'), el('cbc:PaymentDueDate', day(d.dueDate))) : '')
    + (cur !== 'TRY' && d.exchangeRate ? wrap('cac:PricingExchangeRate',
      el('cbc:SourceCurrencyCode', cur), el('cbc:TargetCurrencyCode', 'TRY'),
      el('cbc:CalculationRate', String(d.exchangeRate)), el('cbc:Date', trDay(d.issuedAt))) : '')
    + wrap('cac:TaxTotal', amt('cbc:TaxAmount', t.vat), kdvSubtotal(t.subtotal, t.vat))
    + (wh ? wrap('cac:WithholdingTaxTotal', amt('cbc:TaxAmount', t.withheld), wrap('cac:TaxSubtotal',
      amt('cbc:TaxableAmount', t.vat), amt('cbc:TaxAmount', t.withheld),
      el('cbc:CalculationSequenceNumeric', '1'), el('cbc:Percent', String(wh.rate * 10)),
      wrap('cac:TaxCategory', wrap('cac:TaxScheme', el('cbc:Name', codeName('TEVKIFAT', wh.code) || 'KDV Tevkifatı'), el('cbc:TaxTypeCode', wh.code)))))
      : '')
    + wrap('cac:LegalMonetaryTotal',
      amt('cbc:LineExtensionAmount', t.subtotal),
      amt('cbc:TaxExclusiveAmount', t.subtotal),
      amt('cbc:TaxInclusiveAmount', t.total),
      amt('cbc:AllowanceTotalAmount', 0),
      amt('cbc:PayableAmount', t.payable))
    + lines.join('');
}

/**
 * Bağımsız UBL-TR fatura belgesi. `withExtensions`: imza yeri (ext:UBLExtensions) boş olarak eklenir; Digital Planet'e UBL
 * gönderiminde (FileType UBL) e-İrsaliyedeki gibi imzayı entegratör bu alana atar.
 */
export function buildInvoiceUbl(d: DocInput, opts: { withExtensions?: boolean } = {}): string {
  const ext = opts.withExtensions;
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + `<Invoice xmlns="${UBL_NS.invoice}" xmlns:cac="${UBL_NS.cac}" xmlns:cbc="${UBL_NS.cbc}"`
    + (ext ? ' xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">' : '>')
    + (ext ? '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>' : '')
    + invoiceUblContent(d)
    + '</Invoice>';
}
