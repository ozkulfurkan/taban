// Rapor listesi (Raporlar sayfası, web ve mobil). Yeni rapor: buraya tanım + lib/reports altında hesap + ekran.
export type ReportDef = {
  key: string; title: string; description: string; href: string | null; status: 'ready' | 'soon';
};

export const REPORTS: ReportDef[] = [
  {
    key: 'sales-purchases', title: 'Satış ve Alış',
    description: 'Döviz başına ciro, satılan / alınan çift ve kg; ürüne, müşteri kategorisine ya da cariye göre liste.',
    href: '/raporlar/satis-alis', status: 'ready',
  },
  {
    key: 'samples', title: 'Numune',
    description: 'Kime ne numune gitti, kaçı siparişe döndü; müşteri, ürün ve ay bazında (çift ya da kg).',
    href: '/raporlar/numune', status: 'ready',
  },
  { key: 'customer-sales', title: 'Müşteri bazında satış', description: 'En çok alan müşteriler, son alım ve dönem karşılaştırması.', href: null, status: 'soon' },
  { key: 'aging', title: 'Alacak yaşlandırma', description: '0–30 / 31–60 / 61–90 / 90+ gün açık bakiyeler.', href: null, status: 'soon' },
  { key: 'material-usage', title: 'Hammadde tüketimi', description: 'Satılan çiftlerin reçetesinden kg hammadde tüketimi.', href: null, status: 'soon' },
  { key: 'profit', title: 'Kârlılık', description: 'Ürün bazında satış − reçete maliyeti ve işçilik.', href: null, status: 'soon' },
  { key: 'purchase-prices', title: 'Alış fiyatı trendi', description: 'Tedarikçi ve hammadde bazında ortalama alış fiyatı.', href: null, status: 'soon' },
  { key: 'order-performance', title: 'Sipariş performansı', description: 'Sevk oranı, termine uyum, ortalama teslim süresi.', href: null, status: 'soon' },
];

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
