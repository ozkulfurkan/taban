// Rapor dışa aktarma (Excel, PDF). Değerler sunucunun hesapladığı rapordan gelir; burada yalnız dosyaya yazılır.
// Dosyada uygulanan filtreler ve kullanılan kur bilgisi de yer alır.
import { fmtMoney, fmtQty } from './registry';
import type { CustomerRow } from './customer-rows';
import { addJsPdfFooter } from '@/lib/pdf-footer';

export type ExportInput = {
  title: string;
  filters: string[]; // "Dönem: 01.11.2026 – 30.11.2026", "Döviz: USD" …
  rateNote: string;
  summary: { byCurrency: Array<{ currency: string; net: number; gross: number }>; total: { currency: string; net: number; gross: number }; qtyByUnit: Array<{ unit: string; qty: number }>; docCount: number; partyCount: number };
  rows: Array<{ code: string | null; name: string; category: string | null; unit: string | null; qty: number | null; qtyByUnit: Array<{ unit: string; qty: number }>; byCurrency: Array<{ currency: string; net: number; avgUnitPrice: number | null }>; revenueTarget: number; share: number; docCount: number; orderCount: number }>;
  target: string;
  side: 'sales' | 'purchases';
};

const qtyText = (r: ExportInput['rows'][number]) => r.qtyByUnit.map(q => fmtQty(q.qty, q.unit)).join(' | ');
const fileName = (s: string) => s.toLocaleLowerCase('tr').replace(/[^a-z0-9ğüşıöç]+/gi, '-').replace(/^-|-$/g, '');

export async function exportExcel(p: ExportInput) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const summary: (string | number)[][] = [
    [p.title], [],
    ...p.filters.map(f => [f]), [`Kur: ${p.rateNote}`], [],
    ['Döviz', 'Net (KDV hariç)', 'Brüt (KDV dahil)'],
    ...p.summary.byCurrency.map(c => [c.currency, c.net, c.gross]),
    [`Genel toplam (${p.summary.total.currency})`, p.summary.total.net, p.summary.total.gross], [],
    ['Birim', 'Miktar'], ...p.summary.qtyByUnit.map(q => [q.unit, q.qty]), [],
    ['Belge sayısı', p.summary.docCount], [p.side === 'sales' ? 'Müşteri sayısı' : 'Tedarikçi sayısı', p.summary.partyCount],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Özet');
  const currencies = Array.from(new Set(p.rows.flatMap(r => r.byCurrency.map(c => c.currency))));
  const head = ['Kod', 'Ad', 'Kategori', 'Birim', 'Miktar',
    ...currencies.flatMap(c => [`Ort. birim fiyat (${c})`, `Tutar (${c})`]), `Tutar (${p.target} karşılığı)`, 'Pay %', 'Belge', ...(p.side === 'sales' ? ['Sipariş'] : [])];
  const body = p.rows.map(r => [
    r.code ?? '', r.name, r.category ?? '', r.unit ?? (r.qtyByUnit.length > 1 ? 'karışık' : ''), r.qty ?? qtyText(r),
    ...currencies.flatMap(c => { const x = r.byCurrency.find(b => b.currency === c); return [x?.avgUnitPrice ?? '', x?.net ?? '']; }),
    r.revenueTarget, r.share, r.docCount, ...(p.side === 'sales' ? [r.orderCount] : []),
  ]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), 'Satırlar');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Filtreler ve kur'], ...p.filters.map(f => [f]), [`Kur: ${p.rateNote}`]]), 'Filtreler ve kur');
  XLSX.writeFile(wb, `${fileName(p.title)}.xlsx`);
}

/** Müşteri satış ve kârlılığı: ekrandaki (süzülmüş, sıralanmış) satırlar. Tutarlar TL, KDV hariç */
export async function exportCustomersExcel(p: { from: string; to: string; notes: string[]; rows: CustomerRow[] }) {
  const XLSX = await import('xlsx');
  const sum = (f: (r: CustomerRow) => number) => Math.round(p.rows.reduce((s, r) => s + f(r), 0) * 100) / 100;
  const ws = XLSX.utils.aoa_to_sheet([
    ['Müşteri', 'Net satış (TL)', 'Pay %', 'Önceki dönem (TL)', 'Değişim %', 'Satış sayısı', 'Son alım', 'Brüt kâr (TL)', 'Kâr oranı %', 'Maliyeti bilinmeyen satış (TL)'],
    ...p.rows.map(r => [r.name, r.net, r.share, r.prevNet, r.change ?? '', r.docs, r.lastSale?.split('-').reverse().join('.') ?? '', r.profit ?? '', r.margin ?? '', r.unknown]),
    ['Toplam', sum(r => r.net), '', sum(r => r.prevNet), '', sum(r => r.docs), '', sum(r => r.profit ?? 0), '', sum(r => r.unknown)],
  ]);
  ws['!cols'] = [32, 16, 8, 18, 11, 12, 12, 16, 12, 28].map(wch => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Müşteriler');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(p.notes.map(n => [n])), 'Notlar');
  XLSX.writeFile(wb, `musteri-satis-kar-${p.from}-${p.to}.xlsx`);
}

// jsPDF'in yerleşik yazı tipi Türkçe karakter içermez (lib/statement-export.ts ile aynı dönüşüm)
const ascii = (s: string) => (s || '').replace(/ğ/g, 'g').replace(/Ğ/g, 'G').replace(/ü/g, 'u').replace(/Ü/g, 'U')
  .replace(/ş/g, 's').replace(/Ş/g, 'S').replace(/ı/g, 'i').replace(/İ/g, 'I')
  .replace(/ö/g, 'o').replace(/Ö/g, 'O').replace(/ç/g, 'c').replace(/Ç/g, 'C').replace(/[–—]/g, '-');

export async function exportPdf(p: ExportInput) {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const M = 10;
  doc.setFillColor(107, 26, 44); doc.rect(0, 0, W, 16, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text(ascii(p.title.toLocaleUpperCase('tr')), M, 10.5);
  let y = 22;
  doc.setTextColor(60, 60, 60); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  for (const f of [...p.filters, `Kur: ${p.rateNote}`]) { doc.text(ascii(f).slice(0, 200), M, y); y += 4; }
  y += 2;
  doc.setTextColor(30, 30, 30); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  const cur = p.summary.byCurrency.map(c => `${fmtMoney(c.net, c.currency)} net / ${fmtMoney(c.gross, c.currency)} brut`).join('   |   ');
  doc.text(ascii(cur || '-').slice(0, 220), M, y); y += 5;
  doc.text(ascii(`Genel toplam: ${fmtMoney(p.summary.total.net, p.summary.total.currency)} net   |   Miktar: ${p.summary.qtyByUnit.map(q => fmtQty(q.qty, q.unit)).join('  |  ') || '-'}   |   Belge: ${p.summary.docCount}`), M, y);
  y += 7;
  const cols = [22, 78, 34, 16, 32, 50, 30, 14];
  const head = ['Kod', 'Ad', 'Kategori', 'Birim', 'Miktar', 'Tutar (doviz)', `${p.target} karsiligi`, 'Pay %'];
  const drawHead = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setFillColor(243, 239, 234); doc.rect(M, y - 4, W - 2 * M, 6, 'F');
    let x = M; head.forEach((h, i) => { doc.text(h, x + 1, y); x += cols[i]; }); y += 5; doc.setFont('helvetica', 'normal');
  };
  drawHead();
  for (const r of p.rows) {
    if (y > 195) { doc.addPage(); y = 15; drawHead(); }
    const vals = [r.code ?? '', r.name, r.category ?? '', r.unit ?? '', r.qty != null ? fmtQty(r.qty) : qtyText(r),
      r.byCurrency.map(c => fmtMoney(c.net, c.currency)).join(' | '), fmtMoney(r.revenueTarget, p.target), `${r.share.toLocaleString('tr-TR')}`];
    let x = M;
    vals.forEach((v, i) => { doc.text(ascii(String(v)).slice(0, Math.floor(cols[i] / 1.7)), x + 1, y); x += cols[i]; });
    doc.setDrawColor(230, 230, 230); doc.line(M, y + 1.8, W - M, y + 1.8);
    y += 5.5;
  }
  addJsPdfFooter(doc);
  doc.save(`${fileName(p.title)}.pdf`);
}
