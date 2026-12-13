// PDF ve yazdırma çıktılarının altındaki tek satırlık SoleCost alt yazısı.
// Web (jsPDF ve HTML şablonları) ile mobil (@shared/pdf-footer) aynı metni kullanır.
// İleride Pro üyelikte kapatılabilir olacak; şimdilik her belgede görünür.

export const SOLECOST_FOOTER_TEXT = 'Bu belge SoleCost ile hazırlandı · solecost.com';

/** jsPDF'in yerleşik yazı tipi Türkçe karakter ve "·" içermediği için */
export const SOLECOST_FOOTER_ASCII = 'Bu belge SoleCost ile hazirlandi - solecost.com';

/** HTML belgelerin sonuna (</body> öncesi) eklenir */
export function footerHtml(): string {
  return `<div class="sc-footer" style="margin-top:6mm;text-align:center;font:7.5pt Helvetica,Arial,sans-serif;color:#9ca3af">${SOLECOST_FOOTER_TEXT}</div>`;
}

/** HTML metnine, </body> öncesine alt yazıyı ekler (yoksa sona) */
export function withFooter(html: string): string {
  const i = html.lastIndexOf('</body>');
  return i < 0 ? html + footerHtml() : html.slice(0, i) + footerHtml() + html.slice(i);
}

type JsPdfLike = {
  getNumberOfPages(): number;
  setPage(n: number): unknown;
  setFont(name: string, style?: string): unknown;
  setFontSize(n: number): unknown;
  setTextColor(r: number, g: number, b: number): unknown;
  text(t: string, x: number, y: number, opts?: { align?: 'center' }): unknown;
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
};

/** jsPDF belgesinin her sayfasının en altına alt yazıyı yazar; doc.save'den hemen önce çağrılır */
export function addJsPdfFooter(doc: JsPdfLike): void {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(156, 163, 175);
    doc.text(SOLECOST_FOOTER_ASCII, W / 2, H - 5, { align: 'center' });
  }
}
