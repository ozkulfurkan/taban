// Muhasebeciye ay sonu dosyasının verisi (lib/accountant-file.ts). Yalnız okur; tek yazdığı, entegratörden gelen fatura listesidir.
import { prisma } from '@/lib/prisma';
import { round2 } from '@/lib/money';
import { vatNotCollected } from '@/lib/einvoice/codes';
import { NON_RECEIPT_METHODS } from '@/lib/receipt-doc';
import { parseDateEndOfDay, parseDateInput, toDateInputValue } from '@/lib/time';
import { monthRange } from '@/lib/reports/period';
import { listExpenses } from '@/lib/expense-data';
import { EInvoiceError } from '@/lib/einvoice/provider';
import { syncIncomingInvoices } from '@/lib/einvoice/incoming';
import { credentials } from '@/lib/einvoice/settings';
import { TRANSFER_KIND, purchaseVat, type AccountantData, type DocRow, type EDoc, type MoneyRow } from '@/lib/accountant-file';

const E_STATUS: Record<string, string> = { QUEUED: 'Gönderiliyor', SENT: 'Gönderildi', ACCEPTED: 'Kabul edildi', REJECTED: 'Reddedildi', ERROR: 'Gönderilemedi', CANCELLED: 'İptal edildi' };
const CEK_STATUS: Record<string, string> = {
  PORTFOY: 'Portföyde', BANKAYA_VERILDI: 'Bankada', TEDARIKCI_VERILDI: 'Tedarikçiye verildi', ODENDI: 'Tahsil edildi', KARSILIKS: 'Karşılıksız', IPTAL: 'İptal', IADE: 'İade edildi',
};
/** Entegratöre ulaşmamış belgenin dosyası yoktur */
const REACHED = ['SENT', 'ACCEPTED', 'REJECTED', 'CANCELLED'];

const range = (month: string) => { const { from, to } = monthRange(month); return { gte: parseDateInput(from)!, lte: parseDateEndOfDay(to)! }; };
const live = { notIn: ['DRAFT', 'CANCELLED'] as Array<'DRAFT' | 'CANCELLED'> };
const eCols = (e: { documentNo: string; status: string } | null) => ({ eNo: e?.documentNo ?? null, eStatus: e ? E_STATUS[e.status] ?? e.status : null });

export async function accountantData(companyId: string, month: string, opts: { personnel: boolean }): Promise<AccountantData | null> {
  const date = range(month), { from, to } = monthRange(month);
  const party = { select: { name: true, taxId: true, taxOffice: true } } as const;
  const edocument = { select: { documentNo: true, status: true } } as const;
  const [company, invoices, purchases, payments, cheques, expenses] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true, taxId: true, taxOffice: true } }),
    prisma.invoice.findMany({ where: { companyId, date, status: live }, include: { customer: party, edocument }, orderBy: [{ date: 'asc' }, { invoiceNo: 'asc' }] }),
    prisma.purchase.findMany({
      where: { companyId, date, status: live }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      include: { supplier: party, edocument, incomingDocument: { select: { documentNo: true, payable: true, taxTotal: true, currency: true, kind: true } } },
    }),
    prisma.payment.findMany({
      where: { companyId, date, expenseCategory: null, method: { notIn: NON_RECEIPT_METHODS } }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      include: { customer: { select: { name: true } }, supplier: { select: { name: true } }, account: { select: { name: true, currency: true } } },
    }),
    prisma.cek.findMany({ where: { companyId, islemTarihi: date }, orderBy: [{ islemTarihi: 'asc' }, { createdAt: 'asc' }], include: { customer: { select: { name: true } }, supplier: { select: { name: true } } } }),
    listExpenses(companyId, from, to),
  ]);
  if (!company) return null;
  const ledger = await prisma.personnelLedger.findMany({ where: { companyId, paymentId: { in: payments.map(p => p.id) } }, select: { paymentId: true, type: true, employee: { select: { name: true } } } });
  const staff = new Map(ledger.map(l => [l.paymentId!, l]));

  const saleRow = (i: (typeof invoices)[number]): DocRow => ({
    date: toDateInputValue(i.date), no: i.invoiceNo, ...eCols(i.edocument), party: i.customer.name, taxId: i.customer.taxId, taxOffice: i.customer.taxOffice, currency: i.currency,
    // Eski iadelerde tutar eksi saklanmış olabilir
    base: round2(Math.abs(i.subtotal)), vatRate: i.vatRate, vat: round2(Math.abs(i.vatAmount)), withheld: round2(Math.abs(i.withholdingAmount)), total: round2(Math.abs(i.total)),
    note: vatNotCollected(i.einvoiceType) ? 'İhraç kayıtlı: KDV tahsil edilmez, toplama girmez' : i.einvoiceType === 'TEVKIFAT' ? `Tevkifat ${i.withholdingRate}/10` : i.exemptionCode ? `İstisna kodu ${i.exemptionCode}` : null,
  });
  const purchaseRow = (p: (typeof purchases)[number]): DocRow => {
    const inc = p.incomingDocument?.kind === 'EFATURA' ? p.incomingDocument : null;
    return {
      date: toDateInputValue(p.date), no: p.invoiceNo ?? '', eNo: p.edocument?.documentNo ?? inc?.documentNo ?? null,
      eStatus: p.edocument ? E_STATUS[p.edocument.status] ?? p.edocument.status : inc ? 'Gelen e-Fatura' : null,
      party: p.supplier.name, taxId: p.supplier.taxId, taxOffice: p.supplier.taxOffice, currency: p.currency,
      ...purchaseVat(p.total, p.vatRate, inc, p.currency), withheld: 0, total: round2(Math.abs(p.total)), note: null,
    };
  };
  const money: MoneyRow[] = [];
  let hiddenPersonnel = 0;
  for (const p of payments) {
    const s = staff.get(p.id);
    if (s && !opts.personnel) { hiddenPersonnel++; continue; }
    const cari = p.customer?.name ?? p.supplier?.name ?? null;
    money.push({
      date: toDateInputValue(p.date), direction: p.type === 'RECEIVED' ? 'in' : 'out',
      kind: s ? `Personel: ${s.type}` : p.method === 'Transfer' ? TRANSFER_KIND : cari ? (p.type === 'RECEIVED' ? 'Tahsilat' : 'Ödeme') : 'Diğer',
      party: s?.employee.name ?? cari, account: p.account?.name ?? null, method: p.method, notes: p.notes,
      // Kasadan geçen tutar: dövizli tahsilatta kaydın asıl tutarı, carisiz harekette hesabın dövizi
      amount: round2(Math.abs(p.originalAmount ?? p.amount)),
      currency: p.originalAmount != null ? p.originalCurrency ?? p.account?.currency ?? p.currency : cari ? p.currency : p.account?.currency ?? p.currency,
    });
  }
  return {
    company, month, hiddenPersonnel, money,
    sales: invoices.filter(i => !i.isReturn).map(saleRow),
    purchases: purchases.filter(p => !p.isReturn).map(purchaseRow),
    returns: [...invoices.filter(i => i.isReturn).map(i => ({ ...saleRow(i), side: 'sale' as const })), ...purchases.filter(p => p.isReturn).map(p => ({ ...purchaseRow(p), side: 'purchase' as const }))]
      .sort((a, b) => a.date.localeCompare(b.date)),
    cheques: cheques.map(c => ({
      date: toDateInputValue(c.islemTarihi), dueDate: toDateInputValue(c.vadesi), party: c.customer?.name ?? c.supplier?.name ?? null, kind: c.islem, owner: c.cekSahibi || c.borclu,
      bank: c.bankasi, serial: c.seriNo, amount: round2(c.tutar), currency: c.currency, status: CEK_STATUS[c.durum] ?? c.durum,
    })),
    expenses: expenses.items.map(e => ({ date: toDateInputValue(e.date), category: e.category!, amount: round2(e.amount), currency: e.currency, account: e.account.name, notes: e.notes })).reverse(),
  };
}

/**
 * Ayın gönderilen ve gelen fatura belgeleri. Gelen liste entegratörden o ay için yenilenir; yenilenemezse kayıtlı liste
 * `error` ile döner (dosyada da yazar).
 */
export async function accountantDocuments(companyId: string, month: string): Promise<{ docs: EDoc[]; error: string | null }> {
  const date = range(month);
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId } });
  let error: string | null = null;
  if (settings && (process.env.EINVOICE_MOCK === '1' || credentials(settings))) {
    try { await syncIncomingInvoices(companyId, settings, date.gte, new Date(Math.min(date.lte.getTime(), Date.now()))); }
    catch (e) {
      if (!(e instanceof EInvoiceError)) console.error('accountant incoming', e);
      error = e instanceof EInvoiceError ? e.message : 'Entegratöre ulaşılamadı';
    }
  }
  const [sent, incoming] = await Promise.all([
    prisma.eDocument.findMany({
      where: { companyId, kind: { in: ['EFATURA', 'EARSIV'] }, status: { in: REACHED }, OR: [{ invoice: { date } }, { purchase: { date } }] },
      orderBy: { documentNo: 'asc' },
      include: {
        invoice: { select: { date: true, total: true, currency: true, customer: { select: { name: true, taxId: true } } } },
        purchase: { select: { date: true, total: true, currency: true, supplier: { select: { name: true, taxId: true } } } },
      },
    }),
    prisma.incomingDocument.findMany({ where: { companyId, kind: 'EFATURA', issueDate: date }, orderBy: [{ issueDate: 'asc' }, { documentNo: 'asc' }] }),
  ]);
  return {
    error,
    docs: [
      ...sent.map((d): EDoc => {
        const src = d.invoice ?? d.purchase!, p = d.invoice?.customer ?? d.purchase!.supplier;
        return {
          id: d.id, dir: 'out', kind: d.kind as EDoc['kind'], no: d.documentNo, date: toDateInputValue(src.date), party: p.name, taxId: p.taxId,
          status: E_STATUS[d.status], amount: round2(Math.abs(src.total)), currency: src.currency, void: d.status === 'CANCELLED' || d.status === 'REJECTED',
        };
      }),
      ...incoming.map((d): EDoc => ({
        id: d.id, dir: 'in', kind: 'EFATURA', no: d.documentNo, date: toDateInputValue(d.issueDate), party: d.senderName ?? '', taxId: d.senderTaxId,
        status: d.response === 'REJECTED' ? 'Reddedildi' : d.response === 'ACCEPTED' ? 'Kabul edildi' : d.status === 'LINKED' ? 'Alışa kaydedildi' : d.status === 'IGNORED' ? 'Yok sayıldı' : 'Alışa kaydedilmedi',
        amount: round2(d.payable), currency: d.currency, void: d.response === 'REJECTED',
      })),
    ],
  };
}
