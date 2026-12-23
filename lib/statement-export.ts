import { formatDate } from '@/lib/time';
import type { StatementRow, StatementResult } from '@/lib/statement-rows';
import { SOLECOST_FOOTER_TEXT } from '@/lib/pdf-footer';
import type { PdfCompany } from '@/lib/pdf-letterhead';

// Hesap ekstresi dışa aktarımı (CSV ve PDF). İç ekstre sayfaları ve paylaşılan ekstre ortak kullanır.

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Dosya adında Türkçe harfler karşılıklarına çevrilir */
export const fileAscii = (s: string) => (s || '').replace(/ğ/g, 'g').replace(/Ğ/g, 'G').replace(/ü/g, 'u').replace(/Ü/g, 'U')
  .replace(/ş/g, 's').replace(/Ş/g, 'S').replace(/ı/g, 'i').replace(/İ/g, 'I')
  .replace(/ö/g, 'o').replace(/Ö/g, 'O').replace(/ç/g, 'c').replace(/Ç/g, 'C');

export type StatementExportInput = StatementResult & {
  partyName: string;
  currency: string;
  from: string; // yyyy-mm-dd
  to: string;
  /** Vade, miktar, fiyat sütunları ve kalem satırları */
  detailed: boolean;
  /** Cari türü: bakiyenin kimin borcu olduğunu yazmak için */
  kind: 'customer' | 'supplier';
  /** Ekstreyi gönderen firma (başlıkta unvan, logo ve iletişim) */
  company?: PdfCompany | null;
};

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const describe = (r: StatementRow) => (r.productCode ? `[${r.productCode}] ` : '') + (r.aciklama || '');

export function exportStatementCsv(p: StatementExportInput) {
  const cur = p.currency;
  const money = [`Borç (${cur})`, `Alacak (${cur})`, `Bakiye (${cur})`];
  const header = p.detailed
    ? ['Tarih', 'Vade', 'Hareket', 'Belge No', 'Açıklama', 'Miktar', 'Fiyat', ...money]
    : ['Tarih', 'Hareket', 'Belge No', 'Açıklama', ...money];
  const lines = p.rows.map(r => {
    const tail = [r.borc > 0 ? fmt(r.borc) : '', r.alacak > 0 ? fmt(r.alacak) : '', !r.isSubRow ? fmt(r.bakiye) : ''];
    return (p.detailed
      ? [formatDate(r.date), r.dueDate ? formatDate(r.dueDate) : '', r.hareket, r.belgeNo || '', describe(r),
         r.miktar || '', r.fiyat != null ? fmt(r.fiyat) : '', ...tail]
      : [formatDate(r.date), r.hareket, r.belgeNo || '', r.aciklama || '', ...tail]
    ).map(v => String(v).replace(/[;\r\n]+/g, ' ')).join(';');
  });
  const blob = new Blob(['﻿' + header.join(';') + '\n' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  download(blob, `${p.partyName || 'ekstre'}_hesap_ekstresi.csv`);
}

/** Ekstre PDF'ini indirir (tarayıcı) */
export async function exportStatementPdf(p: StatementExportInput) {
  const doc = await statementPdfDoc(p);
  doc.save(statementPdfName(p.partyName));
}

export const statementPdfName = (partyName: string) => `${fileAscii(partyName || 'ekstre')}_hesap_ekstresi.pdf`;

/** Bakiye kimin borcu: müşteri ekstresinde artı bakiye müşterinin, tedarikçi ekstresinde firmanın borcudur */
export function balanceSide(kind: 'customer' | 'supplier', balance: number): string {
  if (Math.abs(balance) < 0.005) return 'Hesap kapalı';
  if (kind === 'customer') return balance > 0 ? 'Müşteri borçlu' : 'Müşteri alacaklı';
  return balance > 0 ? 'Tedarikçi alacaklı' : 'Tedarikçi borçlu';
}

/** Ekstre PDF belgesi (yatay A4, proformayla aynı kimlik): tarayıcıda indirilir, sunucuda e-postaya eklenir */
export async function statementPdfDoc(p: StatementExportInput) {
  const { BORDO, INK, LINE, MUTED, SOFT, drawCompany, drawFooter, newPdf, pdfFont } = await import('@/lib/pdf-letterhead');
  const doc = await newPdf('landscape');
  const font = pdfFont(doc);
  const W = 297, H = 210, M = 14, R = W - M, BOTTOM = H - 18;
  const wrap = (s: string, w: number): string[] => doc.splitTextToSize(s, w);

  const ly = drawCompany(doc, p.company ?? { name: '' }, M, { phone: 'Tel', taxId: 'Vergi No', tr: true });
  font(18, 'black', BORDO); doc.text('HESAP EKSTRESİ', R, 18, { align: 'right' });
  font(8.4, 'normal', MUTED); doc.text(`${formatDate(p.from)} – ${formatDate(p.to)}  ·  ${p.currency}`, R, 24.5, { align: 'right' });

  // Cari ve özet kartları
  let y = Math.max(ly, 28) + 3;
  const sumW = 46, gap = 4, partyW = R - M - 3 * (sumW + gap);
  font(11, 'bold'); const name = wrap(p.partyName, partyW - 12).slice(0, 2);
  const cardH = Math.max(18, 10 + name.length * 5);
  doc.setFillColor(...SOFT); doc.roundedRect(M, y, partyW, cardH, 2.2, 2.2, 'F');
  doc.setFillColor(...BORDO); doc.rect(M, y + 3, 0.9, cardH - 6, 'F');
  font(6.6, 'bold', BORDO); doc.text(p.kind === 'customer' ? 'MÜŞTERİ' : 'TEDARİKÇİ', M + 6, y + 6.2, { charSpace: 0.25 });
  font(11, 'bold'); name.forEach((s, i) => doc.text(s, M + 6, y + 12 + i * 5));
  [['Toplam borç', fmt(p.totalBorc)], ['Toplam alacak', fmt(p.totalAlacak)], ['Bakiye', fmt(p.lastBalance)]].forEach(([k, v], i) => {
    const x = M + partyW + gap + i * (sumW + gap), last = i === 2;
    doc.setFillColor(...(last ? BORDO : SOFT)); doc.roundedRect(x, y, sumW, cardH, 2.2, 2.2, 'F');
    font(7, 'normal', last ? [255, 255, 255] : MUTED); doc.text(k, x + 5, y + 6);
    let size = 11.5; font(size, last ? 'black' : 'bold', last ? [255, 255, 255] : INK);
    while (size > 7 && doc.getTextWidth(v) > sumW - 9) { size -= 0.5; doc.setFontSize(size); }
    doc.text(v, x + 5, y + 11.8);
    if (last) { font(6.6, 'normal', [255, 255, 255]); doc.text(balanceSide(p.kind, p.lastBalance), x + 5, y + 15.6); }
  });
  y += cardH + 6;

  // Tablo
  type Col = { h: string; w: number; right?: boolean };
  const cols: Col[] = p.detailed
    ? [{ h: 'Tarih', w: 18 }, { h: 'Vade', w: 18 }, { h: 'Hareket', w: 25 }, { h: 'Belge No', w: 29 }, { h: 'Açıklama', w: 0 }, { h: 'Miktar', w: 24, right: true }, { h: 'Fiyat', w: 22, right: true }]
    : [{ h: 'Tarih', w: 22 }, { h: 'Hareket', w: 34 }, { h: 'Belge No', w: 38 }, { h: 'Açıklama', w: 0 }];
  cols.push({ h: 'Borç', w: 27, right: true }, { h: 'Alacak', w: 27, right: true }, { h: 'Bakiye', w: 29, right: true });
  const desc = cols.findIndex(c => !c.w);
  cols[desc].w = R - M - cols.reduce((a, c) => a + c.w, 0);
  const head = () => {
    doc.setFillColor(...BORDO); doc.roundedRect(M, y, R - M, 7.6, 1.6, 1.6, 'F');
    font(7.2, 'bold', [255, 255, 255]);
    let x = M;
    for (const c of cols) { doc.text(c.h, c.right ? x + c.w - 2 : x + 2, y + 5, c.right ? { align: 'right' } : undefined); x += c.w; }
    y += 7.6;
  };
  head();
  for (const r of p.rows) {
    const sub = !!r.isSubRow;
    const tail = [r.borc > 0 ? fmt(r.borc) : '', r.alacak > 0 ? fmt(r.alacak) : '', sub ? '' : fmt(r.bakiye)];
    const vals = p.detailed
      ? [sub ? '' : formatDate(r.date), r.dueDate ? formatDate(r.dueDate) : '', sub ? '' : r.hareket || '', r.belgeNo || '', describe(r), [r.miktar, r.miktar && r.birim].filter(Boolean).join(' '), r.fiyat != null ? fmt(r.fiyat) : '', ...tail]
      : [sub ? '' : formatDate(r.date), sub ? '' : r.hareket || '', r.belgeNo || '', describe(r), ...tail];
    font(sub ? 7.2 : 7.8);
    // Metin sütunları sığmazsa alt satıra iner; kesilmez
    const cells = vals.map((v, i) => (cols[i].right ? [String(v)] : wrap(String(v), cols[i].w - 3).slice(0, 4)));
    const h = 2.6 + Math.max(...cells.map(c => c.length)) * 3.5;
    if (y + h > BOTTOM) { doc.addPage(); doc.setFillColor(...BORDO); doc.rect(0, 0, W, 4, 'F'); font(8, 'bold', MUTED); doc.text(p.partyName, R, 10.5, { align: 'right' }); y = 14; head(); }
    if (sub) { doc.setFillColor(...SOFT); doc.rect(M, y, R - M, h, 'F'); }
    let x = M;
    cells.forEach((c, i) => {
      font(sub ? 7.2 : 7.8, !sub && i === cols.length - 1 ? 'bold' : 'normal', sub ? MUTED : INK);
      c.forEach((s, k) => doc.text(s, cols[i].right ? x + cols[i].w - 2 : x + 2, y + 4.2 + k * 3.5, cols[i].right ? { align: 'right' } : undefined));
      x += cols[i].w;
    });
    y += h;
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, y, R, y);
  }
  if (!p.rows.length) { font(8.4, 'normal', MUTED); doc.text('Bu tarih aralığında hareket yok.', W / 2, y + 9, { align: 'center' }); }

  drawFooter(doc, M, { legal: 'Bu ekstre bilgi amaçlıdır.', page: 'Sayfa', footer: SOLECOST_FOOTER_TEXT });
  doc.setProperties({ title: `Hesap ekstresi ${p.partyName}`, author: p.company?.name ?? '' });
  return doc;
}
