// Proforma faturanın PDF'i (A4, Türkçe / İngilizce). Tek üretici: web yazdırma, mobil paylaşma ve e-posta aynı belgeyi kullanır.
// Yalnız sunucuda çalışır (gömülü yazı tipi büyük). Tasarım: üstte bordo şerit, firma ve belge kimliği; müşteri ve koşullar
// yan yana iki kart; ince çizgili kalem tablosu; sağda toplamlar ve bordo genel toplam; altta banka, not ve imza alanı.
import type { jsPDF } from 'jspdf';
import { INTER_EXTRABOLD, INTER_REGULAR, INTER_SEMIBOLD } from '@/lib/fonts/inter';
import { formatIban, parseBankInfo } from '@/lib/bank-info';
import { amountInWords } from '@/lib/einvoice/amount-words';
import { PROFORMA_TEXT, proformaSizes, proformaUnit, type ProformaItem, type ProformaLang } from '@/lib/proforma';

type RGB = [number, number, number];
const BORDO: RGB = [107, 26, 44];
const INK: RGB = [31, 20, 24];
const MUTED: RGB = [122, 106, 111];
const LINE: RGB = [231, 221, 224];
const SOFT: RGB = [250, 246, 247];

const W = 210, H = 297, M = 16, R = W - M, BOTTOM = H - 17;

export type ProformaPdfInput = {
  proforma: {
    no: string; date: Date | string; validUntil?: Date | string | null; currency: string; items: unknown;
    subtotal: number; vatRate: number; vatAmount: number; total: number;
    paymentTerms?: string | null; deliveryTerms?: string | null; notes?: string | null;
    customer: { name: string; taxId?: string | null; taxOffice?: string | null; address?: string | null; district?: string | null; city?: string | null; country?: string | null; isForeign?: boolean; phone?: string | null; email?: string | null };
  };
  company: {
    name: string; address?: string | null; district?: string | null; city?: string | null; taxId?: string | null; taxOffice?: string | null;
    phone?: string | null; email?: string | null; website?: string | null; logoUrl?: string | null; bankInfo?: string | null;
  };
  lang: ProformaLang;
};

/** "Merkez Mah. 12, Bağcılar / İstanbul": adreste zaten geçen ilçe ve il yinelenmez */
function placeOf(a: { address?: string | null; district?: string | null; city?: string | null; country?: string | null }, withCountry = false) {
  const base = (a.address ?? '').replace(/\s+/g, ' ').trim();
  const low = base.toLocaleLowerCase('tr');
  const rest = [a.district, a.city, withCountry ? a.country : null].map(x => x?.trim()).filter((x): x is string => !!x && !low.includes(x.toLocaleLowerCase('tr')));
  return [base, rest.join(' / ')].filter(Boolean).join(', ');
}

/** Kayıttaki Türkçe ülke adının İngilizcesi ("Almanya" → "Germany"); bilinmiyorsa yazıldığı gibi */
export function countryEn(name: string | null | undefined): string | null {
  const n = name?.trim();
  if (!n) return null;
  const tr = new Intl.DisplayNames(['tr'], { type: 'region', fallback: 'none' }), en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const low = n.toLocaleLowerCase('tr');
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    if (tr.of(code)?.toLocaleLowerCase('tr') === low) return en.of(code) ?? n;
  }
  return n;
}

export async function proformaPdf({ proforma: p, company, lang }: ProformaPdfInput): Promise<Buffer> {
  const { jsPDF: PDF } = await import('jspdf');
  const doc: jsPDF = new PDF({ unit: 'mm', format: 'a4', compress: true });
  for (const [file, data, style] of [['r', INTER_REGULAR, 'normal'], ['s', INTER_SEMIBOLD, 'bold'], ['x', INTER_EXTRABOLD, 'black']] as const) {
    doc.addFileToVFS(`inter-${file}.ttf`, data);
    doc.addFont(`inter-${file}.ttf`, 'Inter', style);
  }
  const t = PROFORMA_TEXT[lang];
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';
  const money = (n: number, min = 2, max = 2) => n.toLocaleString(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
  const cur = (n: number) => `${money(n)} ${p.currency}`;
  const day = (d: Date | string) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'tr-TR',
    { timeZone: 'Europe/Istanbul', day: '2-digit', month: lang === 'en' ? 'short' : '2-digit', year: 'numeric' });
  const items = (Array.isArray(p.items) ? p.items : []) as ProformaItem[];

  const font = (size: number, style: 'normal' | 'bold' | 'black' = 'normal', color: RGB = INK) => { doc.setFont('Inter', style); doc.setFontSize(size); doc.setTextColor(...color); };
  const wrap = (s: string, w: number): string[] => doc.splitTextToSize(s, w);
  const label = (s: string, x: number, y: number) => { font(6.6, 'bold', BORDO); doc.text(s, x, y, { charSpace: 0.25 }); };

  // --- Üst bölüm ---
  doc.setFillColor(...BORDO); doc.rect(0, 0, W, 4, 'F');
  let ly = 16;
  let logo = false;
  if (company.logoUrl?.startsWith('data:image/')) {
    try {
      const pr = doc.getImageProperties(company.logoUrl);
      const k = Math.min(52 / pr.width, 20 / pr.height);
      doc.addImage(company.logoUrl, pr.fileType, M, 12, pr.width * k, pr.height * k);
      ly = 12 + pr.height * k + 6;
      logo = true;
    } catch { /* okunamayan logo: yalnız unvan yazılır */ }
  }
  font(logo ? 9.5 : 12.5, logo ? 'bold' : 'black');
  for (const s of wrap(company.name, 92).slice(0, 2)) { doc.text(s, M, ly); ly += logo ? 4.4 : 6; }
  font(7.6, 'normal', MUTED);
  const contact = [
    placeOf(company),
    [company.phone && `${t.phone}: ${company.phone}`, company.email, company.website?.replace(/^https?:\/\//, '')].filter(Boolean).join('  ·  '),
    company.taxId ? `${lang === 'tr' && company.taxOffice ? `${company.taxOffice} V.D. ` : `${t.taxId}: `}${company.taxId}` : '',
  ].filter(Boolean);
  for (const s of contact.flatMap(c => wrap(c, 92).slice(0, 3))) { doc.text(s, M, ly); ly += 3.7; }

  font(19, 'black', BORDO); doc.text(t.title, R, 19, { align: 'right' });
  let ry = 27;
  for (const [k, v] of [[t.no, p.no], [t.date, day(p.date)], ...(p.validUntil ? [[t.validUntil, day(p.validUntil)]] : [])]) {
    font(8, 'normal', MUTED); doc.text(k, R - 32, ry, { align: 'right' });
    font(8.6, 'bold'); doc.text(v, R, ry, { align: 'right' });
    ry += 5;
  }

  // --- Müşteri ve koşullar ---
  let y = Math.max(ly, ry) + 4;
  const cw = 108, gap = 6, tx = M + cw + gap, tw = R - tx;
  const c = p.customer;
  font(10.5, 'bold'); const cName = wrap(c.name, cw - 12).slice(0, 3);
  font(7.8);
  const cLines = [
    placeOf(lang === 'en' ? { ...c, country: countryEn(c.country) } : c, !!c.isForeign),
    c.taxId ? (lang === 'tr' && c.taxOffice ? `${c.taxOffice} V.D. ${c.taxId}` : `${t.taxId}: ${c.taxId}`) : '',
    [c.phone, c.email].filter(Boolean).join('  ·  '),
  ].filter(Boolean).flatMap(s => wrap(s, cw - 12).slice(0, 4));
  const terms = ([[t.payment, p.paymentTerms], [t.delivery, p.deliveryTerms], [t.currency, p.currency]] as const)
    .filter(([, v]) => v).map(([k, v]) => { font(8.2, 'bold'); return { k, v: wrap(v!, tw - 12).slice(0, 3) }; });
  const termsH = terms.reduce((a, x) => a + 3.6 + x.v.length * 3.8 + 1.4, 0);
  const cardH = Math.max(11 + cName.length * 4.8 + cLines.length * 3.8 + 3, 11 + termsH + 1, 28);
  doc.setFillColor(...SOFT); doc.roundedRect(M, y, cw, cardH, 2.2, 2.2, 'F'); doc.roundedRect(tx, y, tw, cardH, 2.2, 2.2, 'F');
  doc.setFillColor(...BORDO); doc.rect(M, y + 3, 0.9, cardH - 6, 'F');
  label(t.customer, M + 6, y + 6.5); label(t.terms, tx + 6, y + 6.5);
  let cy = y + 12.2;
  font(10.5, 'bold'); for (const s of cName) { doc.text(s, M + 6, cy); cy += 4.8; }
  font(7.8, 'normal', MUTED); for (const s of cLines) { doc.text(s, M + 6, cy); cy += 3.8; }
  let ty = y + 11.8;
  for (const x of terms) {
    font(7, 'normal', MUTED); doc.text(x.k, tx + 6, ty); ty += 3.6;
    font(8.2, 'bold'); for (const s of x.v) { doc.text(s, tx + 6, ty); ty += 3.8; }
    ty += 1.4;
  }
  y += cardH + 8;

  // --- Kalemler ---
  const hasDisc = items.some(i => i.discount > 0);
  const right = { amount: R - 2, disc: R - 33, price: hasDisc ? R - 47 : R - 35 };
  const qtyR = right.price - 27;
  const descX = M + 9, descW = qtyR - 25 - descX;
  const head = () => {
    doc.setFillColor(...BORDO); doc.roundedRect(M, y, R - M, 8, 1.6, 1.6, 'F');
    font(7.2, 'bold', [255, 255, 255]);
    const b = y + 5.2;
    doc.text('#', M + 3, b); doc.text(t.item, descX, b); doc.text(t.qty, qtyR, b, { align: 'right' }); doc.text(t.price, right.price, b, { align: 'right' });
    if (hasDisc) doc.text(t.disc, right.disc, b, { align: 'right' });
    doc.text(t.amount, right.amount, b, { align: 'right' });
    y += 8;
  };
  const newPage = () => { doc.addPage(); doc.setFillColor(...BORDO); doc.rect(0, 0, W, 4, 'F'); font(8, 'bold', MUTED); doc.text(p.no, R, 12, { align: 'right' }); y = 17; };
  head();
  items.forEach((it, idx) => {
    font(8.6, 'bold'); const name = wrap(it.description, descW).slice(0, 6);
    font(7.2);
    const sz = proformaSizes(it.sizes);
    const sub = [it.code ? wrap(it.code, descW).slice(0, 1) : [], sz ? wrap(`${t.sizes}  ${sz}`, descW).slice(0, 4) : [], it.notes ? wrap(it.notes, descW).slice(0, 4) : []].flat();
    const h = 5.4 + name.length * 3.9 + sub.length * 3.4;
    if (y + h > BOTTOM) { newPage(); head(); }
    let b = y + 5.6;
    font(7.6, 'normal', MUTED); doc.text(String(idx + 1), M + 3, b);
    font(8.4); doc.text(`${money(it.quantity, 0, 3)}${it.unit ? ` ${proformaUnit(it.unit, lang)}` : ''}`, qtyR, b, { align: 'right' });
    doc.text(money(it.unitPrice, 2, 4), right.price, b, { align: 'right' });
    if (hasDisc && it.discount > 0) { font(8.4, 'normal', BORDO); const d = money(it.discount, 0, 2); doc.text(lang === 'en' ? `${d}%` : `%${d}`, right.disc, b, { align: 'right' }); }
    font(8.6, 'bold'); doc.text(money(it.total), right.amount, b, { align: 'right' });
    for (const s of name) { doc.text(s, descX, b); b += 3.9; }
    b -= 0.3; font(7.2, 'normal', MUTED); for (const s of sub) { doc.text(s, descX, b); b += 3.4; }
    y += h;
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, y, R, y);
  });

  // --- Toplamlar (solda yazıyla tutar) ---
  const gross = items.reduce((a, i) => a + i.quantity * i.unitPrice, 0);
  const disc = Math.round((gross - p.subtotal) * 100) / 100;
  const rows: [string, string][] = [
    ...(disc >= 0.01 ? [[t.gross, cur(gross)], [t.discount, `−${cur(disc)}`]] as [string, string][] : []),
    ...(p.vatRate > 0 || disc >= 0.01 ? [[t.subtotal, cur(p.subtotal)]] as [string, string][] : []),
    ...(p.vatRate > 0 ? [[lang === 'en' ? `${t.vat} ${money(p.vatRate, 0, 2)}%` : `${t.vat} %${money(p.vatRate, 0, 2)}`, cur(p.vatAmount)]] as [string, string][] : []),
  ];
  const totalsH = rows.length * 5.4 + 20;
  if (y + totalsH > BOTTOM) newPage();
  y += 7;
  const bx = R - 82;
  const top = y;
  for (const [k, v] of rows) {
    font(8.2, 'normal', MUTED); doc.text(k, bx + 5, y);
    font(8.6); doc.text(v, R - 5, y, { align: 'right' });
    y += 5.4;
  }
  doc.setFillColor(...BORDO); doc.roundedRect(bx, y - 2, 82, 12.5, 2.2, 2.2, 'F');
  font(7.4, 'bold', [255, 255, 255]); doc.text(t.total, bx + 5, y + 5.5);
  let ts = 13; font(ts, 'black', [255, 255, 255]);
  while (ts > 8 && doc.getTextWidth(cur(p.total)) > 46) { ts -= 0.5; doc.setFontSize(ts); }
  doc.text(cur(p.total), R - 5, y + 5.9, { align: 'right' });
  // Sol sütun: yazıyla tutar ve (sığarsa) notlar; uzun not sona kalır
  const lw = bx - M - 8;
  let left = top;
  if (lang === 'tr') { font(7.4, 'normal', MUTED); const w = wrap(amountInWords(p.total, p.currency), lw); doc.text(w, M, left); left += w.length * 3.5 + 3.5; }
  font(8); const noteText = p.notes?.trim() ?? '';
  let notes = noteText ? wrap(noteText, lw) : [];
  if (notes.length && notes.length <= 9 && left + 5 + notes.length * 3.9 <= BOTTOM) {
    label(t.notes, M, left); left += 4.8;
    font(8); for (const s of notes) { doc.text(s, M, left); left += 3.9; }
    notes = [];
  } else if (noteText) notes = wrap(noteText, R - M);
  y = Math.max(y + 18, left + 5);

  // --- Banka bilgileri (solda) ve kaşe / imza alanı (sağda) ---
  const signW = 62, signH = 27, bw = R - M - signW - 6;
  const banks = parseBankInfo(company.bankInfo).filter(b => b.iban?.trim() || b.bankName?.trim());
  const raw = company.bankInfo?.trim() ?? '';
  font(8); const plain = !banks.length && raw && !/^[[{]/.test(raw) ? wrap(raw, bw).slice(0, 12) : [];
  const bankH = (b: (typeof banks)[number]) => (b.accountName?.trim() ? 14.4 : 10.8);
  const blockH = Math.max(signH, plain.length ? 5 + plain.length * 3.8 : 0, banks.length ? 5 + banks.slice(0, 2).reduce((h, b) => h + bankH(b) + 2, -3.5) : 0);
  if (y + blockH > BOTTOM) newPage();
  const sy = y - 2.5;
  doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.setLineDashPattern([1.2, 1.2], 0);
  doc.roundedRect(R - signW, sy, signW, signH, 2, 2, 'S'); doc.setLineDashPattern([], 0);
  font(7, 'normal', MUTED); doc.text(t.sign, R - signW / 2, sy + signH - 3.5, { align: 'center' });
  const signPage = doc.getNumberOfPages(), signEnd = sy + signH;
  if (banks.length || plain.length) { label(t.bank, M, y); y += 5; }
  for (const s of plain) { font(8); doc.text(s, M, y); y += 3.8; }
  for (const b of banks) {
    const h = bankH(b);
    if (y - 1.5 + h > BOTTOM) newPage();
    doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.roundedRect(M, y - 1.5, bw, h, 1.8, 1.8, 'S');
    font(8, 'bold'); doc.text(wrap(b.bankName?.trim() || 'IBAN', bw - 8)[0], M + 4, y + 3.3);
    if (b.iban) { font(8.4); doc.text(wrap(formatIban(b.iban), bw - 8)[0], M + 4, y + 7.4); }
    if (b.accountName?.trim()) { font(7, 'normal', MUTED); doc.text(wrap(`${t.account}: ${b.accountName.trim()}`, bw - 8)[0], M + 4, y + 11); }
    y += h + 2;
  }
  if (doc.getNumberOfPages() === signPage) y = Math.max(y, signEnd);

  // --- Uzun notlar ---
  if (notes.length) {
    y += 6;
    if (y + 9 > BOTTOM) newPage();
    label(t.notes, M, y); y += 5;
    for (const s of notes) { if (y > BOTTOM) newPage(); font(8); doc.text(s, M, y); y += 3.9; }
  }

  // --- Alt bilgi (her sayfa) ---
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, H - 15, R, H - 15);
    font(6.8, 'normal', MUTED); doc.text(t.legal, M, H - 11);
    doc.text(`${t.page} ${i} / ${n}`, R, H - 11, { align: 'right' });
    font(6.2, 'normal', [170, 158, 162]); doc.text(t.footer, M, H - 7.4);
  }
  doc.setProperties({ title: `${t.title} ${p.no}`, author: company.name });
  return Buffer.from(doc.output('arraybuffer'));
}
