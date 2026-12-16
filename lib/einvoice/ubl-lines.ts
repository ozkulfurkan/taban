// Gelen e-fatura (UBL-TR) XML'inden kalemleri okur. Saf modül: XML kütüphanesi yok, ad alanı öneki
// (cbc:, cac:) olsun olmasın çalışır. Fatura satırları (InvoiceLine), irsaliye satırları (DespatchLine) ve
// faturanın bağlı irsaliye numaraları (DespatchDocumentReference) okunur.

export type IncomingLine = {
  /** 1'den başlayan sıra (eşleştirmede anahtar) */
  i: number;
  name: string;
  /** Satıcının ürün kodu (SellersItemIdentification) */
  code: string | null;
  qty: number;
  /** UN/ECE birim kodu (KGM, C62, TNE…) */
  unitCode: string | null;
  /** İskonto sonrası KDV hariç birim fiyat (net / miktar) */
  unitPrice: number;
  /** Satır tutarı, KDV hariç (LineExtensionAmount) */
  net: number;
  vatRate: number | null;
};

const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, '&')
  .trim();

const P = '(?:[\\w-]+:)?';
/** Bloktaki ilk <tag …>değer</tag> (öznitelikleriyle) */
function first(block: string, tag: string): { value: string; attrs: string } | null {
  const m = new RegExp(`<${P}${tag}(\\s[^>]*)?>([\\s\\S]*?)</${P}${tag}>`).exec(block);
  return m ? { value: decode(m[2]), attrs: m[1] || '' } : null;
}
/** Bloktaki ilk <tag>…</tag> bloğunun içi */
function inner(block: string, tag: string): string | null {
  const m = new RegExp(`<${P}${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${P}${tag}>`).exec(block);
  return m ? m[1] : null;
}
const num = (v: string | null | undefined) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const r = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Dövizli faturanın TL kuru: PricingExchangeRate (yoksa TaxExchangeRate) içindeki CalculationRate.
 * "Ödenecek Tutar (TL)" = PayableAmount × bu kur. Bulunamazsa null.
 */
export function parseExchangeRate(xml: string): number | null {
  for (const tag of ['PricingExchangeRate', 'TaxExchangeRate']) {
    const block = inner(xml, tag);
    if (!block) continue;
    const rate = num(first(block, 'CalculationRate')?.value);
    if (rate > 0) return rate;
  }
  return null;
}

export function parseInvoiceLines(xml: string): IncomingLine[] {
  const blocks = xml.match(new RegExp(`<${P}InvoiceLine(?:\\s[^>]*)?>[\\s\\S]*?</${P}InvoiceLine>`, 'g')) ?? [];
  const out: IncomingLine[] = [];
  blocks.forEach((b, k) => {
    // Alt bloklar (Item, Price, TaxTotal) ayrı okunur; satırın kendi ID'si ve miktarı Item'dan önce gelir
    const item = inner(b, 'Item') ?? '';
    const head = b.replace(new RegExp(`<${P}Item(?:\\s[^>]*)?>[\\s\\S]*?</${P}Item>`), '');
    const q = first(head, 'InvoicedQuantity');
    const qty = num(q?.value);
    const unitCode = q?.attrs.match(/unitCode\s*=\s*"([^"]*)"/)?.[1]?.trim().toUpperCase() || null;
    const net = num(first(head, 'LineExtensionAmount')?.value);
    const price = num(first(inner(head, 'Price') ?? '', 'PriceAmount')?.value);
    const percent = first(inner(head, 'TaxTotal') ?? '', 'Percent');
    const name = first(item, 'Name')?.value || first(item, 'Description')?.value || `Kalem ${k + 1}`;
    const code = first(inner(item, 'SellersItemIdentification') ?? '', 'ID')?.value || null;
    out.push({
      i: k + 1,
      name: name.replace(/\s+/g, ' ').slice(0, 300),
      code: code ? code.slice(0, 100) : null,
      qty: r(qty, 4),
      unitCode,
      // İskonto varsa net / miktar gerçek birim fiyattır; miktar yoksa faturadaki fiyat
      unitPrice: qty > 0 ? r(net / qty, 6) : r(price, 6),
      net: r(net),
      vatRate: percent ? num(percent.value) : null,
    });
  });
  return out;
}

/** İrsaliye satırları (DespatchLine): fiyat yoktur, miktar teslim edilen miktardır (DeliveredQuantity) */
export function parseDespatchLines(xml: string): IncomingLine[] {
  const blocks = xml.match(new RegExp(`<${P}DespatchLine(?:\\s[^>]*)?>[\\s\\S]*?</${P}DespatchLine>`, 'g')) ?? [];
  return blocks.map((b, k) => {
    const item = inner(b, 'Item') ?? '';
    const head = b.replace(new RegExp(`<${P}Item(?:\\s[^>]*)?>[\\s\\S]*?</${P}Item>`), '');
    const q = first(head, 'DeliveredQuantity');
    const unitCode = q?.attrs.match(/unitCode\s*=\s*"([^"]*)"/)?.[1]?.trim().toUpperCase() || null;
    const name = first(item, 'Name')?.value || first(item, 'Description')?.value || `Kalem ${k + 1}`;
    const code = first(inner(item, 'SellersItemIdentification') ?? '', 'ID')?.value || null;
    const price = num(first(inner(b, 'Price') ?? '', 'PriceAmount')?.value);
    const qty = r(num(q?.value), 4);
    return {
      i: k + 1,
      name: name.replace(/\s+/g, ' ').slice(0, 300),
      code: code ? code.slice(0, 100) : null,
      qty,
      unitCode,
      unitPrice: r(price, 6),
      net: r(price * qty),
      vatRate: null,
    };
  });
}

/** Faturanın bağlı irsaliye numaraları (DespatchDocumentReference/ID), tekrarsız */
export function parseDespatchRefs(xml: string): string[] {
  const blocks = xml.match(new RegExp(`<${P}DespatchDocumentReference(?:\\s[^>]*)?>[\\s\\S]*?</${P}DespatchDocumentReference>`, 'g')) ?? [];
  const out: string[] = [];
  for (const b of blocks) {
    const id = first(b, 'ID')?.value?.trim().toUpperCase();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}
