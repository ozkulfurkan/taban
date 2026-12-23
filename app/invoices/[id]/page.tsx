'use client';

import { companyProfile } from '@/lib/company-profile';
import { useSession } from 'next-auth/react';
import { baseNote, shownLine } from '@/lib/pack';
import { sizeWord } from '@/lib/sizes';
import { isPairUnit } from '@/lib/order-units';
import { compareSizes } from '@/lib/sizes';
import { TYPE_LABELS, SCENARIO_LABELS, PACKAGE_TYPES, TRANSPORT_MODES, codeName, legalNote } from '@/lib/einvoice/codes';
import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import { formatDate, toDateInputValue } from '@/lib/time';

import { postPayment } from '@/lib/post-payment';
import { parseAmount } from '@/lib/money';
import { Loader2, Pencil, X, CreditCard, User, Package, CheckCircle, ChevronDown, ChevronRight, Layers, AlertTriangle, Trash2, FileText, Printer, Plus, Mail, Copy, RotateCcw } from '@/app/components/icons';
import DecimalInput from '@/app/components/decimal-input';
import BackLink from '@/app/components/back-link';
import SavedStrip, { useJustSaved } from '@/app/components/saved-strip';
import PrintMenu from '@/app/components/print-menu';
import DocMailButton from '@/app/components/doc-mail-button';
import EInvoiceCard, { LOCKING_STATUSES, GIB_DELETE_CONFIRM, type EInvoicePreview } from '@/app/invoices/einvoice-card';
import SaleDespatchCard from '@/app/invoices/sale-despatch-card';
import EDespatchModal from '@/app/invoices/edespatch-modal';
import EInvoiceModal from '@/app/invoices/einvoice-modal';
import EBelgeMenu from '@/app/invoices/ebelge-menu';
import CopyToOther, { copyInvoiceHref } from '@/app/invoices/copy-to-other';
import MoreMenu, { type MoreMenuItem } from '@/app/components/more-menu';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = formatDate;

const METHODS = ['Nakit', 'Havale/EFT', 'Çek', 'Kredi Kartı', 'POS'];

export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();

  const [justSaved, closeSaved] = useJustSaved();
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void; title?: string; yes?: string; no?: string } | null>(null);
  const [mailing, setMailing] = useState<'invoice' | 'despatch' | null>(null);
  const [copying, setCopying] = useState(false);
  const [showPayForm, setShowPayForm] = useState(false);
  const [payLoading, setPayLoading] = useState(false);

  // Payment form state
  const [payForm, setPayForm] = useState({
    amount: '', method: 'Nakit', date: toDateInputValue(), notes: '',
  });

  // Expand edilmiş item satırları (ürün bileşenlerini göstermek için)
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const toggleItem = (id: string) => setExpandedItems(p => {
    const n = new Set(p);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });

  // Stok düşümü state
  const [showStokModal, setShowStokModal] = useState(false);
  // G-37: satıştan e-İrsaliye penceresi; ardından e-Fatura gönderim sinyali
  const [despatchOpen, setDespatchOpen] = useState(false);
  const [stokData, setStokData] = useState<any>(null);
  const [stokLoading, setStokLoading] = useState(false);
  const [stokSaving, setStokSaving] = useState(false);
  const [stokAdjustments, setStokAdjustments] = useState<any[]>([]);

  const handleStokOpen = async () => {
    setStokLoading(true);
    setShowStokModal(true);
    try {
      const res = await fetch(`/api/invoices/${params.id}/stok-dusumu`);
      const data = await res.json();
      setStokData(data);
      setStokAdjustments((data.adjustments || []).map((a: any) => ({ ...a, kgInput: String(a.kgAmount) })));
    } finally { setStokLoading(false); }
  };

  const handleStokOnayla = async () => {
    setStokSaving(true);
    try {
      await fetch(`/api/invoices/${params.id}/stok-dusumu`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adjustments: stokAdjustments.map(a => ({
            materialId: a.materialId,
            kgAmount: parseFloat(a.kgInput) || 0,
          })),
        }),
      });
      setShowStokModal(false);
      load();
    } finally { setStokSaving(false); }
  };

  const load = useCallback(() => {
    if (!params?.id) return;
    setLoading(true);
    fetch(`/api/invoices/${params.id}`)
      .then(r => r.json())
      .then(d => {
        if (!d?.error) {
          setInvoice(d);
        }
      })
      .finally(() => setLoading(false));
  }, [params?.id]);

  useEffect(() => { load(); }, [load]);

  // e-Belge önizlemesi (tür, eksikler, belge durumu): başlıktaki menü, pencere ve kart bunu kullanır
  const [ep, setEp] = useState<EInvoicePreview | null>(null);
  const loadEp = useCallback(async () => {
    const r = await fetch(`/api/invoices/${params.id}/einvoice`, { cache: 'no-store' }).catch(() => null);
    const d: EInvoicePreview | null = r?.ok ? await r.json() : null;
    setEp(d);
    return d;
  }, [params?.id]);

  // e-belge değişince sessiz yenile (yükleniyor ekranı kartları yeniden kurmasın)
  const reload = useCallback(() => {
    fetch(`/api/invoices/${params.id}`).then(r => r.json()).then(d => { if (!d?.error) setInvoice(d); }).catch(() => {});
    void loadEp();
  }, [params?.id, loadEp]);
  // Kayıttan sonra (ayarlarda açıksa) ya da sevkiyattan ?ebelge=1 ile gelindiyse (iade için refNo/refDate) pencere açılır;
  // gönderimi kullanıcı onaylar
  const sp = useSearchParams();
  const [ebelge] = useState(() => (sp?.get('ebelge') === '1' ? { no: sp.get('refNo') ?? '', date: sp.get('refDate') ?? '' } : null));
  const companyType = (useSession()?.data?.user as any)?.companyType;
  const [invoiceModal, setInvoiceModal] = useState(false);
  useEffect(() => {
    void loadEp().then(d => {
      if (!ebelge) return;
      // URL'deki işareti kaldır: sayfa yenilenince yeniden açılmasın
      window.history.replaceState(null, '', window.location.pathname);
      if (d?.canSend && d.configured && !d.edocument) setInvoiceModal(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadEp]);
  const LOCKING = LOCKING_STATUSES;

  const deleteNow = async (gib: boolean) => {
    setDeleting(true);
    const r = await fetch(`/api/invoices/${params.id}${gib ? '?gibDeleted=1' : ''}`, { method: 'DELETE' });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setDeleting(false);
      alert(d.error || 'Satış silinemedi');
      return;
    }
    router.replace(`/customers/${invoice.customerId}`);
  };

  // e-Belgesi gönderilmiş satış: önce GİB portalında silindiği sorulur
  const handleGibDelete = () => setConfirmModal({ ...GIB_DELETE_CONFIRM, onConfirm: () => deleteNow(true) });

  const handleDelete = () => {
    setConfirmModal({ message: 'Bu fatura silinecek. Bu faturayla ilgili tahsilatlar silinmez, müşterinin cari hesabında kalır.\n\n⚠️ Bu faturaya bağlı tüm stok hareketleri (ürün ve hammadde stokları) geri alınacaktır.', onConfirm: () => deleteNow(false) });
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payForm.amount || !(parseAmount(payForm.amount) > 0)) return;
    setPayLoading(true);
    try {
      const result = await postPayment({
        customerId: invoice.customerId,
        amount: payForm.amount,
        currency: invoice.currency,
        date: payForm.date,
        method: payForm.method,
        notes: payForm.notes,
      });
      if (!result.ok) {
        if (result.error) window.alert(result.error);
        return;
      }
      setShowPayForm(false);
      setPayForm({ amount: '', method: 'Nakit', date: toDateInputValue(), notes: '' });
      load();
    } finally { setPayLoading(false); }
  };

  if (loading) return <AppShell><div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div></AppShell>;
  if (!invoice) return <AppShell><div className="text-center py-16 text-ink-400">Satış bulunamadı</div></AppShell>;

  // Tahsilatlar faturaya bağlanmaz; müşterinin güncel cari bakiyesi gösterilir
  const invoiceLocked = !!invoice.edocument && LOCKING.includes(invoice.edocument.status);
  // Satış ekranından kesilmiş, gönderilmiş e-İrsaliye: satış değiştirilemez ve silinemez (önce irsaliye silinir)
  const saleDespatchLocked = !!invoice.dispatch?.fromInvoice && !!invoice.dispatch.edocument && LOCKING.includes(invoice.dispatch.edocument.status);
  const eSent = !!invoice.edocument && !['QUEUED', 'ERROR'].includes(invoice.edocument.status);
  const despatchSent = !!invoice.dispatch?.edocument && !['QUEUED', 'ERROR', 'PORTAL_DELETED'].includes(invoice.dispatch.edocument.status);
  const editable = !invoiceLocked && !saleDespatchLocked;
  // Sık yapılanlar düğme olarak durur; gerisi "Diğer" menüsünde
  const moreItems: MoreMenuItem[] = [
    ...(editable ? [{ label: 'Düzenle', icon: Pencil, testId: 'invoice-edit', onClick: () => router.push(`/invoices/${invoice.id}/edit`) }] : []),
    { label: invoice.isReturn ? 'İadeyi e-postala' : 'Satışı e-postala', icon: Mail, testId: 'invoice-email', onClick: () => setMailing('invoice') },
    ...(despatchSent ? [{ label: 'İrsaliyeyi e-postala', icon: Mail, testId: 'invoice-despatch-email', onClick: () => setMailing('despatch') }] : []),
    ...(!invoice.isReturn ? [
      { label: 'Aynı cariye kopyala', icon: Copy, testId: 'invoice-copy-same', onClick: () => router.push(copyInvoiceHref(invoice.id)) },
      { label: 'Farklı cariye kopyala…', icon: Copy, testId: 'invoice-copy-other', onClick: () => setCopying(true) },
      { label: 'Proforma oluştur', icon: FileText, testId: 'invoice-to-proforma', onClick: () => router.push(`${copyInvoiceHref(invoice.id)}&proforma=1`) },
      ...(companyProfile(companyType).productOptions ? [{ label: 'Düzenli tekrarla…', icon: RotateCcw, testId: 'invoice-to-recurring', onClick: () => router.push(`/invoices/tekrarlayan/new?copyFrom=${invoice.id}`) }] : []),
    ] : []),
    ...(invoiceLocked && !invoice.isReturn ? [{ label: 'İade faturası kes', icon: RotateCcw, testId: 'einvoice-return-link',
      onClick: () => router.push(`/invoices/return?customerId=${invoice.customerId}&refNo=${encodeURIComponent(invoice.edocument.documentNo)}&refDate=${toDateInputValue(new Date(invoice.date))}`) }] : []),
    ...(invoiceLocked ? [{ label: 'Sil', icon: Trash2, danger: true, disabled: deleting, testId: 'invoice-delete-gib', onClick: handleGibDelete }]
      : editable ? [{ label: 'İptal Et', icon: X, danger: true, disabled: deleting, testId: 'invoice-delete', onClick: handleDelete }] : []),
  ];
  const bal: number | null = typeof invoice.customerBalance === 'number' ? invoice.customerBalance : null;

  // Computed display values from invoice items
  const displayTotals = (invoice.items || []).reduce((acc: any, i: any) => {
    const tutar = i.quantity * i.unitPrice;
    const indirimTL = tutar * (i.discount ?? 0) / 100;
    const net = tutar - indirimTL;
    return { totalQty: acc.totalQty + i.quantity, brut: acc.brut + tutar, indirim: acc.indirim + indirimTL, net: acc.net + net };
  }, { totalQty: 0, brut: 0, indirim: 0, net: 0 });

  return (
    <AppShell>
      <div className="space-y-4">

        {justSaved && (
          <SavedStrip testId="invoice-saved" onClose={closeSaved}
            title={invoice.isReturn ? 'İade kaydedildi.' : 'Satış kaydedildi.'} detail={`${invoice.invoiceNo ?? ''} · ${fmt(invoice.total)} ${invoice.currency}`}
            actions={[
              { label: 'Yazdır', icon: <Printer className="w-4 h-4" />, testId: 'invoice-saved-print', onClick: () => openPdf(invoice) },
              { label: invoice.isReturn ? 'Yeni iade' : 'Yeni satış', icon: <Plus className="w-4 h-4" />, testId: 'invoice-saved-new', href: `${invoice.isReturn ? '/invoices/return' : '/invoices/new'}${invoice.customerId ? `?customerId=${invoice.customerId}` : ''}`, primary: true },
              ...(invoice.customerId ? [{ label: 'Müşteriye git', icon: <User className="w-4 h-4" />, testId: 'invoice-saved-party', href: `/customers/${invoice.customerId}` }] : []),
            ]} />
        )}

        {/* Back */}
        <BackLink href={`/customers/${invoice.customerId}`} prefix="Müşteri" label={invoice.customer?.name ?? ''} />

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2">
          <PrintMenu onPrint={() => openPdf(invoice)}
            eHref={invoice.edocument && !['QUEUED', 'ERROR'].includes(invoice.edocument.status) ? `/api/einvoice/${invoice.edocument.id}/pdf` : null}
            eLabel={invoice.edocument?.kind === 'EARSIV' ? 'e-Arşiv yazdır' : 'e-Fatura yazdır'}
            extra={despatchPdf(invoice)}
            className="flex items-center gap-2 px-3 py-1.5 bg-ink-100 hover:bg-ink-200 text-ink-700 rounded-lg text-sm font-medium" />
          <EBelgeMenu preview={ep} isReturn={!!invoice.isReturn} dispatch={invoice.dispatch ?? null}
            onInvoice={() => setInvoiceModal(true)} onDespatch={() => setDespatchOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-800 border border-brand-200 rounded-lg text-sm font-medium" />
          <button onClick={() => setShowPayForm(v => !v)} data-testid="invoice-collect"
            className="flex items-center gap-2 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium">
            <CreditCard className="w-4 h-4" /> Tahsilat Gir
          </button>
          <MoreMenu text="Diğer" align="left" testId="invoice-more" items={moreItems} />
          {/* Stok düşümü: iadede hammadde düşülmez; reçetesiz üründe düşülecek hammadde yoktur */}
          {!invoice.isReturn && (invoice.stockDeducted || !invoice.materialsAtProduction && (invoice.items || []).some((i: any) => i.product?.parts?.length)) && (
            invoice.stockDeducted ? (
              <span className="flex items-center gap-1.5 px-1 py-1.5 text-emerald-700 text-xs font-medium">
                <CheckCircle className="w-4 h-4" /> Hammadde stoktan düşüldü
              </span>
            ) : (
              <button onClick={handleStokOpen}
                className="flex items-center gap-2 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-medium">
                <Package className="w-4 h-4" /> Stok Düşümünü Onayla
              </button>
            )
          )}
        </div>

        {saleDespatchLocked && !invoiceLocked && (
          <p className="text-xs text-ink-500" data-testid="sale-despatch-locked">
            e-İrsaliyesi gönderildi; değiştirmek için önce <Link href={`/sevkiyat/${invoice.dispatch.id}`} className="text-brand-700 hover:underline">{invoice.dispatch.no}</Link> fişini GİB onayıyla silin
          </p>
        )}
        <DocMailButton control={{ open: mailing === 'invoice', onClose: () => setMailing(null) }} endpoint={`/api/invoices/${invoice.id}/mail`} email={invoice.customer?.email}
          editHref={`/customers/${invoice.customerId}`} what={`${eSent ? invoice.edocument.documentNo : invoice.invoiceNo} numaralı ${invoice.isReturn ? 'iade faturası' : 'fatura'}`} />
        {despatchSent && (
          <DocMailButton control={{ open: mailing === 'despatch', onClose: () => setMailing(null) }} endpoint={`/api/dispatches/${invoice.dispatch.id}/mail`} email={invoice.customer?.email}
            editHref={`/customers/${invoice.customerId}`} what={`${invoice.dispatch.edocument.documentNo} numaralı e-İrsaliye`} />
        )}
        <CopyToOther invoiceId={invoice.id} customerId={invoice.customerId} open={copying} onClose={() => setCopying(false)} />

        {invoice.proforma && (
          <p className="text-sm text-ink-600" data-testid="from-proforma">
            <Link href={`/invoices/proforma/${invoice.proforma.id}`} className="text-brand-700 font-medium hover:underline">{invoice.proforma.no}</Link> proformasından çevrildi.
          </p>
        )}

        <SaleDespatchCard isReturn={!!invoice.isReturn} dispatch={invoice.dispatch ?? null} onRetry={ep?.canSend ? () => setDespatchOpen(true) : undefined} />

        <EInvoiceCard preview={ep} onChange={reload} onResend={() => setInvoiceModal(true)} />

        {invoiceModal && ep && (
          <EInvoiceModal invoiceId={invoice.id} isReturn={!!invoice.isReturn} preview={ep}
            initialRef={ebelge?.no ? { no: ebelge.no, date: ebelge.date } : undefined}
            onClose={() => setInvoiceModal(false)} onChanged={reload}
            onDespatch={() => { setInvoiceModal(false); setDespatchOpen(true); }} />
        )}

        {despatchOpen && (
          <EDespatchModal {...(invoice.dispatch && !invoice.dispatch.fromInvoice ? { dispatchId: invoice.dispatch.id } : { invoiceId: invoice.id })} onClose={() => setDespatchOpen(false)} onSent={reload}
            onSendInvoice={() => {
              setDespatchOpen(false);
              // İrsaliye numarası satışa yeni yazıldı: önizleme yenilenince pencere açılır
              void loadEp().then(d => { if (d?.canSend && d.configured && (!d.edocument || d.edocument.status === 'ERROR')) setInvoiceModal(true); });
            }} />
        )}

        {/* Payment form inline */}
        {showPayForm && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <form onSubmit={handlePayment} className="flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-emerald-700 mb-1">Tutar</label>
                <DecimalInput required step="0.01" value={payForm.amount}
                  onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))}
                  placeholder={bal != null && bal > 0 ? `Bakiye: ${fmt(bal)}` : '0,00'}
                  className="w-36 px-3 py-2 border border-emerald-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-400" />
              </div>
              <div>
                <label className="block text-xs font-medium text-emerald-700 mb-1">Yöntem</label>
                <select value={payForm.method} onChange={e => setPayForm(p => ({ ...p, method: e.target.value }))}
                  className="px-3 py-2 border border-emerald-300 rounded-lg text-sm outline-none bg-white">
                  {METHODS.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-emerald-700 mb-1">Tarih</label>
                <input type="date" value={payForm.date} onChange={e => setPayForm(p => ({ ...p, date: e.target.value }))}
                  className="px-3 py-2 border border-emerald-300 rounded-lg text-sm outline-none" />
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block text-xs font-medium text-emerald-700 mb-1">Not</label>
                <input value={payForm.notes} onChange={e => setPayForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-emerald-300 rounded-lg text-sm outline-none" />
              </div>
              <button type="submit" disabled={payLoading}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-60">
                {payLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />} Kaydet
              </button>
              <button type="button" onClick={() => setShowPayForm(false)}
                className="px-3 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">
                İptal
              </button>
            </form>
          </div>
        )}

        {/* Main two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

          {/* LEFT: Customer info + Invoice meta */}
          <div className="space-y-3">
            {/* Customer header */}
            <div className="bg-brand-800 rounded-xl px-4 py-3 flex items-center justify-between">
              <div>
                <p className="text-white font-bold text-sm">{invoice.customer?.name}</p>
                {invoice.customer?.taxId && <p className="text-brand-200 text-xs mt-0.5">{invoice.customer.isForeign ? `Tax No: ${invoice.customer.taxId} · ${invoice.customer.country ?? ""}` : `VKN: ${invoice.customer.taxId}`}</p>}
              </div>
              <User className="w-5 h-5 text-brand-300" />
            </div>

            {/* Invoice meta card */}
            <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
              <div className="divide-y divide-ink-100">
                {[
                  { label: 'Belge No', field: 'invoiceNo', type: 'text', value: invoice.invoiceNo },
                  { label: 'Tarihi', field: 'date', type: 'date', value: fmtDate(invoice.date) },
                  { label: 'Vadesi', field: 'dueDate', type: 'date', value: invoice.dueDate ? fmtDate(invoice.dueDate) : '—' },
                  { label: 'Para Birimi', field: 'currency', type: 'readonly', value: invoice.currency },
                  { label: 'KDV Oranı', field: 'vatRate', type: 'number', value: `%${invoice.vatRate}` },
                  ...(!invoice.isReturn && (invoice.einvoiceType && invoice.einvoiceType !== 'SATIS' || invoice.einvoiceScenario === 'TICARI') ? [{
                    label: 'Fatura Türü', field: 'einvoiceType', type: 'readonly',
                    value: [SCENARIO_LABELS[invoice.einvoiceScenario as 'TEMEL'] ?? '', TYPE_LABELS[invoice.einvoiceType as 'SATIS'] ?? '',
                      invoice.exemptionCode ? `${invoice.exemptionCode} ${codeName(invoice.einvoiceType, invoice.exemptionCode) ?? ''}` : '',
                      invoice.withholdingCode ? `${invoice.withholdingCode} (${invoice.withholdingRate}/10)` : ''].filter(Boolean).join(' · '),
                  }] : []),
                  ...(!invoice.isReturn && invoice.einvoiceScenario === 'IHRACAT' && invoice.exportDeliveryTerms ? [{
                    label: 'Teslim', field: 'exportDeliveryTerms', type: 'readonly',
                    value: [invoice.exportDeliveryTerms, TRANSPORT_MODES.find(x => x.code === invoice.exportTransportMode)?.name,
                      invoice.exportPackageCount ? `${invoice.exportPackageCount} ${PACKAGE_TYPES.find(x => x.code === invoice.exportPackageType)?.name ?? invoice.exportPackageType ?? 'kap'}` : ''].filter(Boolean).join(' · '),
                  }] : []),
                  ...(invoice.irsaliyeNo ? [{ label: 'İrsaliye No', field: 'irsaliyeNo', type: 'text', value: invoice.irsaliyeNo }] : []),
                  ...(invoice.sevkTarihi ? [{ label: 'Sevk Tarihi', field: 'sevkTarihi', type: 'date', value: fmtDate(invoice.sevkTarihi) }] : []),
                ].map(row => (
                  <div key={row.field} className="flex items-center px-4 py-2.5">
                    <span className="text-xs font-semibold text-ink-500 w-24 flex-shrink-0">{row.label}</span>
                    <span className="text-sm text-ink-700 font-medium">{row.value}</span>
                  </div>
                ))}
                {/* Notes */}
                <div className="px-4 py-2.5">
                  <span className="text-xs font-semibold text-ink-500 block mb-1">Açıklama</span>
                  <p className="text-sm text-ink-600">{invoice.notes || <span className="text-ink-300 italic">—</span>}</p>
                </div>
              </div>
            </div>

            {/* Müşterinin güncel bakiyesi (tahsilatlar cariye işlenir) */}
            {bal != null && (
              <div className="bg-white rounded-xl shadow-card p-4 border border-ink-200/80" data-testid="invoice-customer-balance">
                <p className="text-xs font-bold text-ink-500 uppercase tracking-wide mb-2">Müşterinin güncel bakiyesi</p>
                <p className={`text-xl font-bold ${bal > 0.005 ? 'text-red-600' : bal < -0.005 ? 'text-emerald-600' : 'text-ink-700'}`}>
                  {fmt(Math.abs(bal))} {invoice.customer?.currency ?? invoice.currency}
                  <span className="ml-2 text-xs font-medium">{bal > 0.005 ? 'borçlu' : bal < -0.005 ? 'alacaklı' : 'kapalı'}</span>
                </p>
                <p className="text-xs text-ink-400 mt-1">Tahsilatlar faturaya değil müşterinin cari hesabına işlenir.</p>
                <Link href={`/customers/${invoice.customerId}`} className="text-xs text-brand-700 hover:underline">Cari hesaba git →</Link>
              </div>
            )}
          </div>

          {/* RIGHT: Items + Totals */}
          <div className="lg:col-span-2 space-y-3">
            <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
              {/* Header */}
              <div className="bg-emerald-600 px-4 py-3 flex items-center justify-between">
                <h2 className="text-white font-bold text-sm uppercase tracking-wide">Ürün / Hizmetler</h2>
              </div>

              {/* Items table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[600px]">
                  <thead>
                    <tr className="bg-emerald-50 text-xs font-semibold text-ink-600 border-b border-emerald-100">
                      <th className="px-3 py-2.5 text-left w-8">#</th>
                      <th className="px-3 py-2.5 text-left">Açıklama</th>
                      <th className="px-3 py-2.5 text-right">Miktar</th>
                      <th className="px-3 py-2.5 text-right">Fiyat</th>
                      <th className="px-3 py-2.5 text-right">Tutar</th>
                      <th className="px-3 py-2.5 text-right">İndirim</th>
                      <th className="px-3 py-2.5 text-right">Net</th>
                      <th className="px-3 py-2.5 text-right">KDV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-50">
                    {(invoice.items || []).map((raw: any, idx: number) => {
                      const item = shownLine({ ...raw, unit: raw.unit ?? raw.product?.unit });
                      const tutar = item.quantity * item.unitPrice;
                      const indirimTL = tutar * (item.discount ?? 0) / 100;
                      const net = tutar - indirimTL;
                      const kdv = net * invoice.vatRate / 100;
                      const parts = item.product?.parts ?? [];
                      const isExpanded = expandedItems.has(item.id);
                      return (
                        <>
                          <tr key={item.id} className={`hover:bg-ink-50/50 ${isExpanded ? 'bg-brand-50/30' : ''}`}>
                            <td className="px-3 py-2.5 text-ink-400 text-xs">{idx + 1}</td>
                            <td className="px-3 py-2.5 text-ink-700">
                              <div className="flex items-center gap-1.5">
                                {parts.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => toggleItem(item.id)}
                                    className="flex-shrink-0 p-0.5 rounded text-ink-400 hover:text-brand-700 hover:bg-brand-100 transition-colors"
                                    title="Ürün bileşenlerini göster"
                                  >
                                    {isExpanded
                                      ? <ChevronDown className="w-3.5 h-3.5" />
                                      : <ChevronRight className="w-3.5 h-3.5" />}
                                  </button>
                                )}
                                {item.product?.code && (
                                  <span className="text-xs font-mono text-ink-400">[{item.product.code}]</span>
                                )}
                                <span>{item.description}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right text-ink-600">{item.quantity.toLocaleString('tr-TR')}{raw.entered ? ` ${item.unit}` : ''}{raw.entered && <span className="block text-xs text-ink-400 whitespace-nowrap">{baseNote(raw, raw.unit ?? raw.product?.unit)}</span>}</td>
                            <td className="px-3 py-2.5 text-right text-ink-600">{fmt(item.unitPrice)}</td>
                            <td className="px-3 py-2.5 text-right text-ink-600">{fmt(tutar)}</td>
                            <td className="px-3 py-2.5 text-right text-ink-500">{fmt(indirimTL)}</td>
                            <td className="px-3 py-2.5 text-right font-medium text-ink-700">{fmt(net)}</td>
                            <td className="px-3 py-2.5 text-right text-ink-500">{fmt(kdv)}</td>
                          </tr>
                          {item.sizes && typeof item.sizes === 'object' && Object.keys(item.sizes).length > 0 && (
                            <tr key={`${item.id}-sizes`}>
                              <td></td>
                              <td colSpan={7} className="px-3 pb-2.5 pt-0">
                                <table className="text-xs border border-ink-200 rounded" data-testid="invoice-sizes">
                                  <tbody>
                                    <tr className="bg-ink-50">
                                      <td className="px-2 py-1 text-ink-500 border-r border-ink-200">{sizeWord(item.product?.unit ?? 'çift') === 'numara' ? 'Numara' : 'Beden'}</td>
                                      {Object.keys(item.sizes).sort((a, b) => compareSizes(a, b)).map(k => <td key={k} className="px-2 py-1 text-center font-semibold text-ink-700 min-w-[2.25rem]">{k}</td>)}
                                    </tr>
                                    <tr>
                                      <td className="px-2 py-1 text-ink-500 border-r border-ink-200">{isPairUnit(item.product?.unit ?? 'çift') ? 'Çift' : 'Miktar'}</td>
                                      {Object.keys(item.sizes).sort((a, b) => compareSizes(a, b)).map(k => <td key={k} className="px-2 py-1 text-center text-ink-700 tabular-nums" data-size={k}>{item.sizes[k]}</td>)}
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                          {isExpanded && parts.length > 0 && (
                            <tr key={`${item.id}-parts`} className="bg-brand-50/40">
                              <td></td>
                              <td colSpan={7} className="px-4 py-2.5">
                                <div className="flex items-center gap-1.5 mb-2">
                                  <Layers className="w-3.5 h-3.5 text-brand-600" />
                                  <span className="text-xs font-semibold text-brand-800 uppercase tracking-wide">Ürün Bileşenleri</span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {parts.map((part: any) => {
                                    const matName = part.material?.name ?? null;
                                    return (
                                      <div key={part.id} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-brand-200 rounded-lg text-xs shadow-sm">
                                        <span className="font-semibold text-ink-700">{part.name}</span>
                                        {matName && (
                                          <>
                                            <span className="text-ink-400">-</span>
                                            <span className="text-ink-500">{matName}</span>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals summary */}
              <div className="px-4 py-4 border-t border-ink-100">
                <div className="flex justify-end">
                  <div className="w-64 space-y-1.5 text-sm">
                    {(() => {
                      const t = displayTotals;
                      const vr = invoice.vatRate;
                      const kdv = t.net * vr / 100;
                      const total = t.net + kdv;
                      return (
                        <>
                          <div className="flex justify-between text-ink-500">
                            <span>Toplam Miktar</span>
                            <span>{t.totalQty.toLocaleString('tr-TR')}</span>
                          </div>
                          <div className="flex justify-between text-ink-600">
                            <span>Brüt Toplam</span>
                            <span>{fmt(t.brut)} {invoice.currency}</span>
                          </div>
                          <div className="flex justify-between text-ink-500">
                            <span>İndirim</span>
                            <span>{fmt(t.indirim)} {invoice.currency}</span>
                          </div>
                          <div className="flex justify-between text-ink-600">
                            <span>Net Toplam</span>
                            <span>{fmt(t.net)} {invoice.currency}</span>
                          </div>
                          <div className="flex justify-between text-ink-600">
                            <span>KDV (%{vr})</span>
                            <span>{fmt(kdv)} {invoice.currency}</span>
                          </div>
                          {(invoice.withholdingAmount > 0 || (!invoice.isReturn && invoice.einvoiceType === 'IHRACKAYITLI')) && (
                            <div className="flex justify-between text-ink-600">
                              <span>Vergiler Dahil</span>
                              <span>{fmt(invoice.subtotal + invoice.vatAmount)} {invoice.currency}</span>
                            </div>
                          )}
                          {!invoice.isReturn && invoice.einvoiceType === 'IHRACKAYITLI' && (
                            <p className="text-xs text-ink-500 text-right" data-testid="invoice-vat-not-collected">KDV tahsil edilmez (ihraç kayıtlı)</p>
                          )}
                          {invoice.withholdingAmount > 0 && (
                            <div className="flex justify-between text-ink-600" data-testid="invoice-withholding">
                              <span>Tevkifat ({invoice.withholdingRate}/10)</span>
                              <span>−{fmt(invoice.withholdingAmount)} {invoice.currency}</span>
                            </div>
                          )}
                          <div className="flex justify-between font-bold text-ink-800 text-base pt-2 border-t">
                            <span>{invoice.withholdingAmount > 0 || (!invoice.isReturn && invoice.einvoiceType === 'IHRACKAYITLI') ? 'ÖDENECEK' : 'TOPLAM'}</span>
                            <span>{fmt(invoice.total)} {invoice.currency}</span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>


      {/* Stok Düşümü Modalı */}
      {showStokModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowStokModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-ink-200/80">
            <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
              <h3 className="text-white font-semibold text-base flex items-center gap-2">
                <Package className="w-5 h-5" /> Hammadde Stok Düşümü
              </h3>
              <button onClick={() => setShowStokModal(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              {stokLoading ? (
                <div className="flex justify-center py-8"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>
              ) : stokAdjustments.length === 0 ? (
                <div className="text-center py-8 text-ink-400 text-sm">
                  Bu faturada ürün kataloğundan seçilmiş kalem bulunamadı.
                </div>
              ) : (
                <>
                  <p className="text-sm text-ink-500 mb-4">
                    Aşağıdaki miktarlar ürün reçetesine göre hesaplandı. Düzenleyebilirsiniz.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs font-semibold text-ink-500 border-b bg-ink-50">
                          <th className="px-3 py-2 text-left">Hammadde</th>
                          <th className="px-3 py-2 text-right">Mevcut Stok (kg)</th>
                          <th className="px-3 py-2 text-right">Hesaplanan (kg)</th>
                          <th className="px-3 py-2 text-right">Düşülecek (kg)</th>
                          <th className="px-3 py-2 text-right">Sonraki Stok (kg)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink-100">
                        {stokAdjustments.map((adj: any, idx: number) => {
                          const dusulecek = parseFloat(adj.kgInput) || 0;
                          const sonraki = adj.currentStock - dusulecek;
                          return (
                            <tr key={adj.materialId} className="hover:bg-ink-50/50">
                              <td className="px-3 py-2.5 font-medium text-ink-700">{adj.name}</td>
                              <td className="px-3 py-2.5 text-right text-ink-500">
                                {adj.currentStock.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="px-3 py-2.5 text-right text-ink-400 text-xs">
                                {adj.kgAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <DecimalInput
                                  step="0.001" min="0"
                                  value={adj.kgInput}
                                  onChange={e => setStokAdjustments(p => p.map((a, i) => i === idx ? { ...a, kgInput: e.target.value } : a))}
                                  className="w-28 px-2 py-1 border border-amber-300 rounded text-sm text-right outline-none focus:ring-2 focus:ring-amber-400"
                                />
                              </td>
                              <td className={`px-3 py-2.5 text-right font-semibold ${sonraki < 0 ? 'text-red-600' : 'text-ink-700'}`}>
                                {sonraki.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {stokAdjustments.some(a => (a.currentStock - (parseFloat(a.kgInput) || 0)) < 0) && (
                    <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-600">
                      ⚠ Bazı hammaddeler için stok yetersiz. Yine de kaydedebilirsiniz (stok negatife düşer).
                    </div>
                  )}
                  <div className="flex justify-end gap-3 mt-5">
                    <button onClick={() => setShowStokModal(false)}
                      className="px-4 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">
                      Vazgeç
                    </button>
                    <button onClick={handleStokOnayla} disabled={stokSaving}
                      className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">
                      {stokSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Package className="w-4 h-4" />}
                      Onayla ve Düşür
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">{confirmModal.title ?? 'Emin misiniz?'}</h3>
                <p className="text-sm text-ink-600 whitespace-pre-line">{confirmModal.message}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal(null)}
                className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">{confirmModal.no ?? 'İptal'}</button>
              <button onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium" data-testid="confirm-yes">{confirmModal.yes ?? 'Tamam'}</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

/** Faturanın sevk fişinden gönderilmiş e-irsaliye (Yazdır menüsünde "e-İrsaliye yazdır") */
function despatchPdf(invoice: any) {
  const e = invoice.dispatch?.edocument;
  if (!e || e.kind !== 'EIRSALIYE' || ['QUEUED', 'ERROR', 'PORTAL_DELETED'].includes(e.status)) return [];
  return [{ label: `e-İrsaliye yazdır${e.documentNo ? ` (${e.documentNo})` : ''}`, href: `/api/einvoice/${e.id}/pdf`, testId: 'print-edespatch' }];
}

function openPdf(invoice: { id: string }) {
  window.open(`/api/invoices/${invoice.id}/pdf`, '_blank', 'noopener');
}
