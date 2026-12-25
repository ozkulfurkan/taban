// Listede açılan satış / alış satırının altındaki toplamlar: kalemler KDV hariçtir, "Genel toplam" belgenin kayıtlı tutarıdır.
// Kayıtlı tutara ulaşılamıyorsa (fiyatsız kalem, elle girilmiş toplam) ara satırlar uydurulmaz, yalnız genel toplam yazılır.
import { withVat } from '@/lib/purchase-lines';

export type TotalRow = { key: 'subtotal' | 'vat' | 'withheld' | 'total'; label: string; amount: number };
const same = (a: number, b: number) => Math.abs(a - b) < 0.015;
const round2 = (n: number) => Math.round(n * 100) / 100;
const vatLabel = (rate: number) => (rate > 0 ? `KDV (%${rate.toLocaleString('tr-TR', { maximumFractionDigits: 2 })})` : 'KDV');
const totalRow = (amount: number): TotalRow => ({ key: 'total', label: 'Genel toplam', amount });
const n = (v: unknown) => Number(v) || 0;

type Sale = { subtotal?: number | null; vatRate?: number | null; vatAmount?: number | null; withholdingAmount?: number | null; total: number };
export function saleTotalRows(d: Sale): TotalRow[] {
  const subtotal = n(d.subtotal), vat = n(d.vatAmount), withheld = n(d.withholdingAmount), total = n(d.total);
  if (same(vat, 0)) return [totalRow(total)];
  // İhraç kayıtlı: KDV faturada görünür, tahsil edilmez (cari tutar KDV hariç)
  const notCollected = same(subtotal, total);
  if (!notCollected && !same(subtotal + vat - withheld, total)) return [totalRow(total)];
  return [
    { key: 'subtotal', label: 'Ara toplam', amount: subtotal },
    { key: 'vat', label: vatLabel(n(d.vatRate)) + (notCollected ? ' · tahsil edilmez' : ''), amount: vat },
    ...(!notCollected && withheld ? [{ key: 'withheld' as const, label: 'Tevkifat', amount: -withheld }] : []),
    totalRow(total),
  ];
}

type Purchase = { vatRate?: number | null; total: number; purchaseMaterials?: Array<{ kgAmount?: number | null; pricePerKg?: number | null }> | null };
export function purchaseTotalRows(d: Purchase): TotalRow[] {
  const lines = d.purchaseMaterials ?? [], total = n(d.total), rate = n(d.vatRate);
  const net = round2(lines.reduce((t, l) => t + n(l.kgAmount) * n(l.pricePerKg), 0));
  if (!(rate > 0) || lines.some(l => l.pricePerKg == null) || !(total > net + 0.01)) return [totalRow(total)];
  // Birden çok oranlı e-faturada tek oran belge toplamını tutturmaz: yüzde yazılmaz
  return [
    { key: 'subtotal', label: 'Ara toplam', amount: net },
    { key: 'vat', label: vatLabel(same(withVat(net, rate), total) ? rate : 0), amount: round2(total - net) },
    totalRow(total),
  ];
}
