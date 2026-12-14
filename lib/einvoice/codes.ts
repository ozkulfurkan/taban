// e-Fatura türleri ve GİB kod listeleri (G-33). Kaynak: Digital Planet (n11faturam) teknik dokümanı v1.45,
// "İstisna", "Tevkifat Kod Listesi ve Oranları" ve "İhraç Kayıtlı Satışlar" tabloları.
// Kodlar, oranlar ve açıklama metinleri kesmeden önce muhasebeciyle teyit edilmelidir; firma kendi metnini
// E-Fatura Ayarları'ndan (EInvoiceSettings.exemptionNotes) ya da faturada (Invoice.exemptionNote) değiştirebilir.
// Saf modül: istemci ve sunucuda kullanılır.
import { round2 } from '@/lib/money';

export const EINVOICE_SCENARIOS = ['TEMEL', 'TICARI'] as const;
export type EInvoiceScenario = (typeof EINVOICE_SCENARIOS)[number];
export const EINVOICE_TYPES = ['SATIS', 'ISTISNA', 'IHRACKAYITLI', 'TEVKIFAT'] as const;
export type EInvoiceType = (typeof EINVOICE_TYPES)[number];

export const SCENARIO_LABELS: Record<EInvoiceScenario, string> = { TEMEL: 'Temel fatura', TICARI: 'Ticari fatura' };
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
  { code: '308', name: '13/d Teşvikli yatırım mallarının teslimi', note: kdv('13/d') },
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
  { code: '350', name: 'Diğerleri', note: 'KDV istisnası uygulanmıştır.' },
];

/** IHRACKAYITLI tipi */
export const EXPORT_REGISTERED_CODES: TaxCode[] = [
  { code: '701', name: '3065 s. KDV Kanunu 11/1-c md. kapsamında ihraç kayıtlı satış', note: '3065 sayılı KDV Kanununun (11/1-c) maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, KDV tahsil edilmemiştir.' },
  { code: '702', name: 'DİİB ve geçici kabul rejimi kapsamındaki satışlar', note: 'Dahilde işleme izin belgesi / geçici kabul rejimi kapsamında, ihraç edilmek şartıyla teslim edildiğinden KDV tahsil edilmemiştir.' },
  { code: '703', name: '4760 s. ÖTV Kanunu 8/2 md. kapsamında ihraç kayıtlı satış', note: '4760 sayılı ÖTV Kanununun 8/2 maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, ÖTV tahsil edilmemiştir.' },
];

/** TEVKIFAT tipi: oran pay/10. Sektör için sık kullanılan 609 başta. */
export const WITHHOLDING_CODES: WithholdingCode[] = [
  { code: '609', name: 'Fason tekstil ve konfeksiyon, çanta ve ayakkabı dikim işleri', rates: [5] },
  { code: '601', name: 'Yapım işleri ile mühendislik-mimarlık ve etüt-proje hizmetleri', rates: [2] },
  { code: '602', name: 'Etüt, plan-proje, danışmanlık, denetim ve benzeri hizmetler', rates: [9] },
  { code: '603', name: 'Makine, teçhizat, demirbaş ve taşıtların tadil, bakım ve onarımı', rates: [5] },
  { code: '604', name: 'Yemek servis hizmeti', rates: [5] },
  { code: '605', name: 'Organizasyon hizmeti', rates: [5] },
  { code: '606', name: 'İşgücü temin hizmetleri', rates: [9] },
  { code: '607', name: 'Özel güvenlik hizmeti', rates: [9] },
  { code: '608', name: 'Yapı denetim hizmetleri', rates: [9] },
  { code: '610', name: 'Turistik mağazalara verilen müşteri bulma/götürme hizmetleri', rates: [9] },
  { code: '611', name: 'Spor kulüplerinin yayın, reklam ve isim hakkı gelirleri', rates: [9] },
  { code: '612', name: 'Temizlik hizmeti', rates: [7] },
  { code: '613', name: 'Çevre ve bahçe bakım hizmetleri', rates: [7] },
  { code: '614', name: 'Servis taşımacılığı hizmeti', rates: [5] },
  { code: '615', name: 'Her türlü baskı ve basım hizmetleri', rates: [5] },
  { code: '616', name: '5018 sayılı Kanun cetvelindeki idarelere yapılan diğer hizmetler', rates: [5] },
  { code: '617', name: 'Hurda metalden elde edilen külçe teslimleri', rates: [7] },
  { code: '618', name: 'Hurda dışı bakır, çinko ve alüminyum külçe teslimleri', rates: [7] },
  { code: '619', name: 'Bakır, çinko ve alüminyum ürünlerinin teslimi', rates: [9] },
  { code: '620', name: 'İstisnadan vazgeçenlerin hurda ve atık teslimi', rates: [9] },
  { code: '621', name: 'Hurda ve atıklardan elde edilen hammadde teslimi', rates: [9] },
  { code: '622', name: 'Pamuk, tiftik, yün, yapağı, ham post ve deri teslimleri', rates: [9] },
  { code: '623', name: 'Ağaç ve orman ürünleri teslimi', rates: [5] },
  { code: '650', name: 'Diğerleri', rates: [2, 5, 7, 9] },
];

/** Ayarlar ekranı: firmanın metnini değiştirebileceği tüm kodlar ve varsayılan metinleri */
export const ALL_TAX_CODES: Array<TaxCode & { group: string }> = [
  ...EXPORT_REGISTERED_CODES.map(c => ({ ...c, group: 'İhraç kayıtlı' })),
  ...EXEMPTION_CODES.map(c => ({ ...c, group: 'İstisna' })),
  ...WITHHOLDING_CODES.map(c => ({ code: c.code, name: c.name, note: withholdingNote(c.code, c.rates[0]), group: 'Tevkifat' })),
];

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
