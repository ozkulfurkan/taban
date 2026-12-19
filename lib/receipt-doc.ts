// Makbuz belgesi (tahsilat / tediye / çek iade): satırların çıkarılması, toplamlar ve A4 çıktı (ASIL + SURET).
// Veritabanına erişmez; sunucu (makbuz keserken) ve tarayıcı (yazdırırken) aynı kodu kullanır.
import { amountInWords } from '@/lib/einvoice/amount-words';
import { round2 } from '@/lib/money';
import { formatDate } from '@/lib/time';

export type ReceiptTypeKey = 'TAHSILAT' | 'TEDIYE' | 'CEK_IADE';

export const RECEIPT_PREFIX: Record<ReceiptTypeKey, string> = { TAHSILAT: 'TM', TEDIYE: 'TD', CEK_IADE: 'CI' };
export const RECEIPT_TITLE: Record<ReceiptTypeKey, string> = {
  TAHSILAT: 'TAHSİLAT MAKBUZU',
  TEDIYE: 'TEDİYE MAKBUZU',
  CEK_IADE: 'ÇEK İADE MAKBUZU',
};

/** Cariye bakiye etkisi olmayan kayıtlar makbuza girmez */
export const NON_RECEIPT_METHODS = ['Borç Fişi', 'Alacak Fişi', 'Bakiye Düzeltme'];

export type ReceiptParty = { name: string; taxId?: string | null; taxOffice?: string | null; address?: string | null };
export type ReceiptIssuer = ReceiptParty & { phone?: string | null; email?: string | null; mersisNo?: string | null; logoUrl?: string | null };

export type ReceiptLine = {
  /** Çek, Nakit, Havale/EFT, Kredi Kartı… */
  method: string;
  date: string;
  amount: number;
  currency: string;
  cekNo?: string | null;
  bank?: string | null;
  /** Keşideci (çek sahibi) */
  drawer?: string | null;
  dueDate?: string | null;
  note?: string | null;
};

export type ReceiptDoc = {
  type: ReceiptTypeKey;
  no: string;
  date: string | Date;
  /** Çek iadesinde yön: müşteriye verilen ya da tedarikçiden alınan */
  direction?: 'customer' | 'supplier';
  party: ReceiptParty;
  issuer: ReceiptIssuer;
  lines: ReceiptLine[];
  notes?: string | null;
  createdByName?: string | null;
  cancelledAt?: string | Date | null;
  cancelReason?: string | null;
};

export function receiptPrefix(type: ReceiptTypeKey, year: number) {
  return `${RECEIPT_PREFIX[type]}-${year}-`;
}

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Çekin iadede hangi cariye döneceği: tedarikçiye verilmiş ya da kendi çekimiz → tedarikçi, değilse müşteri */
export function returnSide(c: { durum: string; customerId: string | null; supplierId: string | null }): 'customer' | 'supplier' | null {
  if (c.durum === 'TEDARIKCI_VERILDI' || (c.supplierId && !c.customerId)) return c.supplierId ? 'supplier' : null;
  if (c.customerId && (c.durum === 'PORTFOY' || c.durum === 'KARSILIKS')) return 'customer';
  return null;
}

/** Çek kaydından makbuz satırı */
export function cekLine(c: {
  islemTarihi: Date | string; vadesi: Date | string; tutar: number; currency: string;
  seriNo?: string | null; bankasi?: string | null; cekSahibi?: string | null; borclu?: string | null; aciklama?: string | null;
}, opts: { date?: Date | string } = {}): ReceiptLine {
  return {
    method: 'Çek',
    date: iso(opts.date ?? c.islemTarihi)!,
    amount: round2(c.tutar),
    currency: c.currency || 'TRY',
    cekNo: c.seriNo || null,
    bank: c.bankasi || null,
    drawer: c.cekSahibi || c.borclu || null,
    dueDate: iso(c.vadesi),
  };
}

/** Ödeme notundaki "Çek No: … | Banka: … | Vade: gg.aa.yyyy | Sahibi: …" alanlarını ayırır */
export function parsePaymentNotes(notes?: string | null) {
  const out: { cekNo?: string; bank?: string; dueDate?: string; drawer?: string; rest: string[] } = { rest: [] };
  for (const part of (notes || '').split('|').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(Çek No|Banka|Vade|Sahibi|Borçlu):\s*(.*)$/);
    if (!m) { out.rest.push(part); continue; }
    const v = m[2].trim();
    if (m[1] === 'Çek No') out.cekNo = v;
    else if (m[1] === 'Banka') out.bank = v;
    else if (m[1] === 'Vade') {
      const d = v.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      out.dueDate = d ? `${d[3]}-${d[2]}-${d[1]}T12:00:00.000Z` : undefined;
    } else out.drawer = v;
  }
  return out;
}

/**
 * Ödeme / tahsilat kaydından makbuz satırı. Bağlı çek varsa çek bilgileri ondan alınır;
 * yoksa (cari sayfasından girilmiş çekli ödeme) nottaki alanlardan.
 * Tutar cari dövizindedir; çekin asıl dövizi farklıysa satıra o yazılır.
 */
export function paymentLine(p: {
  date: Date | string; amount: number; currency: string; method?: string | null; notes?: string | null;
  originalAmount?: number | null; originalCurrency?: string | null;
}, cek?: Parameters<typeof cekLine>[0] | null): ReceiptLine {
  const method = p.method || 'Nakit';
  const parsed = parsePaymentNotes(p.notes);
  const fx = p.originalAmount != null && p.originalCurrency && p.originalCurrency !== p.currency;
  const base: ReceiptLine = {
    method,
    date: iso(p.date)!,
    amount: round2(fx ? p.originalAmount! : p.amount),
    currency: (fx ? p.originalCurrency : p.currency) || 'TRY',
    note: parsed.rest.join(' · ') || null,
  };
  if (method !== 'Çek') return base;
  if (cek) return { ...cekLine(cek, { date: p.date }), amount: base.amount, currency: base.currency, note: base.note };
  return { ...base, cekNo: parsed.cekNo || null, bank: parsed.bank || null, drawer: parsed.drawer || null, dueDate: parsed.dueDate || null };
}

/** Döviz bazında toplamlar (makbuzda birden çok döviz olabilir) */
export function receiptTotals(lines: Pick<ReceiptLine, 'amount' | 'currency'>[]) {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.currency, round2((m.get(l.currency) ?? 0) + l.amount));
  return Array.from(m, ([currency, amount]) => ({ currency, amount }));
}

/** Veritabanı satırından yazdırılabilir belge */
export function toReceiptDoc(r: {
  type: ReceiptTypeKey | string; no: string; date: Date | string; supplierId?: string | null; party: unknown; issuer: unknown; lines: unknown;
  notes?: string | null; createdByName?: string | null; cancelledAt?: Date | string | null; cancelReason?: string | null;
}): ReceiptDoc {
  return {
    type: r.type as ReceiptTypeKey, no: r.no, date: r.date,
    direction: r.supplierId ? 'supplier' : 'customer',
    party: r.party as ReceiptParty, issuer: r.issuer as ReceiptIssuer, lines: r.lines as ReceiptLine[],
    notes: r.notes, createdByName: r.createdByName, cancelledAt: r.cancelledAt, cancelReason: r.cancelReason,
  };
}

// ─── Çıktı ──────────────────────────────────────────────────────────────────

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Belgenin metin gövdesi: kimden / kime, ne kadar, ne için */
export function receiptSentence(doc: ReceiptDoc) {
  const totals = receiptTotals(doc.lines).map(t => `${money(t.amount)} ${t.currency}`).join(' + ');
  const p = doc.party.name;
  switch (doc.type) {
    // Ünvana ek getirilmez (ses uyumu); "hesabına / hesabından" kalıbı kullanılır
    case 'TAHSILAT': return `Aşağıda dökümü yapılan toplam ${totals}, ${p} hesabına tahsil edilmiştir.`;
    case 'TEDIYE': return `Aşağıda dökümü yapılan toplam ${totals}, ${p} hesabına ödenmiştir.`;
    default:
      return doc.direction === 'supplier'
        ? `${p} hesabına daha önce verilen, aşağıda dökümü yapılan toplam ${totals} tutarındaki çek(ler) geri alınmıştır.`
        : `${p} hesabından daha önce alınan, aşağıda dökümü yapılan toplam ${totals} tutarındaki çek(ler) iade edilmiştir.`;
  }
}

/** "Teslim eden" / "Teslim alan" taraflar */
function signatories(doc: ReceiptDoc): [string, string] {
  const us = doc.issuer.name, them = doc.party.name;
  if (doc.type === 'TAHSILAT') return [them, us];
  if (doc.type === 'TEDIYE') return [us, them];
  return doc.direction === 'supplier' ? [them, us] : [us, them];
}

function copyHtml(doc: ReceiptDoc, copy: 'ASIL' | 'SURET') {
  const hasCek = doc.lines.some(l => l.method === 'Çek');
  const head = hasCek
    ? '<th>Tür</th><th>Çek No</th><th>Banka / Şube</th><th>Keşideci</th><th>Vade</th><th class="n">Tutar</th>'
    : '<th>Tür</th><th>Tarih</th><th>Açıklama</th><th class="n">Tutar</th>';
  const rows = doc.lines.map(l => hasCek
    ? `<tr><td>${esc(l.method)}</td><td>${esc(l.cekNo || '')}</td><td>${esc(l.bank || '')}</td><td>${esc(l.drawer || '')}</td><td>${l.dueDate ? esc(formatDate(l.dueDate)) : ''}</td><td class="n">${money(l.amount)} ${esc(l.currency)}</td></tr>`
    : `<tr><td>${esc(l.method)}</td><td>${esc(formatDate(l.date))}</td><td>${esc(l.note || '')}</td><td class="n">${money(l.amount)} ${esc(l.currency)}</td></tr>`).join('');
  const totals = receiptTotals(doc.lines);
  const cols = hasCek ? 5 : 3;
  const totalRows = totals.map(t => `<tr class="tot"><td colspan="${cols}">TOPLAM</td><td class="n">${money(t.amount)} ${esc(t.currency)}</td></tr>`).join('');
  const words = totals.map(t => amountInWords(t.amount, t.currency)).join(' + ');
  const i = doc.issuer, p = doc.party;
  const [giver, taker] = signatories(doc);
  const idLine = (x: ReceiptParty) => [x.taxOffice ? `V.D.: ${esc(x.taxOffice)}` : '', x.taxId ? `${x.taxId.length === 11 ? 'TCKN' : 'VKN'}: ${esc(x.taxId)}` : ''].filter(Boolean).join(' · ');
  return `<section class="copy${doc.cancelledAt ? ' cancelled' : ''}">
  ${doc.cancelledAt ? `<div class="void">İPTAL</div>` : ''}
  <header>
    <div class="issuer">
      ${i.logoUrl ? `<img src="${esc(i.logoUrl)}" alt="">` : ''}
      <div><b>${esc(i.name)}</b><br>${esc(i.address || '')}<br>${idLine(i)}${i.mersisNo ? ` · MERSİS: ${esc(i.mersisNo)}` : ''}${i.phone ? `<br>Tel: ${esc(i.phone)}` : ''}</div>
    </div>
    <div class="meta">
      <div class="copytag">${copy}</div>
      <h1>${RECEIPT_TITLE[doc.type]}</h1>
      <table class="kv"><tr><td>Belge No</td><td><b>${esc(doc.no)}</b></td></tr><tr><td>Tarih</td><td>${esc(formatDate(doc.date))}</td></tr></table>
    </div>
  </header>
  <div class="party"><b>${doc.type === 'TAHSILAT' || (doc.type === 'CEK_IADE' && doc.direction !== 'supplier') ? 'Müşteri' : 'Tedarikçi'}:</b> ${esc(p.name)}${idLine(p) ? ` · ${idLine(p)}` : ''}${p.address ? `<br>${esc(p.address)}` : ''}</div>
  <p class="sentence">${esc(receiptSentence(doc))}</p>
  <table class="lines"><thead><tr>${head}</tr></thead><tbody>${rows}${totalRows}</tbody></table>
  <p class="words">${esc(words)}</p>
  ${doc.notes ? `<p class="note"><b>Açıklama:</b> ${esc(doc.notes)}</p>` : ''}
  ${doc.cancelledAt ? `<p class="note"><b>İptal:</b> ${esc(formatDate(doc.cancelledAt))}${doc.cancelReason ? ` — ${esc(doc.cancelReason)}` : ''}</p>` : ''}
  <div class="sign">
    <div><b>TESLİM EDEN</b><br>${esc(giver)}<br><span>Adı Soyadı / İmza / Kaşe</span></div>
    <div><b>TESLİM ALAN</b><br>${esc(taker)}<br><span>Adı Soyadı / İmza / Kaşe</span></div>
  </div>
  <footer>Bu belge SoleCost ile düzenlenmiştir · ${esc(doc.no)}${doc.createdByName ? ` · Düzenleyen: ${esc(doc.createdByName)}` : ''}</footer>
</section>`;
}

/**
 * A4 çıktı: üst yarı ASIL, alt yarı SURET. Satır sayısı yarım sayfaya sığmayacak kadar çoksa
 * (çek bordrosu, uzun açıklama) ASIL ve SURET ayrı sayfalara basılır.
 */
export function receiptHtml(doc: ReceiptDoc) {
  // Yarım A4'e (132 mm) sığan içerik: en fazla 4 tablo satırı + toplam; açıklama / iptal notu / ek döviz toplamı birer satır sayılır
  const units = doc.lines.length + (receiptTotals(doc.lines).length - 1) + (doc.notes ? 1 : 0) + (doc.cancelledAt ? 1 : 0);
  const half = units <= 4;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(RECEIPT_TITLE[doc.type])} ${esc(doc.no)}</title>
<style>
@page { size: A4; margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.35 Arial, Helvetica, sans-serif; color: #111; }
.copy { position: relative; ${half ? 'height: 132mm; overflow: hidden;' : 'min-height: 270mm; page-break-after: always;'} padding: 5mm 6mm; border: 1px solid #333; }
.copy:last-child { page-break-after: auto; }
.cut { ${half ? '' : 'display:none;'} border-top: 1px dashed #777; margin: 2mm 0; text-align: center; font-size: 7pt; line-height: 1; color: #777; }
header { display: flex; justify-content: space-between; gap: 6mm; border-bottom: 1.5px solid #111; padding-bottom: 2.5mm; }
.issuer { display: flex; gap: 3mm; font-size: 8.5pt; }
.issuer img { max-height: 16mm; max-width: 30mm; object-fit: contain; }
.meta { text-align: right; min-width: 62mm; }
.meta h1 { font-size: 13pt; margin: 0 0 1.5mm; letter-spacing: .5px; }
.copytag { display: inline-block; border: 1.5px solid #111; padding: 0 2.5mm; font-weight: bold; font-size: 9pt; margin-bottom: 1mm; }
.kv { margin-left: auto; border-collapse: collapse; }
.kv td { padding: 0 0 0 3mm; text-align: right; }
.party { margin: 2.5mm 0 1.5mm; }
.sentence { margin: 1.5mm 0; }
.lines { width: 100%; border-collapse: collapse; margin-top: 1mm; }
.lines th, .lines td { border: 1px solid #555; padding: 1mm 1.5mm; text-align: left; }
.lines th { background: #eee; font-size: 8.5pt; }
.n { text-align: right !important; white-space: nowrap; }
.tot td { font-weight: bold; background: #f6f6f6; }
.words { font-weight: bold; margin: 1.5mm 0; }
.note { margin: 1mm 0; }
.sign { display: flex; justify-content: space-between; margin-top: 4mm; text-align: center; }
.sign div { width: 45%; border-top: 1px solid #111; padding-top: 1mm; min-height: 18mm; }
.sign span { font-size: 7.5pt; color: #555; }
footer { position: absolute; left: 6mm; right: 6mm; bottom: 2.5mm; font-size: 7pt; color: #666; text-align: center; }
.void { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 70pt; font-weight: bold; color: rgba(200,0,0,.18); transform: rotate(-20deg); pointer-events: none; }
</style></head><body>
${copyHtml(doc, 'ASIL')}
<div class="cut">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</div>
${copyHtml(doc, 'SURET')}
</body></html>`;
}
