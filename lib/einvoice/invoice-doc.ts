// Satış faturasından Digital Planet (n11faturam) "Invoices" XML'i. Saf fonksiyon: veritabanına dokunmaz, birim testli.
// Alan sırası Digital Planet örneğiyle aynıdır (sportakal/digitalplanet SDK static/xmls/invoice.xml).
// Tutarlar lib/money.ts kuralıyla: her kalem ayrı yuvarlanır, KDV ara toplam üzerinden bir kez hesaplanır.
import { lineTotal, round2 } from '@/lib/money';
import { amountInWords } from './amount-words';
import { NON_EXEMPT_ZERO_VAT, codeName, forcesZeroVat, hasExemptionCode, vatNotCollected, withholdingAmount, type EInvoiceScenario, type EInvoiceType, type ExportInfo } from './codes';

export type DocParty = {
  taxId: string;
  name: string;
  taxOffice?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  postalCode?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
};

export type DocLine = {
  name: string;
  code?: string | null;
  quantity: number;
  unit?: string | null;
  unitPrice: number;
  discount?: number | null;
  note?: string | null;
  /** GTİP (ihraç kayıtlı, ihracat) */
  gtip?: string | null;
};

export type DocInput = {
  documentNo: string;
  uuid: string;
  kind: 'EFATURA' | 'EARSIV';
  isReturn: boolean;
  issuedAt: Date;
  currency: string;
  /** Döviz faturada 1 birim = kaç TL */
  exchangeRate?: number | null;
  vatRate: number;
  /** Alıcının e-Fatura posta kutusu etiketi (e-Fatura için) */
  alias?: string | null;
  sender: DocParty;
  receiver: DocParty;
  lines: DocLine[];
  notes?: string[];
  /** İade edilen belge */
  ref?: { documentNo: string; date: Date } | null;
  /** Sevk irsaliyesi */
  despatch?: { no: string; date: Date } | null;
  /** Vade */
  dueDate?: Date | null;
  /** e-Fatura türü (G-33). Yoksa TEMEL / SATIS. */
  scenario?: EInvoiceScenario;
  type?: EInvoiceType;
  /** İstisna / ihraç kayıtlı kodu ve yasal açıklaması (KDV %0) */
  exemption?: { code: string; reason: string } | null;
  /** Tevkifat kodu ve oranı (pay/10) */
  withholding?: { code: string; rate: number } | null;
  /** İHRACAT: yabancı alıcı (BuyerCustomerParty; taxId = alıcının kendi vergi / şirket no'su, boş olabilir). receiver Gümrük'tür. */
  buyer?: DocParty | null;
  /** İHRACAT: teslim şartı, taşıma şekli, kap cinsi ve adedi (her kalemin Delivery'sine yazılır) */
  exportInfo?: ExportInfo | null;
};

// Birim → UN/ECE Rec 20 kodu (GİB birim kod listesi)
const UNIT_CODES: Record<string, string> = {
  'çift': 'PR', cift: 'PR', pr: 'PR',
  adet: 'C62', ad: 'C62', c62: 'C62',
  kg: 'KGM', kilogram: 'KGM',
  gr: 'GRM', g: 'GRM', gram: 'GRM',
  ton: 'TNE',
  metre: 'MTR', m: 'MTR', mt: 'MTR',
  cm: 'CMT',
  'm²': 'MTK', m2: 'MTK', 'metrekare': 'MTK',
  lt: 'LTR', litre: 'LTR', l: 'LTR',
  paket: 'PA', pk: 'PA',
  koli: 'CT',
  takım: 'SET', takim: 'SET',
};

export function unitCode(unit?: string | null): string {
  if (!unit) return 'C62';
  return UNIT_CODES[unit.trim().toLocaleLowerCase('tr-TR')] || 'C62';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Node = string | number | null | undefined | false | Node[] | { [tag: string]: Node };

/** { Tag: içerik } → <Tag>içerik</Tag>. Boş değerler (null/undefined/'') yazılmaz. Dizi: aynı seviyede sırayla. */
function xml(n: Node): string {
  if (n === null || n === undefined || n === false) return '';
  if (typeof n === 'string' || typeof n === 'number') return esc(String(n));
  if (Array.isArray(n)) return n.map(xml).join('');
  return Object.entries(n).map(([tag, v]) => {
    if (v === null || v === undefined || v === '' || v === false) return '';
    if (Array.isArray(v) && v.length === 0) return '';
    return `<${tag}>${xml(v)}</${tag}>`;
  }).join('');
}

const amt = (currency: string, v: number) => ({ Currency: currency, Amount: round2(v).toFixed(2) });
const day = (d: Date) => d.toISOString().slice(0, 10);
// Türkiye saati (UTC+3, yaz saati yok)
const trTime = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(11, 19);
const trDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

/** TCKN alıcıda ad/soyad: son kelime soyad */
export function splitPersonName(full: string): { first: string; family: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { first: parts[0] || '', family: parts[0] || '' };
  return { first: parts.slice(0, -1).join(' '), family: parts[parts.length - 1] };
}

function party(p: DocParty) {
  const isPerson = /^\d{11}$/.test(p.taxId);
  const person = isPerson ? splitPersonName(p.name) : null;
  return {
    Identifications: { Identification: { Attribute: isPerson ? 'TCKN' : 'VKN', Value: p.taxId } },
    // TCKN'de PartyName yazılmaz: Digital Planet ikisi birlikte gelince UBL'e Person'ı koymuyor ve GİB şematronu
    // "TCKN ise cac:Person bulunmalıdır" hatası veriyor (n11faturam test ortamında denendi).
    PartyName: person ? null : p.name,
    Person: person ? { FirstName: person.first, FamilyName: person.family } : null,
    WebURL: p.website,
    Address: {
      Country: p.country || 'Türkiye',
      CityName: p.city,
      CitySubdivisionName: p.district,
      StreetName: p.address,
    },
    CommunicationChannels: (p.phone || p.email) ? { Telephone: p.phone, ElectronicMail: p.email } : null,
    PartyTaxScheme: p.taxOffice,
  };
}

const kdvScheme = { Name: 'KDV', TaxTypeCode: '0015' };
const kdvCategory = { TaxScheme: kdvScheme };

/** KDV vergi kategorisi; istisnada muafiyet sebebi ve kodu (KDV %0 faturada sebep zorunlu) */
function vatCategory(ex?: DocInput['exemption']) {
  if (!ex) return kdvCategory;
  return { TaxExemptionReason: ex.reason, TaxExemptionReasonCode: ex.code, TaxScheme: kdvScheme };
}

/**
 * Faturanın e-belge tutarları (XML ile aynı hesap; testte faturadaki tutarlarla karşılaştırılır).
 * Tevkifatta ödenecek = KDV dahil toplam − tevkif edilen KDV.
 */
export function computeTotals(lines: DocLine[], vatRate: number, withholdingRate?: number | null, notCollected = false) {
  const rows = lines.map((l) => {
    const gross = round2(l.quantity * l.unitPrice);
    const net = lineTotal({ quantity: l.quantity, unitPrice: l.unitPrice, discount: l.discount || 0 });
    return { gross, net, allowance: round2(gross - net) };
  });
  const subtotal = round2(rows.reduce((s, r) => s + r.net, 0));
  const vat = round2(subtotal * vatRate / 100);
  // Kalem KDV'leri: kalem bazında yuvarlanır, kuruş farkı son kaleme yazılır (toplam = belge KDV'si)
  const lineVats = rows.map((r) => round2(r.net * vatRate / 100));
  if (lineVats.length) {
    const diff = round2(vat - lineVats.reduce((s, v) => s + v, 0));
    lineVats[lineVats.length - 1] = round2(lineVats[lineVats.length - 1] + diff);
  }
  const grossSum = round2(rows.reduce((s, r) => s + r.gross, 0));
  const allowance = round2(rows.reduce((s, r) => s + r.allowance, 0));
  const withheld = withholdingAmount(vat, withholdingRate);
  const total = round2(subtotal + vat);
  // İhraç kayıtlı: KDV hesaplanır ama tahsil edilmez → ödenecek = matrah
  return { rows, lineVats, grossSum, allowance, subtotal, vat, total, withheld, payable: notCollected ? subtotal : round2(total - withheld) };
}

export function buildInvoiceXml(d: DocInput): string {
  const cur = d.currency || 'TRY';
  const type: EInvoiceType = d.type ?? 'SATIS';
  // İstisna: KDV %0. İhraç kayıtlı: KDV oranı ve tutarı yazılır, muafiyet kodu (701…) eklenir, ödenecek = matrah
  const vatRate = forcesZeroVat(type) ? 0 : d.vatRate;
  // Satış/iade faturasında KDV %0 (istisna değil): GİB muafiyet sebebi ister → 351 "İstisna olmayan diğer"
  const ex = hasExemptionCode(type) ? d.exemption ?? null
    : (type === 'SATIS' && vatRate === 0) ? { code: NON_EXEMPT_ZERO_VAT.code, reason: NON_EXEMPT_ZERO_VAT.reason } : null;
  const wh = type === 'TEVKIFAT' ? d.withholding ?? null : null;
  const t = computeTotals(d.lines, vatRate, wh?.rate, vatNotCollected(type));

  const lines = d.lines.map((l, i) => {
    const r = t.rows[i];
    const disc = Number(l.discount) || 0;
    return {
      Line: {
        ID: String(i + 1),
        Note: l.note,
        InvoicedQuantity: { UnitCode: unitCode(l.unit), Quantity: String(l.quantity) },
        LineExtensionAmount: amt(cur, r.net),
        AllowanceCharge: disc > 0 ? {
          ChargeIndicator: 'false',
          AllowanceChargeReason: 'İskonto',
          MultiplierFactorNumeric: String(round2(disc) / 100),
          ChargeAmount: amt(cur, r.allowance),
          BaseAmount: amt(cur, r.gross),
        } : null,
        TaxTotal: {
          TaxAmount: amt(cur, t.lineVats[i]),
          TaxSubTotals: {
            TaxableAmount: amt(cur, r.net),
            TaxAmount: amt(cur, t.lineVats[i]),
            CalculationSequenceNumeric: '1',
            Percent: String(vatRate),
            TaxCategory: vatCategory(ex),
          },
        },
        Item: {
          Name: l.code ? `${l.code} ${l.name}` : l.name,
          SellersItemIdentification: l.code,
          CommodityClassification: l.gtip,
        },
        Price: amt(cur, l.unitPrice),
      },
    };
  });

  const docRefs: any[] = [];
  if (d.isReturn && d.ref) {
    // İade: iade edilen satış faturası (UBL BillingReference)
    docRefs.push({ DocumentReference: { Type: 'BillingReference', ID: d.ref.documentNo, IssueDate: day(d.ref.date), DocumentType: 'IADE' } });
  }
  if (d.despatch) {
    docRefs.push({ DocumentReference: { Type: 'DespatchDocumentReference', ID: d.despatch.no, IssueDate: day(d.despatch.date) } });
  }

  const invoice = {
    ReceipentInfo: party(d.receiver),
    SenderInfo: party(d.sender),
    InvoiceInfo: {
      InvoiceID: d.documentNo,
      LineCount: String(d.lines.length),
      Scenario: d.kind === 'EARSIV' ? 'EARSIVFATURA' : d.scenario === 'TICARI' ? 'TICARIFATURA' : 'TEMELFATURA',
      IssueDate: trDay(d.issuedAt),
      IssueTime: trTime(d.issuedAt),
      InvoiceTypeCode: d.isReturn ? 'IADE' : type,
      CopyIndicator: 'false',
      UUID: d.uuid.toUpperCase(),
      Currency: { Attribute: 'DocumentCurrencyCode', Value: cur },
      PaymentMeans: d.dueDate ? { PaymentMeansCode: '1', PaymentDueDate: day(d.dueDate) } : null,
      Alias: d.kind === 'EFATURA' ? d.alias : null,
      SendingType: d.kind === 'EARSIV' ? 'ELEKTRONIK' : null,
    },
    InvoiceLines: lines,
    Taxes: {
      Withholding: 'false',
      TaxAmount: amt(cur, t.vat),
      TaxSubTotals: {
        TaxableAmount: amt(cur, t.subtotal),
        TaxAmount: amt(cur, t.vat),
        CalculationSequenceNumeric: '1',
        Percent: String(vatRate),
        TaxCategory: vatCategory(ex),
      },
    },
    InvoiceTotals: {
      LineExtensionAmount: amt(cur, t.subtotal),
      TaxExclusiveAmount: amt(cur, t.subtotal),
      TaxInclusiveAmount: amt(cur, t.total),
      AllowanceTotalAmount: amt(cur, 0),
      ChargeTotalAmount: amt(cur, 0),
      PayableRoundingAmount: amt(cur, 0),
      PayableAmount: amt(cur, t.payable),
    },
    DocumentReference: null as any,
    ExchangeRate: cur !== 'TRY' && d.exchangeRate ? {
      Type: 'TaxExchangeRate', SourceCurrencyCode: cur, TargetCurrencyCode: 'TRY',
      CalculationRate: String(d.exchangeRate), Date: trDay(d.issuedAt),
    } : null,
    // İlk not: ödenecek tutar yazıyla
    Notes: [amountInWords(t.payable, cur), ...(d.notes || []).filter(Boolean)].map((n) => ({ Note: n })),
  };

  // DocumentReference birden fazla olabilir: aynı seviyede tekrar eden etiket
  // Tevkifat: ikinci Taxes bloğu Withholding=true, vergi tipi kodu = tevkifat kodu, oran = pay×10 (UBL WithholdingTaxTotal)
  const withholdingTaxes = wh ? {
    Taxes: {
      Withholding: 'true',
      TaxAmount: amt(cur, t.withheld),
      TaxSubTotals: {
        TaxableAmount: amt(cur, t.vat),
        TaxAmount: amt(cur, t.withheld),
        CalculationSequenceNumeric: '1',
        Percent: String(wh.rate * 10),
        TaxCategory: { TaxScheme: { Name: codeName('TEVKIFAT', wh.code) || 'KDV Tevkifatı', TaxTypeCode: wh.code } },
      },
    },
  } : null;
  const { DocumentReference: _, ExchangeRate, Notes, InvoiceTotals, ...head } = invoice;
  const body = xml(head) + xml(withholdingTaxes) + xml({ InvoiceTotals }) + xml(docRefs) + xml({ ExchangeRate, Notes });
  return `<?xml version="1.0" encoding="UTF-8"?><Invoices><Version>2.1</Version><Invoice>${body}</Invoice></Invoices>`;
}
