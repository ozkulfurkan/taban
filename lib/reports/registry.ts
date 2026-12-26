// Rapor listesi (Raporlar sayfası, web ve mobil). Yeni rapor: buraya tanım + lib/reports altında hesap + ekran.
import { companyProfile } from '../company-profile';

export type ReportDef = {
  key: string; title: string; description: string; href: string | null; status: 'ready' | 'soon';
  /** Çift / kg dışında birim kullanan firma tiplerinde yazılan açıklama */
  general?: string;
  /** Yalnız reçeteyle üreten firmada anlamlı */
  recipe?: boolean;
};

export const REPORTS: ReportDef[] = [
  {
    key: 'sales-purchases', title: 'Satış ve Alış',
    description: 'Döviz başına ciro, satılan / alınan çift ve kg; ürüne, müşteri kategorisine ya da cariye göre liste.',
    general: 'Döviz başına ciro, satılan ve alınan miktarlar; ürüne, müşteri kategorisine ya da cariye göre liste.',
    href: '/raporlar/satis-alis', status: 'ready',
  },
  {
    key: 'samples', title: 'Numune',
    description: 'Kime ne numune gitti, kaçı siparişe döndü; müşteri, ürün ve ay bazında (çift ya da kg).',
    general: 'Kime ne numune gitti, kaçı siparişe döndü; müşteri, ürün ve ay bazında.',
    href: '/raporlar/numune', status: 'ready',
  },
  { key: 'aging', title: 'Geciken alacaklar', description: 'Kimin ne kadar borcu kaç gün gecikti; vadesi girilmemiş açık satışlar.', href: '/geciken-alacaklar', status: 'ready' },
  { key: 'customer-sales', title: 'Müşteri satış ve kârlılığı', description: 'En çok kim alıyor, kim azalttı ya da bıraktı, hangi müşteri kazandırıyor.', href: '/raporlar/musteri', status: 'ready' },
  { key: 'material-usage', title: 'Hammadde tüketimi', description: 'Satılan çiftlerin reçetesinden kg hammadde tüketimi.', general: 'Satılan ürünlerin reçetesinden hammadde tüketimi.', recipe: true, href: null, status: 'soon' },
  { key: 'profit', title: 'Aylık kâr', description: 'Satış − ürün maliyeti − giderler; ay ay ve ürün bazında.', href: '/raporlar/kar', status: 'ready' },
  { key: 'purchase-prices', title: 'Alış fiyatı trendi', description: 'Tedarikçi ve hammadde bazında ortalama alış fiyatı.', href: null, status: 'soon' },
  { key: 'order-performance', title: 'Sipariş performansı', description: 'Sevk oranı, termine uyum, ortalama teslim süresi.', href: null, status: 'soon' },
];

/** Firmanın göreceği raporlar: kapalı modülün ve (yeni tiplerde) reçetesiz firmada hammaddenin raporu listelenmez */
export function reportsFor(companyType: string | null | undefined, disabledModules?: string[] | null): ReportDef[] {
  const profile = companyProfile(companyType);
  return REPORTS
    .filter(r => !(r.key === 'samples' && disabledModules?.includes('numune')) && !(r.recipe && profile.productOptions && !profile.recipe))
    .map(r => (profile.productOptions && r.general ? { ...r, description: r.general } : r));
}

export const GROUP_LABELS = {
  sales: [
    { value: 'product', label: 'Ürüne göre' },
    { value: 'customerCategory', label: 'Müşteri kategorisine göre' },
    { value: 'customer', label: 'Müşteriye göre' },
  ],
  purchases: [
    { value: 'product', label: 'Ürün / hammaddeye göre' },
    { value: 'supplierCategory', label: 'Tedarikçi kategorisine göre' },
    { value: 'supplier', label: 'Tedarikçiye göre' },
  ],
} as const;

export const PAYMENT_LABELS: Record<string, string> = { paid: 'Tahsil edildi / ödendi', pending: 'Bekliyor', overdue: 'Vadesi geçti' };

export const fmtMoney = (n: number, currency: string) =>
  `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
export const fmtQty = (n: number, unit?: string | null) =>
  `${n.toLocaleString('tr-TR', { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ''}`;
export const fmtPct = (n: number | null) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}%`);
