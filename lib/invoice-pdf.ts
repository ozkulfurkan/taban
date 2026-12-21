// Satış faturasının SoleCost PDF çıktısı (e-Belgesi olmayan faturalar için). Tarayıcı ve Node ortak kullanır.
import { legalNote } from '@/lib/einvoice/codes';
import { addJsPdfFooter } from '@/lib/pdf-footer';

const tr = (s: string) => (s || '').replace(/ğ/g,'g').replace(/Ğ/g,'G').replace(/ü/g,'u').replace(/Ü/g,'U')
  .replace(/ş/g,'s').replace(/Ş/g,'S').replace(/ı/g,'i').replace(/İ/g,'I')
  .replace(/ö/g,'o').replace(/Ö/g,'O').replace(/ç/g,'c').replace(/Ç/g,'C');

export const invoicePdfName = (invoiceNo: string | null | undefined) => `${tr(invoiceNo || 'fatura').replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`;

/** Satış / iade faturasının PDF'i (jsPDF): tarayıcıda indirilir, sunucuda e-postaya eklenir */
export async function invoicePdfDoc(invoice: any) {
  const { default: jsPDF } = await import('jspdf');
  const fmt2 = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210; const M = 15; let y = M;
  doc.setFillColor(37,99,235); doc.rect(0,0,W,24,'F');
  doc.setTextColor(255,255,255); doc.setFontSize(14); doc.setFont('helvetica','bold');
  doc.text('FATURA', M, 11);
  doc.setFontSize(9); doc.setFont('helvetica','normal');
  doc.text(tr(invoice.invoiceNo), M, 19);
  doc.text(tr(invoice.customer?.name ?? ''), W-M, 11, { align: 'right' });
  doc.text(new Date(invoice.date).toLocaleDateString('tr-TR'), W-M, 19, { align: 'right' });
  y = 34;
  doc.setTextColor(30,30,30); doc.setFontSize(8); doc.setFont('helvetica','bold');
  doc.setFillColor(241,245,249); doc.rect(M, y-3, W-2*M, 7, 'F');
  const cols = [8,60,18,22,22,18,22,22];
  const headers = ['#','Aciklama','Miktar','Fiyat','Tutar','Indirim','Net','KDV'];
  let x = M;
  headers.forEach((h,i) => { doc.text(h, x+1, y); x += cols[i]; }); y += 6;
  doc.setFont('helvetica','normal');
  (invoice.items||[]).forEach((item: any, idx: number) => {
    if (y > 260) { doc.addPage(); y = 15; }
    const tutar = item.quantity * item.unitPrice;
    const indirim = tutar * (item.discount??0)/100;
    const net = tutar - indirim;
    const kdv = net * invoice.vatRate / 100;
    x = M;
    [String(idx+1), tr((item.product?.code ? `[${item.product.code}] ` : '') + item.description).substring(0,30), String(item.quantity),
      fmt2(item.unitPrice), fmt2(tutar), fmt2(indirim), fmt2(net), fmt2(kdv)
    ].forEach((v,i) => { doc.text(v, x+1, y); x += cols[i]; });
    doc.setDrawColor(230,230,230); doc.line(M, y+2, W-M, y+2); y += 6;
  });
  y += 4; doc.setFont('helvetica','bold');
  const ihrac = !invoice.isReturn && invoice.einvoiceType === 'IHRACKAYITLI';
  const wh = invoice.withholdingAmount > 0 ? `   Tevkifat (${invoice.withholdingRate}/10): -${fmt2(invoice.withholdingAmount)}`
    : ihrac ? `   Vergiler dahil: ${fmt2(invoice.subtotal + invoice.vatAmount)} (KDV tahsil edilmez)` : '';
  doc.text(`Net Toplam: ${fmt2(invoice.subtotal)}   KDV (%${invoice.vatRate}): ${fmt2(invoice.vatAmount)}${tr(wh)}   ${wh ? tr('ÖDENECEK') : 'TOPLAM'}: ${fmt2(invoice.total)} ${invoice.currency}`, M, y);
  const legal = invoice.isReturn ? null : legalNote(invoice);
  if (legal) { doc.setFont('helvetica', 'normal'); y += 6; doc.text(doc.splitTextToSize(tr(legal), W - 2 * M), M, y); }
  addJsPdfFooter(doc);
  return doc;
}
