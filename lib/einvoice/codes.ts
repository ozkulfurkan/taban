// e-Fatura türleri ve GİB kod listeleri (G-33, G-35).
// Kaynak: GİB UBL-TR Kod Listeleri V1.43 (Temmuz 2026; TaxExemptionReasonCode ve WithholdingTaxType tabloları),
// KDV Genel Uygulama Tebliği I/C-2.1.3 (kısmi tevkifat oranları). Doğrulama: Aralık 2026.
// - 650 "Diğerleri" GİB listesinden 2021'de (V1.27) kaldırıldı.
// - 308 ve 339 14.09.2026'dan beri yalnız yatırım teşvik (YTB) faturalarında geçerli; burada yok.
// Açıklama metinleri varsayılandır; firma kendi metnini E-Fatura Ayarları'ndan (EInvoiceSettings.exemptionNotes)
// ya da faturada (Invoice.exemptionNote) değiştirebilir.
// Saf modül: istemci ve sunucuda kullanılır.
import { round2 } from '@/lib/money';

export const EINVOICE_SCENARIOS = ['TEMEL', 'TICARI', 'IHRACAT'] as const;
export type EInvoiceScenario = (typeof EINVOICE_SCENARIOS)[number];
export const EINVOICE_TYPES = ['SATIS', 'ISTISNA', 'IHRACKAYITLI', 'TEVKIFAT'] as const;
export type EInvoiceType = (typeof EINVOICE_TYPES)[number];

export const SCENARIO_LABELS: Record<EInvoiceScenario, string> = { TEMEL: 'Temel fatura', TICARI: 'Ticari fatura', IHRACAT: 'İhracat' };

// İHRACAT senaryosu (GİB e-Fatura İhracat Kılavuzu): fatura Gümrük'e (Ticaret Bakanlığı) gider, yabancı alıcı
// BuyerCustomerParty'de yazılır; tür ISTISNA, kod 301 (mal ihracatı), KDV %0. Kalemde teslim şartı, GTİP, kap ve taşıma.
export const CUSTOMS_PARTY = {
  taxId: '1460415308',
  // Ad ve adres GİB İhracat Kılavuzu örneğindeki gibi
  name: 'Gümrük ve Ticaret Bakanlığı Gümrükler Genel Müdürlüğü- Bilgi İşlem Dairesi Başkanlığı',
  taxOffice: 'Ulus', district: 'Ulus', city: 'Ankara', country: 'Türkiye',
} as const;
export const CUSTOMS_ALIAS = 'urn:mail:ihracatpk@gtb.gov.tr';
export const EXPORT_EXEMPTION_CODE = '301';

/** Teslim şartları (Incoterms 2020) */
export const INCOTERMS: Array<{ code: string; name: string }> = [
  { code: 'EXW', name: 'Fabrikada teslim' }, { code: 'FCA', name: 'Taşıyıcıya teslim' },
  { code: 'FAS', name: 'Gemi doğrultusunda teslim' }, { code: 'FOB', name: 'Gemide teslim' },
  { code: 'CFR', name: 'Masraflar ve navlun' }, { code: 'CIF', name: 'Masraflar, sigorta ve navlun' },
  { code: 'CPT', name: 'Taşıma ödenmiş' }, { code: 'CIP', name: 'Taşıma ve sigorta ödenmiş' },
  { code: 'DAP', name: 'Belirtilen yerde teslim' }, { code: 'DPU', name: 'Boşaltılmış olarak teslim' },
  { code: 'DDP', name: 'Gümrük vergileri ödenmiş teslim' },
];
/** Taşıma şekli (UN/ECE Rec 19, GİB TransportModeCode) */
export const TRANSPORT_MODES: Array<{ code: string; name: string }> = [
  { code: '3', name: 'Karayolu' }, { code: '1', name: 'Denizyolu' }, { code: '4', name: 'Havayolu' },
  { code: '2', name: 'Demiryolu' }, { code: '5', name: 'Posta' }, { code: '8', name: 'İç su yolu' },
  { code: '7', name: 'Sabit taşıma tesisleri' }, { code: '9', name: 'Kendi gücüyle' },
];
/** Kap cinsi (UN/ECE Rec 21, GİB PackagingTypeCode) */
export const PACKAGE_TYPES: Array<{ code: string; name: string }> = [
  { code: 'CT', name: 'Karton koli' }, { code: 'BX', name: 'Kutu' }, { code: 'PK', name: 'Paket' },
  { code: 'PX', name: 'Palet' }, { code: 'BG', name: 'Torba / çuval' }, { code: 'CR', name: 'Kasa' },
  { code: 'BL', name: 'Balya' }, { code: 'RL', name: 'Rulo' },
];

export type ExportInfo = { deliveryTerms: string | null; transportMode: string | null; packageType: string | null; packageCount: number | null };
export const EMPTY_EXPORT: ExportInfo = { deliveryTerms: null, transportMode: null, packageType: null, packageCount: null };

/** Gövdedeki ihracat alanları (exportDeliveryTerms…); yoksa fallback. Boş alan null (eksik kontrolü send.ts'te). */
export function parseExportInfo(body: any, fallback: Partial<Record<'exportDeliveryTerms' | 'exportTransportMode' | 'exportPackageType' | 'exportPackageCount', unknown>> = {}):
  { ok: true; info: ExportInfo } | { ok: false; error: string } {
  const pick = (k: keyof typeof fallback): any => (body && body[k] !== undefined ? body[k] : fallback[k]);
  const code = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : null);
  const terms = code(pick('exportDeliveryTerms'));
  if (terms && !INCOTERMS.some(x => x.code === terms)) return { ok: false, error: 'Teslim şartı geçersiz' };
  const mode = code(pick('exportTransportMode'));
  if (mode && !TRANSPORT_MODES.some(x => x.code === mode)) return { ok: false, error: 'Taşıma şekli geçersiz' };
  const pkg = code(pick('exportPackageType'));
  if (pkg && !PACKAGE_TYPES.some(x => x.code === pkg)) return { ok: false, error: 'Kap cinsi geçersiz' };
  const raw = pick('exportPackageCount');
  const count = raw === null || raw === undefined || raw === '' ? null : Number(raw);
  if (count !== null && (!Number.isInteger(count) || count < 1 || count > 1_000_000)) return { ok: false, error: 'Kap adedi 1 veya daha büyük tam sayı olmalı' };
  return { ok: true, info: { deliveryTerms: terms, transportMode: mode, packageType: pkg, packageCount: count } };
}
export const TYPE_LABELS: Record<EInvoiceType, string> = {
  SATIS: 'Satış', ISTISNA: 'İstisna (%0 KDV)', IHRACKAYITLI: 'İhraç kayıtlı (KDV tahsil edilmez)', TEVKIFAT: 'Tevkifatlı',
};

export type TaxCode = { code: string; name: string; note: string };
export type WithholdingCode = { code: string; name: string; rates: number[] };

const kdv = (madde: string) => `3065 sayılı KDV Kanununun ${madde} maddesi uyarınca KDV istisnası uygulanmıştır.`;

/** ISTISNA tipi: tam istisna kodları (KDV %0) */
export const EXEMPTION_CODES: TaxCode[] = [
  { code: '301', name: '11/1-a Mal ihracatı', note: '3065 sayılı KDV Kanununun 11/1-a maddesi uyarınca mal ihracatı nedeniyle KDV istisnası uygulanmıştır.' },
  { code: '302', name: '11/1-a Hizmet ihracatı', note: '3065 sayılı KDV Kanununun 11/1-a maddesi uyarınca hizmet ihracatı nedeniyle KDV istisnası uygulanmıştır.' },
  { code: '303', name: '11/1-a Roaming hizmetleri', note: kdv('11/1-a') },
  { code: '304', name: '13/a Deniz, hava ve demiryolu taşıma araçlarının teslimi, inşa, tadil, bakım ve onarımları', note: kdv('13/a') },
  { code: '305', name: '13/b Deniz ve hava taşıma araçları için liman ve hava meydanlarında yapılan hizmetler', note: kdv('13/b') },
  { code: '306', name: '13/c Petrol aramaları', note: kdv('13/c') },
  { code: '307', name: '13/c Kıymetli madenlerin arama, zenginleştirme ve rafinaj faaliyetleri', note: kdv('13/c') },
  { code: '309', name: '13/e Liman ve hava meydanlarının inşası, yenilenmesi ve genişletilmesi', note: kdv('13/e') },
  { code: '310', name: '13/f Ulusal güvenlik amaçlı teslim ve hizmetler', note: kdv('13/f') },
  { code: '311', name: '14 Uluslararası taşımacılık', note: kdv('14') },
  { code: '312', name: '15/a Diplomatik organ ve misyonlara yapılan teslim ve hizmetler', note: kdv('15/a') },
  { code: '313', name: '15/b Uluslararası kuruluşlara yapılan teslim ve hizmetler', note: kdv('15/b') },
  { code: '314', name: '19/2 Uluslararası anlaşmalar kapsamındaki istisnalar', note: kdv('19/2') },
  { code: '315', name: '14/3 İhraç konusu eşyayı taşıyan araçlara motorin teslimi', note: kdv('14/3') },
  { code: '316', name: '11/1-a Serbest bölgedeki müşteriler için yapılan fason hizmetler', note: kdv('11/1-a') },
  { code: '317', name: '17/4-s Engellilere yönelik araç-gereç ve bilgisayar programları', note: kdv('17/4-s') },
  { code: '318', name: 'Geçici 29 Yap-işlet-devret ve kiralama karşılığı sağlık/eğitim tesisi projeleri', note: kdv('geçici 29.') },
  { code: '319', name: '13/g Başbakanlık merkez teşkilatına yapılan araç teslimleri', note: kdv('13/g') },
  { code: '320', name: 'Geçici 16 İSMEP kapsamında yapılan teslim ve hizmetler', note: kdv('geçici 16.') },
  { code: '321', name: 'Geçici 26 BM, NATO ve OECD temsilciliklerine yapılan teslim ve hizmetler', note: kdv('geçici 26.') },
  { code: '322', name: '11/1-a Türkiye\'de ikamet etmeyenlere özel fatura ile teslimler (bavul ticareti)', note: kdv('11/1-a') },
  { code: '323', name: '13/ğ Ürün senetlerinin borsalar aracılığıyla ilk teslimi', note: kdv('13/ğ') },
  { code: '324', name: '13/h Türkiye Kızılay Derneğine yapılan teslim ve hizmetler', note: kdv('13/h') },
  { code: '325', name: '13/ı Yem teslimleri', note: kdv('13/ı') },
  { code: '326', name: '13/ı Tescil edilmiş gübrelerin teslimi', note: kdv('13/ı') },
  { code: '327', name: '13/ı Gübre üreticilerine gübre hammaddesi teslimi', note: kdv('13/ı') },
  { code: '328', name: '13/i Konut veya işyeri teslimleri', note: kdv('13/i') },
  { code: '329', name: 'FATİH Projesi kapsamında MEB\'e yapılan teslim ve hizmetler', note: 'KDV istisnası uygulanmıştır.' },
  { code: '330', name: '13/j Organize sanayi bölgeleri ve küçük sanayi sitelerinin inşası', note: kdv('13/j') },
  { code: '331', name: '13/m Ar-Ge, yenilik ve tasarımda kullanılacak yeni makine ve teçhizat teslimi', note: kdv('13/m') },
  { code: '332', name: 'Geçici 39 İmalat sanayiinde kullanılacak yeni makine ve teçhizat teslimi', note: kdv('geçici 39.') },
  { code: '333', name: '13/k Kamu idarelerine bağışlanan tesislerin inşası', note: kdv('13/k') },
  { code: '334', name: '13/l Yabancılara verilen sağlık hizmetleri', note: kdv('13/l') },
  { code: '335', name: '13/n Basılı kitap ve süreli yayın teslimleri', note: kdv('13/n') },
  { code: '336', name: 'Geçici 46 UEFA müsabakaları kapsamındaki teslim ve hizmetler', note: kdv('geçici 46.') },
  { code: '337', name: 'Türk Akım Gaz Boru Hattı Anlaşması 9/h kapsamındaki gaz taşıma hizmetleri', note: 'KDV istisnası uygulanmıştır.' },
  { code: '338', name: 'İmalatçıların mal ihracatları', note: '3065 sayılı KDV Kanununun 11/1-a maddesi uyarınca imalatçının mal ihracatı nedeniyle KDV istisnası uygulanmıştır.' },
  { code: '340', name: 'Elektrikli taşıt geliştirmeye yönelik mühendislik hizmetleri', note: 'KDV istisnası uygulanmıştır.' },
  { code: '341', name: 'Afetzedelere bağışlanacak konutların inşası', note: 'KDV istisnası uygulanmıştır.' },
  { code: '342', name: 'Genel bütçeli kamu idarelerine bağışlanacak taşınmazların inşası', note: 'KDV istisnası uygulanmıştır.' },
  { code: '343', name: 'Kamuya bağışlanacak konutların yabancı devlet kurumlarına teslimi', note: 'KDV istisnası uygulanmıştır.' },
  { code: '344', name: '13/o Milli savunma ve iç güvenlik ihtiyacı için taşıt teslimi', note: kdv('13/o') },
  { code: '350', name: 'KDV istisna diğer', note: 'KDV istisnası uygulanmıştır.' },
];

/** IHRACKAYITLI tipi */
export const EXPORT_REGISTERED_CODES: TaxCode[] = [
  { code: '701', name: '3065 s. KDV Kanunu 11/1-c md. kapsamında ihraç kayıtlı satış', note: '3065 sayılı KDV Kanununun (11/1-c) maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, KDV tahsil edilmemiştir.' },
  { code: '702', name: 'DİİB ve geçici kabul rejimi kapsamındaki satışlar', note: 'Dahilde işleme izin belgesi / geçici kabul rejimi kapsamında, ihraç edilmek şartıyla teslim edildiğinden KDV tahsil edilmemiştir.' },
  { code: '703', name: '4760 s. ÖTV Kanunu 8/2 md. kapsamında ihraç kayıtlı satış', note: '4760 sayılı ÖTV Kanununun 8/2 maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, ÖTV tahsil edilmemiştir.' },
  { code: '704', name: '3065 s. KDV Kanunu 11/1-c ve 4760 s. ÖTV Kanunu 8/2 md. kapsamında ihraç kayıtlı satış', note: '3065 sayılı KDV Kanununun 11/1-c ve 4760 sayılı ÖTV Kanununun 8/2 maddeleri hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, KDV ve ÖTV tahsil edilmemiştir.' },
];

/** SATIS/IADE faturada KDV %0 olan satır (istisna değil): GİB muafiyet sebebi ister */
export const NON_EXEMPT_ZERO_VAT = { code: '351', reason: 'KDV İstisna Olmayan Diğer' } as const;

/**
 * TEVKIFAT tipi: oran pay/10 (KDVGUT I/C-2.1.3). Sektör için sık kullanılan 609 başta.
 * 801–825: tam tevkifat (10/10; kamu idareleri vb. alıcılara).
 */
export const WITHHOLDING_CODES: WithholdingCode[] = [
  { code: '609', name: 'Fason tekstil ve konfeksiyon, çanta ve ayakkabı dikim işleri', rates: [7] },
  { code: '601', name: 'Yapım işleri ile mühendislik-mimarlık ve etüt-proje hizmetleri', rates: [4] },
  { code: '602', name: 'Etüt, plan-proje, danışmanlık, denetim ve benzeri hizmetler', rates: [9] },
  { code: '603', name: 'Makine, teçhizat, demirbaş ve taşıtların tadil, bakım ve onarımı', rates: [7] },
  { code: '604', name: 'Yemek servis hizmeti', rates: [5] },
  { code: '605', name: 'Organizasyon hizmeti', rates: [5] },
  { code: '606', name: 'İşgücü temin hizmetleri', rates: [9] },
  { code: '607', name: 'Özel güvenlik hizmeti', rates: [9] },
  { code: '608', name: 'Yapı denetim hizmetleri', rates: [9] },
  { code: '610', name: 'Turistik mağazalara verilen müşteri bulma/götürme hizmetleri', rates: [9] },
  { code: '611', name: 'Spor kulüplerinin yayın, reklam ve isim hakkı gelirleri', rates: [9] },
  { code: '612', name: 'Temizlik hizmeti', rates: [9] },
  { code: '613', name: 'Çevre ve bahçe bakım hizmetleri', rates: [9] },
  { code: '614', name: 'Servis taşımacılığı hizmeti', rates: [5] },
  { code: '615', name: 'Her türlü baskı ve basım hizmetleri', rates: [7] },
  { code: '616', name: 'Diğer hizmetler', rates: [5] },
  { code: '617', name: 'Hurda metalden elde edilen külçe teslimleri', rates: [7] },
  { code: '618', name: 'Hurda dışı bakır, çinko, demir-çelik, alüminyum ve kurşun külçe teslimleri', rates: [7] },
  { code: '619', name: 'Bakır, çinko ve alüminyum ürünlerinin teslimi', rates: [7] },
  { code: '620', name: 'İstisnadan vazgeçenlerin hurda ve atık teslimi', rates: [7] },
  { code: '621', name: 'Hurda ve atıklardan elde edilen hammadde teslimi', rates: [9] },
  { code: '622', name: 'Pamuk, tiftik, yün, yapağı, ham post ve deri teslimleri', rates: [9] },
  { code: '623', name: 'Ağaç ve orman ürünleri teslimi', rates: [5] },
  { code: '624', name: 'Yük taşımacılığı hizmeti', rates: [2] },
  { code: '625', name: 'Ticari reklam hizmetleri', rates: [3] },
  { code: '626', name: 'Diğer teslimler', rates: [2] },
  { code: '627', name: 'Demir-çelik ürünlerinin teslimi', rates: [5] },
  { code: '801', name: 'Yapım işleri ile mühendislik-mimarlık ve etüt-proje hizmetleri (tam)', rates: [10] },
  { code: '802', name: 'Etüt, plan-proje, danışmanlık, denetim ve benzeri hizmetler (tam)', rates: [10] },
  { code: '803', name: 'Makine, teçhizat, demirbaş ve taşıtların tadil, bakım ve onarımı (tam)', rates: [10] },
  { code: '804', name: 'Yemek servis hizmeti (tam)', rates: [10] },
  { code: '805', name: 'Organizasyon hizmeti (tam)', rates: [10] },
  { code: '806', name: 'İşgücü temin hizmetleri (tam)', rates: [10] },
  { code: '807', name: 'Özel güvenlik hizmeti (tam)', rates: [10] },
  { code: '808', name: 'Yapı denetim hizmetleri (tam)', rates: [10] },
  { code: '809', name: 'Fason tekstil ve konfeksiyon işleri (tam)', rates: [10] },
  { code: '810', name: 'Turistik mağazalara verilen müşteri bulma/götürme hizmetleri (tam)', rates: [10] },
  { code: '811', name: 'Spor kulüplerinin yayın, reklam ve isim hakkı gelirleri (tam)', rates: [10] },
  { code: '812', name: 'Temizlik hizmeti (tam)', rates: [10] },
  { code: '813', name: 'Çevre ve bahçe bakım hizmetleri (tam)', rates: [10] },
  { code: '814', name: 'Servis taşımacılığı hizmeti (tam)', rates: [10] },
  { code: '815', name: 'Her türlü baskı ve basım hizmetleri (tam)', rates: [10] },
  { code: '816', name: 'Hurda metalden elde edilen külçe teslimleri (tam)', rates: [10] },
  { code: '817', name: 'Hurda dışı bakır, çinko, demir-çelik, alüminyum ve kurşun külçe teslimleri (tam)', rates: [10] },
  { code: '818', name: 'Bakır, çinko, alüminyum ve kurşun ürünlerinin teslimi (tam)', rates: [10] },
  { code: '819', name: 'İstisnadan vazgeçenlerin hurda ve atık teslimi (tam)', rates: [10] },
  { code: '820', name: 'Hurda ve atıklardan elde edilen hammadde teslimi (tam)', rates: [10] },
  { code: '821', name: 'Pamuk, tiftik, yün, yapağı, ham post ve deri teslimleri (tam)', rates: [10] },
  { code: '822', name: 'Ağaç ve orman ürünleri teslimi (tam)', rates: [10] },
  { code: '823', name: 'Yük taşımacılığı hizmeti (tam)', rates: [10] },
  { code: '824', name: 'Ticari reklam hizmetleri (tam)', rates: [10] },
  { code: '825', name: 'Demir-çelik ürünlerinin teslimi (tam)', rates: [10] },
];

/** Ayarlar ekranı: firmanın metnini değiştirebileceği tüm kodlar ve varsayılan metinleri */
export const ALL_TAX_CODES: Array<TaxCode & { group: string }> = [
  ...EXPORT_REGISTERED_CODES.map(c => ({ ...c, group: 'İhraç kayıtlı' })),
  ...EXEMPTION_CODES.map(c => ({ ...c, group: 'İstisna' })),
  ...WITHHOLDING_CODES.filter(c => !isFullWithholding(c.code)).map(c => ({ code: c.code, name: c.name, note: withholdingNote(c.code, c.rates[0]), group: 'Tevkifat' })),
];

/** Tam tevkifat kodu (8xx, 10/10) */
export function isFullWithholding(code: string): boolean { return code.startsWith('8'); }

export function withholdingNote(code: string, rate: number): string {
  const w = WITHHOLDING_CODES.find(x => x.code === code);
  return `KDV Genel Uygulama Tebliği uyarınca ${w ? w.name.toLocaleLowerCase('tr-TR') : `${code} kodlu işlem`} için hesaplanan KDV'nin ${rate}/10'u alıcı tarafından tevkif edilecektir.`;
}

/** Tipin kod listesi (SATIS ve TEVKIFAT için istisna kodu yok) */
export function exemptionCodesFor(type: EInvoiceType): TaxCode[] {
  return type === 'ISTISNA' ? EXEMPTION_CODES : type === 'IHRACKAYITLI' ? EXPORT_REGISTERED_CODES : [];
}

/** İstisna kodu alan tipler (istisna ve ihraç kayıtlı) */
export const hasExemptionCode = (type: string | null | undefined) => type === 'ISTISNA' || type === 'IHRACKAYITLI';
/** İstisna: KDV %0 */
export const forcesZeroVat = (type: string | null | undefined) => type === 'ISTISNA';
/**
 * İhraç kayıtlı: KDV hesaplanır ve faturada gösterilir ama tahsil edilmez
 * (Vergiler dahil toplam = matrah + KDV; ödenecek = matrah; cariye matrah işlenir).
 */
export const vatNotCollected = (type: string | null | undefined) => type === 'IHRACKAYITLI';

/** Tevkif edilen KDV: KDV × oran/10, kuruşa yuvarlanır */
export function withholdingAmount(vat: number, rate: number | null | undefined): number {
  return rate ? round2(vat * rate / 10) : 0;
}

/**
 * Türün satış tutarlarına etkisi (lib/invoice-input.ts ile aynı formül): istisnada KDV %0, tevkifatta KDV'nin
 * oranı kadarı düşülür, ihraç kayıtlıda KDV tahsil edilmez. Ekranda gönderim öncesi yeni toplam için.
 */
export function taxTotals(subtotal: number, vatRate: number, tax: Pick<EInvoiceTax, 'einvoiceType' | 'withholdingRate'>) {
  const rate = forcesZeroVat(tax.einvoiceType) ? 0 : vatRate;
  const vatAmount = round2(subtotal * rate / 100);
  const withheld = tax.einvoiceType === 'TEVKIFAT' ? withholdingAmount(vatAmount, tax.withholdingRate) : 0;
  const total = vatNotCollected(tax.einvoiceType) ? round2(subtotal) : round2(subtotal + vatAmount - withheld);
  return { vatRate: rate, vatAmount, withheld, total };
}

export type EInvoiceTax = {
  einvoiceScenario: EInvoiceScenario;
  einvoiceType: EInvoiceType;
  exemptionCode: string | null;
  withholdingCode: string | null;
  withholdingRate: number | null;
  exemptionNote: string | null;
};

export const DEFAULT_TAX: EInvoiceTax = {
  einvoiceScenario: 'TEMEL', einvoiceType: 'SATIS', exemptionCode: null, withholdingCode: null, withholdingRate: null, exemptionNote: null,
};

/**
 * Formdan / API'den gelen fatura türü alanları. Gövdede alan yoksa `fallback` (düzenlemede mevcut fatura) kullanılır.
 * İade faturasında tür her zaman SATIS'tır (IADE tipi isReturn ile yazılır).
 */
export function parseEInvoiceTax(body: any, fallback: Partial<EInvoiceTax> = {}, isReturn = false):
  { ok: true; tax: EInvoiceTax } | { ok: false; error: string } {
  const pick = <K extends keyof EInvoiceTax>(k: K): any => (body && body[k] !== undefined ? body[k] : fallback[k]);
  const scenario = pick('einvoiceScenario') || 'TEMEL';
  const type = isReturn ? 'SATIS' : (pick('einvoiceType') || 'SATIS');
  if (!(EINVOICE_SCENARIOS as readonly string[]).includes(scenario)) return { ok: false, error: 'Fatura senaryosu geçersiz' };
  if (!(EINVOICE_TYPES as readonly string[]).includes(type)) return { ok: false, error: 'Fatura tipi geçersiz' };
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const tax: EInvoiceTax = { ...DEFAULT_TAX, einvoiceScenario: scenario, einvoiceType: type };
  if (scenario === 'IHRACAT') {
    // İhracat: tür ISTISNA ve 301 zorunlu (iade faturası ihracat senaryosuyla kesilmez)
    if (isReturn) return { ok: false, error: 'İade faturası ihracat senaryosuyla kesilemez' };
    tax.einvoiceType = 'ISTISNA';
    tax.exemptionCode = EXPORT_EXEMPTION_CODE;
    tax.exemptionNote = str(pick('exemptionNote'), 1000);
    return { ok: true, tax };
  }
  if (hasExemptionCode(type)) {
    const code = str(pick('exemptionCode'), 10);
    if (code && !exemptionCodesFor(type).some(c => c.code === code)) return { ok: false, error: `${code} bu fatura tipi için geçerli bir istisna kodu değil` };
    tax.exemptionCode = code;
    tax.exemptionNote = str(pick('exemptionNote'), 1000);
  } else if (type === 'TEVKIFAT') {
    const code = str(pick('withholdingCode'), 10);
    const w = code ? WITHHOLDING_CODES.find(x => x.code === code) : null;
    if (code && !w) return { ok: false, error: `${code} geçerli bir tevkifat kodu değil` };
    const raw = pick('withholdingRate');
    let rate = raw === null || raw === undefined || raw === '' ? null : Number(raw);
    if (w && rate === null && w.rates.length === 1) rate = w.rates[0];
    if (rate !== null && (!Number.isInteger(rate) || rate < 1 || rate > 10)) return { ok: false, error: 'Tevkifat oranı 1/10 ile 10/10 arasında olmalı' };
    if (w && rate !== null && !w.rates.includes(rate)) return { ok: false, error: `${code} kodunun tevkifat oranı ${w.rates.map(r => `${r}/10`).join(', ')} olmalı` };
    tax.withholdingCode = code;
    tax.withholdingRate = rate;
    tax.exemptionNote = str(pick('exemptionNote'), 1000);
  }
  return { ok: true, tax };
}

/**
 * Faturaya yazılacak yasal açıklama: faturada düzenlenen metin → firmanın o kod için metni → kodun varsayılanı.
 * Kod seçilmemişse null.
 */
export function legalNote(tax: Pick<EInvoiceTax, 'einvoiceType' | 'exemptionCode' | 'withholdingCode' | 'withholdingRate' | 'exemptionNote'>,
  firmNotes?: Record<string, unknown> | null): string | null {
  if (tax.exemptionNote) return tax.exemptionNote;
  const code = hasExemptionCode(tax.einvoiceType) ? tax.exemptionCode : tax.einvoiceType === 'TEVKIFAT' ? tax.withholdingCode : null;
  if (!code) return null;
  const firm = firmNotes?.[code];
  if (typeof firm === 'string' && firm.trim()) return firm.trim();
  if (tax.einvoiceType === 'TEVKIFAT') return withholdingNote(code, tax.withholdingRate ?? 0);
  return exemptionCodesFor(tax.einvoiceType).find(c => c.code === code)?.note ?? null;
}

/** Kodun adı (XML TaxExemptionReason / ekran) */
export function codeName(type: string, code: string | null | undefined): string | null {
  if (!code) return null;
  if (type === 'TEVKIFAT') return WITHHOLDING_CODES.find(c => c.code === code)?.name ?? null;
  return exemptionCodesFor(type as EInvoiceType).find(c => c.code === code)?.name ?? null;
}

/** GTİP: 12 haneli gümrük tarife pozisyonu (noktalı yazım kabul edilir, rakamlar saklanır) */
export function normalizeGtip(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const d = v.replace(/[\s.]/g, '');
  return /^\d{4,12}$/.test(d) ? d : null;
}

/**
 * Belge entegratörde taslakta, portalda imza/onay bekliyor mu (GİB'e henüz gitmedi)?
 * Digital Planet (n11faturam): 25 ONAY BEKLİYOR, 37 IMZA BEKLIYOR, 41 GÖNDERİM ONAYI BEKLENİYOR,
 * 43 İMZA BEKLİYOR (KULLANICI). Uyumsoft: "Taslak". Hesabın entegrasyon tipi elle imza ise belge böyle kalır.
 */
export function awaitingPortalSign(message: string | null | undefined): boolean {
  if (!message) return false;
  const d = message.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
  if (/(^|[^\d])(25|37|41|43)\s*-/.test(d)) return true;
  return /(onay|imza)[a-zçğöşü]*\s+bekl|^taslak$/.test(d.trim());
}

export const AWAITING_SIGN_NOTE = 'Belge entegratör portalında imza/onay bekliyor; GİB\'e henüz iletilmedi. Entegratörünüzden hesabın otomatik gönderime alınmasını isteyin.';
