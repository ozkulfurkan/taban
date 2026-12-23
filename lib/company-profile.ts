// Firma tipine göre programın davranışı. Ekranlar ve API'ler firma tipini doğrudan karşılaştırmaz, bu profile sorar;
// yeni bir sektör eklemek bu dosyada kalır. Saf modül: web, sunucu ve mobil (@shared/company-profile) ortak.
import { ALL_UNIT_KEYS } from './units';

export const COMPANY_TYPES = ['SOLE_MANUFACTURER', 'MATERIAL_SUPPLIER', 'SHOE_MANUFACTURER', 'GENERAL_MANUFACTURER', 'TRADE_SERVICE'] as const;
export type CompanyTypeKey = (typeof COMPANY_TYPES)[number];

export type CompanyProfile = {
  type: CompanyTypeKey;
  label: { tr: string; en: string };
  desc: { tr: string; en: string };
  /** Ürün formunda seçilebilen birimler ve seçili gelen birim */
  units: readonly string[];
  /** Ürün düzenlemede ek olarak sunulan birimler (taban üreticisinde geçmişten kalan fark) */
  editUnits: readonly string[];
  defaultUnit: string;
  /** Yeni ürünün işçilik ve koli para birimi */
  costCurrency: 'USD' | 'TRY';
  /** Hammadde ve reçete ile üretir: reçete, maliyet hesaplama, satışta hammadde düşümü */
  recipe: boolean;
  /** Reçetede kg dışındaki hammaddeler de kullanılır (2 metre kumaş, 7 düğme); taban üreticisinde yalnız gram */
  recipeQuantity: boolean;
  /** Hammaddecinin kg bazlı maliyet hesaplayıcısı */
  calculator: boolean;
  /** Shore (sertlik) alanı */
  shore: boolean;
  /** Ürün formunda "Bedenli ürün" ve "Stok takibi" seçenekleri (ilk iki tipte ekran bugünkü gibi kalır) */
  productOptions: boolean;
  /** Sipariş aşamaları: byUnit = çiftte kalıplama/boya, diğer birimlerde kısa akış (lib/order-status.ts) */
  stages: 'byUnit' | 'shoe' | 'general' | 'goods';
  /** Kayıtta kapalı gelen modüller (lib/modules.ts anahtarları) */
  disabledModules: readonly string[];
  examples: { name: string; code: string };
  /** Ekranlardaki adlar: reçete satırı, firmanın kendi ürünleri, hammadde örnekleri */
  terms: { part: string; mine: string; material: string; materialCategories: string };
};

const PROFILES: Record<CompanyTypeKey, CompanyProfile> = {
  SOLE_MANUFACTURER: {
    type: 'SOLE_MANUFACTURER',
    label: { tr: 'Taban Üreticisi', en: 'Sole manufacturer' },
    desc: { tr: 'Çift ve numara, gramajlı reçete, maliyet hesaplama', en: 'Pairs and sizes, gram-based recipes, costing' },
    units: ['çift', 'adet', 'kg', 'metre', 'paket'], editUnits: ['çift', 'adet', 'kg', 'ton', 'lt', 'metre', 'paket'],
    defaultUnit: 'çift', costCurrency: 'USD', recipe: true, recipeQuantity: false, calculator: false, shore: true, productOptions: false, stages: 'byUnit', disabledModules: [],
    examples: { name: 'Campus Taban', code: 'TBN-001' },
    terms: { part: 'Parça', mine: 'Tabanlarım', material: 'Deri Taban', materialCategories: 'Taban, Astar, Bağcık' },
  },
  MATERIAL_SUPPLIER: {
    type: 'MATERIAL_SUPPLIER',
    label: { tr: 'Hammaddeci', en: 'Raw material supplier' },
    desc: { tr: 'Kg bazlı katalog, doğrudan satış, hesaplayıcı', en: 'Kg-based catalogue, direct sales, calculator' },
    units: ['kg', 'ton', 'lt', 'adet'], editUnits: ['kg', 'ton', 'lt', 'adet'],
    defaultUnit: 'kg', costCurrency: 'USD', recipe: false, recipeQuantity: false, calculator: true, shore: true, productOptions: false, stages: 'byUnit', disabledModules: [],
    examples: { name: '701 Krep Termogranül', code: 'GRN-001' },
    terms: { part: 'Parça', mine: 'Tabanlarım', material: 'Deri Taban', materialCategories: 'Taban, Astar, Bağcık' },
  },
  SHOE_MANUFACTURER: {
    type: 'SHOE_MANUFACTURER',
    label: { tr: 'Ayakkabı Üreticisi', en: 'Shoe manufacturer' },
    desc: { tr: 'Numaralı sipariş, saya ve taban malzemeli reçete, maliyet', en: 'Sized orders, upper and sole materials, costing' },
    units: ALL_UNIT_KEYS, editUnits: ALL_UNIT_KEYS,
    defaultUnit: 'çift', costCurrency: 'TRY', recipe: true, recipeQuantity: true, calculator: false, shore: false, productOptions: true, stages: 'shoe', disabledModules: [],
    examples: { name: 'Klasik Erkek Ayakkabı', code: 'AYK-001' },
    terms: { part: 'Malzeme', mine: 'Modellerim', material: 'Deri, Astar', materialCategories: 'Deri, Taban, Astar' },
  },
  GENERAL_MANUFACTURER: {
    type: 'GENERAL_MANUFACTURER',
    label: { tr: 'Genel Üretim', en: 'General manufacturing' },
    desc: { tr: 'Tekstil, mobilya, gıda ve diğer üreticiler: reçete, maliyet, her birim', en: 'Textile, furniture, food and more: recipes, costing, any unit' },
    units: ALL_UNIT_KEYS, editUnits: ALL_UNIT_KEYS,
    defaultUnit: 'adet', costCurrency: 'TRY', recipe: true, recipeQuantity: true, calculator: false, shore: false, productOptions: true, stages: 'general', disabledModules: [],
    examples: { name: 'Keten Gömlek', code: 'URN-001' },
    terms: { part: 'Malzeme', mine: 'Ürünlerim', material: 'Keten Kumaş', materialCategories: 'Kumaş, Aksesuar, Ambalaj' },
  },
  TRADE_SERVICE: {
    type: 'TRADE_SERVICE',
    label: { tr: 'Alım-Satım / Hizmet', en: 'Trade / services' },
    desc: { tr: 'Toptan, perakende ve hizmet firmaları: ürün alıp satma, her birim', en: 'Wholesale, retail and services: buy and sell in any unit' },
    units: ALL_UNIT_KEYS, editUnits: ALL_UNIT_KEYS,
    defaultUnit: 'adet', costCurrency: 'TRY', recipe: false, recipeQuantity: false, calculator: false, shore: false, productOptions: true, stages: 'goods', disabledModules: ['fason', 'numune'],
    examples: { name: 'Masa Lambası', code: 'URN-001' },
    terms: { part: 'Malzeme', mine: 'Ürünlerim', material: 'Ambalaj Kutusu', materialCategories: 'Ambalaj, Sarf' },
  },
};

export const isCompanyType = (v: unknown): v is CompanyTypeKey => typeof v === 'string' && (COMPANY_TYPES as readonly string[]).includes(v);

/** Tip yoksa ya da tanınmıyorsa taban üreticisi (programın ilk hali) */
export const companyProfile = (type?: string | null): CompanyProfile => PROFILES[isCompanyType(type) ? type : 'SOLE_MANUFACTURER'];

export const COMPANY_PROFILES = COMPANY_TYPES.map(t => PROFILES[t]);

/** Al-sat ve hizmet firması: reçetesi ve hesaplayıcısı yok; alışta hammadde değil ürün girer */
export const buysProducts = (type?: string | null) => {
  const p = companyProfile(type);
  return !p.recipe && !p.calculator;
};
