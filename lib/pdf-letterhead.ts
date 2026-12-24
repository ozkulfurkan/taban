// Belge PDF'lerinin ortak kimliği: Inter yazı tipi, bordo renkler, firma başlığı ve alt bilgi.
// Proforma, satış belgesi ve hesap ekstresi kullanır. Yazı tipi büyük olduğu için tarayıcıda yalnız PDF istenince yüklenir.
import type { jsPDF } from 'jspdf';
import { INTER_EXTRABOLD, INTER_REGULAR, INTER_SEMIBOLD } from '@/lib/fonts/inter';

export type RGB = [number, number, number];
export const BORDO: RGB = [107, 26, 44];
export const INK: RGB = [31, 20, 24];
export const MUTED: RGB = [122, 106, 111];
export const LINE: RGB = [231, 221, 224];
export const SOFT: RGB = [250, 246, 247];

export type PdfCompany = {
  name: string; address?: string | null; district?: string | null; city?: string | null; taxId?: string | null; taxOffice?: string | null;
  phone?: string | null; email?: string | null; website?: string | null; logoUrl?: string | null; bankInfo?: string | null;
};
export type FontStyle = 'normal' | 'bold' | 'black';

export async function newPdf(orientation: 'portrait' | 'landscape' = 'portrait'): Promise<jsPDF> {
  const { jsPDF: PDF } = await import('jspdf');
  const doc: jsPDF = new PDF({ orientation, unit: 'mm', format: 'a4', compress: true });
  for (const [file, data, style] of [['r', INTER_REGULAR, 'normal'], ['s', INTER_SEMIBOLD, 'bold'], ['x', INTER_EXTRABOLD, 'black']] as const) {
    doc.addFileToVFS(`inter-${file}.ttf`, data);
    doc.addFont(`inter-${file}.ttf`, 'Inter', style);
  }
  return doc;
}

export const pdfFont = (doc: jsPDF) => (size: number, style: FontStyle = 'normal', color: RGB = INK) => {
  doc.setFont('Inter', style); doc.setFontSize(size); doc.setTextColor(...color);
};

/** "Merkez Mah. 12, Bağcılar / İstanbul": adreste zaten geçen ilçe ve il yinelenmez */
export function placeOf(a: { address?: string | null; district?: string | null; city?: string | null; country?: string | null }, withCountry = false) {
  const base = (a.address ?? '').replace(/\s+/g, ' ').trim();
  const low = base.toLocaleLowerCase('tr');
  const rest = [a.district, a.city, withCountry ? a.country : null].map(x => x?.trim()).filter((x): x is string => !!x && !low.includes(x.toLocaleLowerCase('tr')));
  return [base, rest.join(' / ')].filter(Boolean).join(', ');
}

/** Sayfa başındaki bordo şerit, logo, unvan ve iletişim; kullanılan son satırın y değerini döner */
export function drawCompany(doc: jsPDF, company: PdfCompany, M: number, t: { phone: string; taxId: string; tr: boolean }): number {
  const font = pdfFont(doc);
  const wrap = (s: string, w: number): string[] => doc.splitTextToSize(s, w);
  doc.setFillColor(...BORDO); doc.rect(0, 0, doc.internal.pageSize.getWidth(), 4, 'F');
  let y = 16;
  let logo = false;
  if (company.logoUrl?.startsWith('data:image/')) {
    try {
      const pr = doc.getImageProperties(company.logoUrl);
      const k = Math.min(52 / pr.width, 20 / pr.height);
      doc.addImage(company.logoUrl, pr.fileType, M, 12, pr.width * k, pr.height * k);
      y = 12 + pr.height * k + 6;
      logo = true;
    } catch { /* okunamayan logo: yalnız unvan yazılır */ }
  }
  font(logo ? 9.5 : 12.5, logo ? 'bold' : 'black');
  for (const s of wrap(company.name, 92).slice(0, 2)) { doc.text(s, M, y); y += logo ? 4.4 : 6; }
  font(7.6, 'normal', MUTED);
  const contact = [
    placeOf(company),
    [company.phone && `${t.phone}: ${company.phone}`, company.email, company.website?.replace(/^https?:\/\//, '')].filter(Boolean).join('  ·  '),
    company.taxId ? `${t.tr && company.taxOffice ? `${company.taxOffice} V.D. ` : `${t.taxId}: `}${company.taxId}` : '',
  ].filter(Boolean);
  for (const s of contact.flatMap(c => wrap(c, 92).slice(0, 3))) { doc.text(s, M, y); y += 3.7; }
  return y;
}

/** Her sayfanın altı: açıklama, sayfa numarası ve SoleCost satırı */
export function drawFooter(doc: jsPDF, M: number, t: { legal: string; page: string; footer: string }) {
  const font = pdfFont(doc);
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, H - 15, W - M, H - 15);
    font(6.8, 'normal', MUTED); if (t.legal) doc.text(t.legal, M, H - 11);
    doc.text(`${t.page} ${i} / ${n}`, W - M, H - 11, { align: 'right' });
    font(6.2, 'normal', [170, 158, 162]); doc.text(t.footer, M, H - 7.4);
  }
}
