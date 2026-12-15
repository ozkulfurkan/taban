// Sevk fişinden UBL-TR e-İrsaliye (DespatchAdvice-2) XML'i. Saf fonksiyon: veritabanına dokunmaz, birim testli.
// Fiyat yazılmaz (kullanıcı kararı: fiyatsız irsaliye). İmzayı entegratör (Digital Planet) atar; cac:Signature
// yalnız imzalayan tarafı bildirir. Eleman sırası UBL 2.1 DespatchAdvice şemasıyla aynıdır.
import { countryCode } from '@/lib/countries';
import { splitPersonName, unitCode, type DocParty } from './invoice-doc';

export type DespatchLineInput = { name: string; code?: string | null; quantity: number; unit?: string | null; note?: string | null };

export type DespatchInput = {
  documentNo: string;
  uuid: string;
  /** Düzenleme zamanı (gönderim anı) */
  issuedAt: Date;
  /** Fiili sevk zamanı */
  despatchAt: Date;
  sender: DocParty;
  receiver: DocParty;
  plate: string;
  driver: { name: string; tckn: string };
  /** Dorse plakası (isteğe bağlı) */
  trailerPlate?: string | null;
  lines: DespatchLineInput[];
  notes?: string[];
  /** Sipariş numarası (varsa) */
  orderNo?: string | null;
  /** Taşıyıcı firma (isteğe bağlı; VKN/TCKN, unvan, il, ilçe) */
  carrier?: { taxId: string; name: string; city: string; district: string } | null;
  /** Önceden düzenlenmiş fatura (isteğe bağlı) */
  invoiceRef?: { no: string; date: Date } | null;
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

const qty = (n: number) => String(Math.round(n * 1000) / 1000);

function address(p: DocParty) {
  return wrap('cac:PostalAddress',
    el('cbc:StreetName', p.address),
    el('cbc:CitySubdivisionName', p.district),
    el('cbc:CityName', p.city),
    el('cbc:PostalZone', p.postalCode),
    wrap('cac:Country', el('cbc:IdentificationCode', countryCode(p.country) ?? 'TR'), el('cbc:Name', p.country || 'Türkiye')),
  );
}

/** Taşıyıcı (cac:CarrierParty): kimlik, unvan, il / ilçe */
function carrierParty(c: NonNullable<DespatchInput['carrier']>) {
  const isPerson = /^\d{11}$/.test(c.taxId);
  return wrap('cac:CarrierParty',
    wrap('cac:PartyIdentification', el('cbc:ID', c.taxId, { schemeID: isPerson ? 'TCKN' : 'VKN' })),
    wrap('cac:PartyName', el('cbc:Name', c.name)),
    wrap('cac:PostalAddress', el('cbc:CitySubdivisionName', c.district), el('cbc:CityName', c.city), wrap('cac:Country', el('cbc:Name', 'Türkiye'))),
  );
}

function party(p: DocParty) {
  const isPerson = /^\d{11}$/.test(p.taxId);
  const person = isPerson ? splitPersonName(p.name) : null;
  return wrap('cac:Party',
    el('cbc:WebsiteURI', p.website),
    wrap('cac:PartyIdentification', el('cbc:ID', p.taxId, { schemeID: isPerson ? 'TCKN' : 'VKN' })),
    wrap('cac:PartyName', el('cbc:Name', p.name)),
    address(p),
    p.taxOffice ? wrap('cac:PartyTaxScheme', wrap('cac:TaxScheme', el('cbc:Name', p.taxOffice))) : '',
    (p.phone || p.email) ? wrap('cac:Contact', el('cbc:Telephone', p.phone), el('cbc:ElectronicMail', p.email)) : '',
    person ? wrap('cac:Person', el('cbc:FirstName', person.first), el('cbc:FamilyName', person.family)) : '',
  );
}

export function buildDespatchUbl(d: DespatchInput): string {
  const driver = splitPersonName(d.driver.name);
  const isPersonSender = /^\d{11}$/.test(d.sender.taxId);
  const lines = d.lines.map((l, i) => wrap('cac:DespatchLine',
    el('cbc:ID', i + 1),
    el('cbc:Note', l.note),
    el('cbc:DeliveredQuantity', qty(l.quantity), { unitCode: unitCode(l.unit) }),
    wrap('cac:OrderLineReference', el('cbc:LineID', i + 1)),
    wrap('cac:Item',
      el('cbc:Name', l.name),
      l.code ? wrap('cac:SellersItemIdentification', el('cbc:ID', l.code)) : '',
    ),
  ));

  return '<?xml version="1.0" encoding="UTF-8"?>'
    + '<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2"'
    + ' xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"'
    + ' xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"'
    + ' xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">'
    + '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>'
    + el('cbc:UBLVersionID', '2.1')
    + el('cbc:CustomizationID', 'TR1.2.1')
    + el('cbc:ProfileID', 'TEMELIRSALIYE')
    + el('cbc:ID', d.documentNo)
    + el('cbc:CopyIndicator', 'false')
    + el('cbc:UUID', d.uuid)
    + el('cbc:IssueDate', trDay(d.issuedAt))
    + el('cbc:IssueTime', trTime(d.issuedAt))
    + el('cbc:DespatchAdviceTypeCode', 'SEVK')
    + (d.notes ?? []).filter(Boolean).map((n) => el('cbc:Note', n)).join('')
    + el('cbc:LineCountNumeric', d.lines.length)
    + (d.orderNo ? wrap('cac:OrderReference', el('cbc:ID', d.orderNo), el('cbc:IssueDate', trDay(d.issuedAt))) : '')
    + (d.invoiceRef ? wrap('cac:AdditionalDocumentReference', el('cbc:ID', d.invoiceRef.no), el('cbc:IssueDate', trDay(d.invoiceRef.date)), el('cbc:DocumentType', 'FATURA')) : '')
    + wrap('cac:Signature',
      el('cbc:ID', d.sender.taxId, { schemeID: 'VKN_TCKN' }),
      wrap('cac:SignatoryParty',
        wrap('cac:PartyIdentification', el('cbc:ID', d.sender.taxId, { schemeID: isPersonSender ? 'TCKN' : 'VKN' })),
        address(d.sender),
      ),
      wrap('cac:DigitalSignatureAttachment', wrap('cac:ExternalReference', el('cbc:URI', `#Signature_${d.documentNo}`))),
    )
    + wrap('cac:DespatchSupplierParty', party(d.sender))
    + wrap('cac:DeliveryCustomerParty', party(d.receiver))
    + wrap('cac:Shipment',
      el('cbc:ID', '1'),
      wrap('cac:ShipmentStage',
        wrap('cac:TransportMeans', wrap('cac:RoadTransport', el('cbc:LicensePlateID', d.plate, { schemeID: 'PLAKA' }))),
        wrap('cac:DriverPerson',
          el('cbc:FirstName', driver.first),
          el('cbc:FamilyName', driver.family),
          el('cbc:Title', 'Şoför'),
          el('cbc:NationalityID', d.driver.tckn),
        ),
      ),
      wrap('cac:Delivery',
        wrap('cac:DeliveryAddress',
          el('cbc:StreetName', d.receiver.address),
          el('cbc:CitySubdivisionName', d.receiver.district),
          el('cbc:CityName', d.receiver.city),
          // GİB şematronu: teslimat adresinde posta kodu zorunlu
          el('cbc:PostalZone', d.receiver.postalCode),
          wrap('cac:Country', el('cbc:IdentificationCode', countryCode(d.receiver.country) ?? 'TR'), el('cbc:Name', d.receiver.country || 'Türkiye')),
        ),
        d.carrier ? carrierParty(d.carrier) : '',
        wrap('cac:Despatch',
          el('cbc:ActualDespatchDate', trDay(d.despatchAt)),
          el('cbc:ActualDespatchTime', trTime(d.despatchAt)),
        ),
      ),
      d.trailerPlate ? wrap('cac:TransportHandlingUnit', wrap('cac:TransportEquipment', el('cbc:ID', d.trailerPlate, { schemeID: 'DORSEPLAKA' }))) : '',
    )
    + lines.join('')
    + '</DespatchAdvice>';
}
