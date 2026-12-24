// Muhasebeciye ay sonu dosyası: tek ZIP içinde Excel ve e-Fatura / e-Arşiv belgeleri. Saf modül: veriyi lib/accountant-data.ts
// toplar, belgeleri tarayıcı indirir (app/muhasebe), dosya burada kurulur. Para birimleri hiçbir yerde toplanmaz.
import { strToU8, zipSync, type Zippable } from 'fflate';
import { round2 } from '@/lib/money';
import { monthLabel } from '@/lib/reports/period';

/** Tarihler İstanbul günü, YYYY-MM-DD */
export type DocRow = {
  date: string; no: string; eNo: string | null; eStatus: string | null; party: string; taxId: string | null; taxOffice: string | null; currency: string;
  base: number; vatRate: number | null; vat: number; withheld: number; total: number; note: string | null;
};
export type ReturnRow = DocRow & { side: 'sale' | 'purchase' };
export type MoneyRow = {
  date: string; direction: 'in' | 'out'; kind: string; party: string | null; account: string | null; method: string;
  amount: number; currency: string; notes: string | null;
};
export type ChequeRow = { date: string; dueDate: string; party: string | null; kind: string; owner: string; bank: string | null; serial: string | null; amount: number; currency: string; status: string };
export type ExpenseRow = { date: string; category: string; amount: number; currency: string; account: string; notes: string | null };
export type AccountantData = {
  company: { name: string; taxId: string | null; taxOffice: string | null };
  month: string;
  sales: DocRow[]; purchases: DocRow[]; returns: ReturnRow[]; money: MoneyRow[]; cheques: ChequeRow[]; expenses: ExpenseRow[];
  /** Personel izni olmayan kullanıcıya gösterilmeyen maaş / avans kaydı sayısı */
  hiddenPersonnel: number;
};
export type EDoc = {
  id: string; dir: 'out' | 'in'; kind: 'EFATURA' | 'EARSIV'; no: string; date: string; party: string; taxId: string | null;
  status: string; amount: number | null; currency: string;
  /** İptal edilen ya da reddedilen belge: ayrı klasöre konur */
  void: boolean;
};
export type DocFile = { doc: EDoc; type: 'xml' | 'pdf'; data?: Uint8Array; error?: string };

export const TRANSFER_KIND = 'Hesaplar arası';
export const EDOC_KIND = { EFATURA: 'e-Fatura', EARSIV: 'e-Arşiv' } as const;

export type SumRow = { currency: string; count: number; base: number; vat: number; withheld: number; total: number };
/** Para birimi başına toplam (TRY önce) */
export function sumDocs(rows: DocRow[]): SumRow[] {
  const m = new Map<string, SumRow>();
  for (const r of rows) {
    const s = m.get(r.currency) ?? { currency: r.currency, count: 0, base: 0, vat: 0, withheld: 0, total: 0 };
    s.count++;
    for (const k of ['base', 'vat', 'withheld', 'total'] as const) s[k] = round2(s[k] + r[k]);
    m.set(r.currency, s);
  }
  return byCurrency(Array.from(m.values()));
}
export function sumAmounts(rows: Array<{ amount: number; currency: string }>): Array<{ currency: string; count: number; amount: number }> {
  const m = new Map<string, { currency: string; count: number; amount: number }>();
  for (const r of rows) {
    const s = m.get(r.currency) ?? { currency: r.currency, count: 0, amount: 0 };
    s.count++; s.amount = round2(s.amount + r.amount);
    m.set(r.currency, s);
  }
  return byCurrency(Array.from(m.values()));
}
const byCurrency = <T extends { currency: string }>(l: T[]) => l.sort((a, b) => Number(b.currency === 'TRY') - Number(a.currency === 'TRY') || a.currency.localeCompare(b.currency));

/** Kendi hesapları arasındaki aktarım gelir ya da gider değildir; toplama girmez */
export const moneyIn = (d: AccountantData) => d.money.filter(m => m.direction === 'in' && m.kind !== TRANSFER_KIND);
export const moneyOut = (d: AccountantData) => d.money.filter(m => m.direction === 'out' && m.kind !== TRANSFER_KIND);

/** Alışta kayıtlı tutar KDV dahildir. Bağlı e-Faturanın KDV'si varsa o geçerlidir (faturada birden çok oran olabilir) */
export function purchaseVat(total: number, vatRate: number, invoice?: { payable: number; taxTotal: number; currency: string } | null, currency?: string) {
  const t = Math.abs(total);
  if (invoice && invoice.currency === currency && Math.abs(invoice.payable - t) < 0.02 && invoice.taxTotal >= 0 && invoice.taxTotal < t) {
    const base = round2(t - invoice.taxTotal);
    const same = Math.abs(base * vatRate / 100 - invoice.taxTotal) < 0.05;
    return { base, vat: round2(invoice.taxTotal), vatRate: same ? vatRate : null };
  }
  const base = round2(t / (1 + vatRate / 100));
  return { base, vat: round2(t - base), vatRate };
}

// ---- Dosya adları ----
const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
export function docPath(d: EDoc, type: 'xml' | 'pdf') {
  const dir = d.dir === 'out' ? 'Giden belgeler' : 'Gelen belgeler';
  // İki tedarikçi aynı belge numarasını kullanabilir: gelen belgede VKN de yazar
  const name = d.dir === 'out' ? d.no : [d.no, d.taxId].filter(Boolean).join('-');
  return `${dir}/${d.void ? 'İptal ve red/' : ''}${safe(name) || d.id}.${type}`;
}
/** İndirilen dosyanın adı yalnız sade harflerle: bazı tarayıcılar Türkçe harfli adı "download" diye kaydeder */
const plain = (s: string) => s.replace(/[ıİ]/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '');
export const zipName = (d: { company: { name: string }; month: string }) => `muhasebe-${d.month}-${plain(d.company.name) || 'firma'}.zip`;

// ---- Excel ----
type Cell = string | number | null | { v: number; t: 'n'; z: string };
const money = (v: number): Cell => ({ v, t: 'n', z: '#,##0.00' });
/** Excel gün numarası: saat dilimi kayması olmaz */
export const excelDay = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 25569;
const date = (day: string): Cell => ({ v: excelDay(day), t: 'n', z: 'dd.mm.yyyy' });

const DOC_HEAD = ['Tarih', 'Belge no', 'e-Belge no', 'e-Belge durumu', 'Cari', 'VKN / TCKN', 'Vergi dairesi', 'Döviz', 'Matrah', 'KDV %', 'KDV', 'Tevkifat', 'Toplam', 'Not'];
const docCells = (r: DocRow): Cell[] => [date(r.date), r.no, r.eNo, r.eStatus ?? 'Yok', r.party, r.taxId, r.taxOffice, r.currency, money(r.base), r.vatRate ?? 'karışık', money(r.vat), money(r.withheld), money(r.total), r.note];
const docTotals = (rows: DocRow[], pad = 0): Cell[][] => sumDocs(rows).map(s => [...Array(pad).fill(null), `Toplam ${s.currency}`, null, null, null, null, null, null, s.currency, money(s.base), null, money(s.vat), money(s.withheld), money(s.total), null]);

export type Sheet = { name: string; rows: Cell[][]; widths: number[] };

export function buildSheets(d: AccountantData, files: DocFile[], docError: string | null, docs: EDoc[] = []): Sheet[] {
  const sum: Cell[][] = [];
  const block = (title: string, rows: DocRow[]) => {
    if (!rows.length) sum.push([title, '-', 0]);
    for (const s of sumDocs(rows)) sum.push([title, s.currency, s.count, money(s.base), money(s.vat), money(s.withheld), money(s.total)]);
  };
  const flat = (title: string, rows: Array<{ amount: number; currency: string }>) => {
    if (!rows.length) sum.push([title, '-', 0]);
    for (const s of sumAmounts(rows)) sum.push([title, s.currency, s.count, null, null, null, money(s.amount)]);
  };
  block('Satışlar', d.sales);
  block('Satış iadeleri', d.returns.filter(r => r.side === 'sale'));
  block('Alışlar', d.purchases);
  block('Alış iadeleri', d.returns.filter(r => r.side === 'purchase'));
  flat('Para girişleri', moneyIn(d));
  flat('Para çıkışları (giderler hariç)', moneyOut(d));
  flat('Giderler', d.expenses);
  flat('Çekler', d.cheques);
  const failed = files.filter(f => !f.data);
  const notes = [
    'Para birimleri ayrı satırlardadır, birbirine eklenmez.',
    'Taslak ve iptal edilmiş kayıtlar, borç / alacak fişleri ve bakiye düzeltmeleri bu dosyada yoktur.',
    'Hesaplar arası aktarımlar Tahsilat ve ödemeler sayfasında listelenir, toplama girmez.',
    'e-Belge durumu "Yok" olan satır için SoleCost üzerinden e-Fatura ya da e-Arşiv kesilmemiştir.',
    'Alışta KDV, bağlı e-Fatura varsa faturadan, yoksa alış kaydındaki orandan alınır.',
    ...(d.hiddenPersonnel ? [`${d.hiddenPersonnel} personel ödemesi, dosyayı indiren kullanıcının Personel izni olmadığı için yer almaz.`] : []),
    ...(docError ? [`Gelen e-Fatura listesi yenilenemedi, eksik olabilir: ${docError}`] : []),
    ...(failed.length ? [`${failed.length} belge indirilemedi; e-Belgeler sayfasında nedeni yazar.`] : []),
  ];
  const fileOf = (doc: EDoc, type: 'xml' | 'pdf') => {
    const f = files.find(x => x.type === type && x.doc.id === doc.id && x.doc.dir === doc.dir);
    return !f ? null : f.data ? docPath(doc, type) : `İNDİRİLEMEDİ: ${f.error ?? 'bilinmeyen hata'}`;
  };
  return [
    { name: 'Özet', widths: [34, 10, 8, 16, 14, 14, 16], rows: [
      [d.company.name], [`${monthLabel(d.month)} muhasebe dosyası`],
      [[d.company.taxOffice && `Vergi dairesi: ${d.company.taxOffice}`, d.company.taxId && `VKN / TCKN: ${d.company.taxId}`].filter(Boolean).join(' · ')], [],
      ['', 'Döviz', 'Adet', 'Matrah', 'KDV', 'Tevkifat', 'Toplam'], ...sum, [], ['Notlar'], ...notes.map((n): Cell[] => [n]),
    ] },
    { name: 'Satışlar', widths: DOC_WIDTHS, rows: [DOC_HEAD, ...d.sales.map(docCells), ...docTotals(d.sales)] },
    { name: 'Alışlar', widths: DOC_WIDTHS, rows: [DOC_HEAD, ...d.purchases.map(docCells), ...docTotals(d.purchases)] },
    { name: 'İadeler', widths: [14, ...DOC_WIDTHS], rows: [['Tür', ...DOC_HEAD],
      ...d.returns.map((r): Cell[] => [r.side === 'sale' ? 'Satış iadesi' : 'Alış iadesi', ...docCells(r)]),
      ...(['sale', 'purchase'] as const).flatMap(side => docTotals(d.returns.filter(r => r.side === side)).map((t): Cell[] => [side === 'sale' ? 'Satış iadesi' : 'Alış iadesi', ...t]))] },
    { name: 'Tahsilat ve ödemeler', widths: [12, 10, 22, 30, 22, 16, 14, 8, 40], rows: [
      ['Tarih', 'Yön', 'Tür', 'Cari', 'Kasa / banka', 'Yöntem', 'Tutar', 'Döviz', 'Açıklama'],
      ...d.money.map((m): Cell[] => [date(m.date), m.direction === 'in' ? 'Giriş' : 'Çıkış', m.kind, m.party, m.account, m.method, money(m.amount), m.currency, m.notes]),
      ...sumAmounts(moneyIn(d)).map((s): Cell[] => [`Toplam giriş ${s.currency}`, null, null, null, null, null, money(s.amount), s.currency]),
      ...sumAmounts(moneyOut(d)).map((s): Cell[] => [`Toplam çıkış ${s.currency}`, null, null, null, null, null, money(s.amount), s.currency]),
    ] },
    { name: 'Çekler', widths: [12, 12, 30, 30, 24, 18, 14, 14, 8, 20], rows: [
      ['Tarih', 'Vade', 'Cari', 'İşlem', 'Borçlu / çek sahibi', 'Banka', 'Seri no', 'Tutar', 'Döviz', 'Durum'],
      ...d.cheques.map((c): Cell[] => [date(c.date), date(c.dueDate), c.party, c.kind, c.owner, c.bank, c.serial, money(c.amount), c.currency, c.status]),
    ] },
    { name: 'Giderler', widths: [12, 20, 14, 8, 24, 40], rows: [
      ['Tarih', 'Kategori', 'Tutar', 'Döviz', 'Kasa / banka', 'Açıklama'],
      ...d.expenses.map((e): Cell[] => [date(e.date), e.category, money(e.amount), e.currency, e.account, e.notes]),
      ...sumAmounts(d.expenses).map((s): Cell[] => [`Toplam ${s.currency}`, null, money(s.amount), s.currency]),
    ] },
    { name: 'e-Belgeler', widths: [10, 10, 20, 12, 30, 14, 14, 8, 22, 44, 44], rows: [
      ['Yön', 'Tür', 'Belge no', 'Tarih', 'Cari', 'VKN / TCKN', 'Tutar', 'Döviz', 'Durum', 'XML dosyası', 'PDF dosyası'],
      ...docs.map((e): Cell[] => [e.dir === 'out' ? 'Giden' : 'Gelen', EDOC_KIND[e.kind], e.no, date(e.date), e.party, e.taxId, e.amount === null ? null : money(e.amount), e.currency, e.status, fileOf(e, 'xml'), fileOf(e, 'pdf')]),
    ] },
  ];
}
const DOC_WIDTHS = [12, 18, 20, 16, 32, 14, 18, 8, 14, 8, 12, 12, 14, 30];

export async function buildWorkbook(sheets: Sheet[]): Promise<Uint8Array> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows as any[][]);
    ws['!cols'] = s.widths.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}

/** Excel, belgeler ve varsa eksik listesi → ZIP */
export function buildZip(d: AccountantData, workbook: Uint8Array, files: DocFile[]): Uint8Array {
  const out: Zippable = { [`muhasebe-${d.month}.xlsx`]: [workbook, { level: 0 }] };
  for (const f of files) {
    if (!f.data) continue;
    let path = docPath(f.doc, f.type);
    for (let n = 2; path in out; n++) path = docPath(f.doc, f.type).replace(/(\.\w+)$/, ` (${n})$1`);
    out[path] = f.type === 'pdf' ? [f.data, { level: 0 }] : f.data;
  }
  const failed = files.filter(f => !f.data);
  if (failed.length) {
    out['İNDİRİLEMEYEN BELGELER.txt'] = strToU8('\ufeffBu belgeler entegratörden indirilemedi. Dosyayı yeniden indirin ya da belgeleri entegratör portalından alın.\r\n\r\n'
      + failed.map(f => `${f.doc.dir === 'out' ? 'Giden' : 'Gelen'} ${EDOC_KIND[f.doc.kind]} ${f.doc.no} (${f.type.toUpperCase()}) - ${f.doc.party}: ${f.error ?? 'bilinmeyen hata'}`).join('\r\n') + '\r\n');
  }
  return zipSync(out, { level: 6 });
}

/** İşleri en çok `limit` tanesi aynı anda çalışacak şekilde sırayla yürütür */
export async function runLimited<T>(items: T[], limit: number, work: (item: T, index: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; await work(items[i], i); }
  }));
}
