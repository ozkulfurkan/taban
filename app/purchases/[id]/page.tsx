'use client';

import { baseNote, shownLine } from '@/lib/pack';
import { proformaSizes } from '@/lib/proforma';
import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { docText, pdfName } from '@/lib/doc-share-text';
import AppShell from '@/app/components/app-shell';
import { formatDate } from '@/lib/time';
import DetailHeader, { PRIMARY_BTN, SECONDARY_BTN } from '@/app/components/detail-header';
import QuickPayment from '@/app/components/quick-payment';
import MoreMenu, { type MoreMenuItem } from '@/app/components/more-menu';
import BackLink from '@/app/components/back-link';
import SavedStrip, { useJustSaved } from '@/app/components/saved-strip';
import { Loader2, Pencil, Building2, CreditCard, Factory, AlertTriangle, Trash2, Truck, Plus } from '@/app/components/icons';
import { purchaseLineUnit } from '@/lib/material-units';
import { EInvoiceLines, sameAsMatch } from './einvoice-lines';
import { DespatchLinkModal } from '../incoming/despatch-link';
import { useSession } from 'next-auth/react';
import { hasFullAccess } from '@/lib/access';
import PrintMenu from '@/app/components/print-menu';
import EBelgeMenu from '@/app/invoices/ebelge-menu';
import EInvoiceModal from '@/app/invoices/einvoice-modal';
import EDespatchModal from '@/app/invoices/edespatch-modal';
import EInvoiceCard, { LOCKING_STATUSES, type EInvoicePreview } from '@/app/invoices/einvoice-card';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = formatDate;

export default function PurchaseDetailPage() {
  const params = useParams();
  const router = useRouter();

  const [justSaved, closeSaved] = useJustSaved();
  const [purchase, setPurchase] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [showPayForm, setShowPayForm] = useState(false);
  const [despatchModal, setDespatchModal] = useState(false);
  const { data: session } = useSession() || {};
  const canManage = hasFullAccess(session?.user as any);
  // Tedarikçiye iade e-belgeleri (iade faturası ve e-İrsaliye)
  const [ep, setEp] = useState<EInvoicePreview | null>(null);
  const [invoiceModal, setInvoiceModal] = useState(false);
  const [edespatchModal, setEdespatchModal] = useState(false);

  // Hammadde girişleri
  const [purchaseMaterials, setPurchaseMaterials] = useState<any[]>([]);


  const loadPurchaseMaterials = useCallback(() => {
    if (!params?.id) return;
    fetch(`/api/purchases/${params.id}/hammaddeler`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setPurchaseMaterials(d); });
  }, [params?.id]);

  useEffect(() => {
    loadPurchaseMaterials();
  }, [loadPurchaseMaterials]);

  // silent: e-belge gönderiminden sonra yükleme göstergesi açılmaz (açık pencere kapanmasın)
  const load = useCallback((silent = false) => {
    if (!params?.id) return;
    if (!silent) setLoading(true);
    fetch(`/api/purchases/${params.id}`)
      .then(r => r.json())
      .then(d => {
        if (!d?.error) {
          setPurchase(d);
        }
      })
      .finally(() => setLoading(false));
  }, [params?.id]);

  useEffect(() => { load(); }, [load]);

  const isReturn = !!purchase?.isReturn;
  const loadEp = useCallback(() => {
    if (!params?.id || !isReturn) return;
    fetch(`/api/purchases/${params.id}/einvoice`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setEp(d && !d.error ? d : null))
      .catch(() => setEp(null));
  }, [params?.id, isReturn]);
  useEffect(() => { loadEp(); }, [loadEp]);
  const reloadDocs = useCallback(() => { load(true); loadEp(); }, [load, loadEp]);

  const handleDelete = () => {
    setConfirmModal({ message: purchase.isReturn
      ? 'Bu iade silinecek.\n\n⚠️ İade edilen hammadde ve ürünler stoğa geri eklenecek, tedarikçi borcu iade tutarı kadar artacak.'
      : 'Bu alış faturası silinecek. Bu alışla ilgili ödemeler silinmez, tedarikçinin cari hesabında kalır.\n\n⚠️ Bu alışla eklenen hammadde ve ürün stokları geri alınacaktır.', onConfirm: async () => {
      setDeleting(true);
      const r = await fetch(`/api/purchases/${params.id}`, { method: 'DELETE' });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setDeleting(false);
        window.alert(d.error || 'Silinemedi');
        return;
      }
      router.replace(`/suppliers/${purchase.supplierId}`);
    }});
  };

  if (loading) return <AppShell><div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div></AppShell>;
  if (!purchase) return <AppShell><div className="text-center py-16 text-ink-400">Alış faturası bulunamadı</div></AppShell>;

  // Ödemeler alışa bağlanmaz; tedarikçinin güncel cari bakiyesi gösterilir (pozitif = borcumuz)
  const bal: number | null = typeof purchase.supplierBalance === 'number' ? purchase.supplierBalance : null;

  // e-Belgesi gönderilmiş iade değiştirilemez ve silinemez
  const eLocked = [purchase.edocument, purchase.edespatch].some((d: any) => d && LOCKING_STATUSES.includes(d.status));

  const moreItems: MoreMenuItem[] = [
    ...(!eLocked ? [{ label: 'Düzenle', icon: Pencil, testId: 'purchase-edit', onClick: () => router.push(`/purchases/${purchase.id}/edit`) }] : []),
    ...(purchase.incomingDocument && canManage ? [{ label: (purchase.incomingDocument.despatches ?? []).length ? 'İrsaliyeleri düzenle' : 'İrsaliye bağla', icon: Truck, testId: 'purchase-despatch-edit', onClick: () => setDespatchModal(true) }] : []),
    { label: 'Tedarikçi sayfası', icon: Building2, testId: 'purchase-supplier', onClick: () => router.push(`/suppliers/${purchase.supplierId}`) },
    ...(!eLocked ? [{ label: purchase.isReturn ? 'İadeyi sil' : 'Alışı sil', icon: Trash2, danger: true, disabled: deleting, testId: 'purchase-delete', onClick: handleDelete }] : []),
  ];

  // Gelen e-Faturadan kaydedilen alışta tablo faturanın kendi kalemleridir. Alış elle de düzenlendiyse
  // (stok kalemleri fatura eşleşmesiyle aynı değilse) stok kalemleri ayrıca gösterilir.
  const eLines: any[] | null = Array.isArray(purchase.incomingDocument?.lines) ? purchase.incomingDocument.lines : null;
  const showStockLines = !purchase.incomingDocument || purchaseMaterials.length > 0 && !(eLines && sameAsMatch(eLines, purchaseMaterials));

  const totalKg = purchaseMaterials.reduce((s: number, pm: any) => s + (pm.kgAmount ?? 0), 0);
  // Toplam miktarın birimi yalnız tüm kalemler aynı birimdeyse yazılır
  const totalUnits = Array.from(new Set(purchaseMaterials.map((pm: any) => purchaseLineUnit(pm))));
  const totalUnit = totalUnits.length === 1 ? totalUnits[0] : '';

  return (
    <AppShell>
      <div className="space-y-3">

        {justSaved && (
          <SavedStrip testId="purchase-saved" onClose={closeSaved}
            onPrint={() => window.open(`/api/purchases/${purchase.id}/pdf`, '_blank', 'noopener')}
            share={{ pdfUrl: `/api/purchases/${purchase.id}/pdf`, fileName: pdfName(purchase.invoiceNo, 'alis'), phone: purchase.supplier?.phone, text: docText({ name: purchase.supplier?.name, what: purchase.isReturn ? 'iade belgemiz' : 'alış kaydımız', no: purchase.invoiceNo, total: purchase.total, currency: purchase.currency }) }}
            title={purchase.isReturn ? 'İade kaydedildi.' : 'Alış kaydedildi.'} detail={`${purchase.invoiceNo ? `${purchase.invoiceNo} · ` : ''}${fmt(purchase.total)} ${purchase.currency}`}
            actions={[
              { label: purchase.isReturn ? 'Yeni iade' : 'Yeni alış', icon: <Plus className="w-4 h-4" />, testId: 'purchase-saved-new', href: `${purchase.isReturn ? '/purchases/return' : '/purchases/new'}?supplierId=${purchase.supplierId}`, primary: true },
            ]} />
        )}

        <BackLink href={`/suppliers/${purchase.supplierId}`} prefix="Tedarikçi" label={purchase.supplier?.name ?? ''} />

        {purchase.isReturn && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2 text-sm font-medium">
            Tedarikçiye iade — bu belge stoğu düşürür ve tedarikçi borcunu azaltır.
          </div>
        )}

        <DetailHeader title={`${purchase.isReturn ? 'Tedarikçiye iade' : 'Alış'} ${purchase.invoiceNo ?? ''}`} party={{ name: purchase.supplier?.name ?? '', href: `/suppliers/${purchase.supplierId}` }}
          detail={fmtDate(purchase.date) + (purchase.warehouse ? ` · ${purchase.warehouse.name}` : '')} amount={`${fmt(purchase.total)} ${purchase.currency}`}>
          {!purchase.isReturn && (
            <button onClick={() => setShowPayForm(v => !v)} aria-expanded={showPayForm} data-testid="purchase-pay" className={PRIMARY_BTN}>
              <CreditCard className="w-4 h-4" /> Ödeme yap
            </button>
          )}
          <PrintMenu onPrint={() => window.open(`/api/purchases/${purchase.id}/pdf`, '_blank', 'noopener')}
            eHref={purchase.incomingDocument ? `/api/einvoice/incoming/${purchase.incomingDocument.id}/pdf` : null}
            extra={(purchase.incomingDocument?.despatches ?? []).map((d: any) => ({ label: `e-İrsaliye yazdır (${d.documentNo})`, href: `/api/einvoice/incoming/${d.id}/pdf`, testId: 'print-edespatch' }))}
            className={SECONDARY_BTN} />
          {purchase.isReturn && (
            <EBelgeMenu preview={ep} isReturn despatchAllowed
              dispatch={{ id: purchase.id, no: purchase.invoiceNo ?? '', fromInvoice: true, edocument: purchase.edespatch ?? null }}
              onInvoice={() => setInvoiceModal(true)} onDespatch={() => setEdespatchModal(true)} className={SECONDARY_BTN} />
          )}
          <MoreMenu text="Diğer" align="left" testId="purchase-more" items={moreItems} />
        </DetailHeader>

        {showPayForm && (
          <QuickPayment party={{ supplierId: purchase.supplierId }} currency={purchase.currency} balance={bal}
            onClose={() => setShowPayForm(false)} onSaved={() => { setShowPayForm(false); load(); }} />
        )}

        {eLocked && <p className="text-xs text-ink-500" data-testid="purchase-elocked">e-Belgesi gönderildiği için bu iade değiştirilemez ve silinemez.</p>}

        {/* Tedarikçiye iade e-belgeleri */}
        {purchase.isReturn && ep && (<>
          <EInvoiceCard preview={ep} onChange={reloadDocs} onResend={() => setInvoiceModal(true)} title="İade faturası" testId="purchase-einvoice-card" />
          <EInvoiceCard preview={{ ...ep, edocument: purchase.edespatch ?? null }} onChange={reloadDocs} onResend={() => setEdespatchModal(true)} title="e-İrsaliye" testId="purchase-edespatch-card" />
        </>)}
        {invoiceModal && ep && (
          <EInvoiceModal purchaseId={purchase.id} isReturn preview={ep}
            onClose={() => setInvoiceModal(false)} onChanged={reloadDocs} />
        )}
        {edespatchModal && (
          <EDespatchModal purchaseId={purchase.id} onClose={() => setEdespatchModal(false)} onSent={reloadDocs}
            onSendInvoice={ep && (!ep.edocument || !LOCKING_STATUSES.includes(ep.edocument.status)) ? () => { setEdespatchModal(false); setInvoiceModal(true); } : undefined} />
        )}

        {/* Bağlı gelen e-fatura */}
        {purchase.incomingDocument && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-sm" data-testid="purchase-incoming-card">
            <span className="font-semibold text-sky-900">Gelen e-Fatura</span>
            <span className="font-mono text-ink-700">{purchase.incomingDocument.documentNo}</span>
            <span className="text-ink-600">{fmtDate(purchase.incomingDocument.issueDate)}</span>
            <span className="font-semibold text-ink-800 tabular-nums">{fmt(purchase.incomingDocument.payable)} {purchase.incomingDocument.currency}</span>
            {Math.abs(purchase.incomingDocument.payable - purchase.total) > 0.01 && (
              <span className="text-amber-700 text-xs font-medium">Alış tutarından farklı</span>
            )}
            <a href={`/api/einvoice/incoming/${purchase.incomingDocument.id}/pdf`} target="_blank" rel="noopener noreferrer"
              className="ml-auto text-sky-800 font-semibold underline">Faturayı görüntüle</a>
            {/* Faturaya bağlı gelen e-irsaliyeler (bağlama Diğer menüsünde) */}
            {(purchase.incomingDocument.despatches ?? []).length > 0 && <div className="basis-full flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-sky-200/70" data-testid="purchase-despatches">
              <span className="text-sky-900 font-medium">e-İrsaliye:</span>
              {purchase.incomingDocument.despatches.map((d: any) => (
                    <Link key={d.id} href={`/purchases/incoming/${d.id}`} className="font-mono text-ink-700 underline" data-testid="purchase-despatch">
                      {d.documentNo}{d.stockAppliedAt ? '' : ' (stoğa alınmadı)'}
                    </Link>
                  ))}
              {purchase.stockViaDespatch && <span className="text-xs text-sky-800">Stok irsaliyeyle girdi</span>}
            </div>}
          </div>
        )}
        {despatchModal && purchase.incomingDocument && (
          <DespatchLinkModal doc={purchase.incomingDocument} mode="edit"
            onClose={() => setDespatchModal(false)} onDone={() => { setDespatchModal(false); load(); loadPurchaseMaterials(); }} />
        )}

        {/* Main two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">

          {/* LEFT: Supplier info panel */}
          <div className="space-y-3">
            {/* Meta fields */}
            <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
              <div className="divide-y divide-ink-100">
                <div className="flex items-center px-4 py-3">
                  <span className="text-xs font-semibold text-ink-400 w-20 flex-shrink-0">Belge No</span>
                  <span className="text-sm text-ink-700 font-medium">{purchase.invoiceNo || <span className="text-ink-300 italic">—</span>}</span>
                </div>
                {purchase.supplier?.taxId && (
                  <div className="flex items-center px-4 py-3">
                    <span className="text-xs font-semibold text-ink-400 w-20 flex-shrink-0">VKN</span>
                    <span className="text-sm text-ink-700 font-medium">{purchase.supplier.taxId}</span>
                  </div>
                )}
                <div className="flex items-center px-4 py-3">
                  <span className="text-xs font-semibold text-ink-400 w-20 flex-shrink-0">Tarihi</span>
                  <span className="text-sm text-ink-700 font-medium">{fmtDate(purchase.date)}</span>
                </div>
                <div className="flex items-center px-4 py-3">
                  <span className="text-xs font-semibold text-ink-400 w-20 flex-shrink-0">Para Bir.</span>
                  <span className="text-sm text-ink-700 font-medium">{purchase.currency}</span>
                </div>
                <div className="px-4 py-3">
                  <span className="text-xs font-semibold text-ink-400 block mb-1">Açıklama</span>
                  <p className="text-sm text-ink-600">{purchase.notes || <span className="text-ink-300 italic">—</span>}</p>
                </div>
              </div>
            </div>

            {/* Tedarikçinin güncel bakiyesi (ödemeler cariye işlenir) */}
            {bal != null && (
              <div className="bg-white rounded-xl shadow-card p-4 border border-ink-200/80" data-testid="purchase-supplier-balance">
                <p className="text-xs font-bold text-ink-500 uppercase tracking-wide mb-2">Tedarikçinin güncel bakiyesi</p>
                <p className={`text-xl font-bold ${bal > 0.005 ? 'text-red-600' : bal < -0.005 ? 'text-emerald-600' : 'text-ink-700'}`}>
                  {fmt(Math.abs(bal))} {purchase.supplier?.currency ?? purchase.currency}
                  <span className="ml-2 text-xs font-medium">{bal > 0.005 ? 'borcumuz' : bal < -0.005 ? 'alacağımız' : 'kapalı'}</span>
                </p>
                <p className="text-xs text-ink-400 mt-1">Ödemeler alışa değil tedarikçinin cari hesabına işlenir.</p>
                {purchase.supplierId && <Link href={`/suppliers/${purchase.supplierId}`} className="text-xs text-brand-700 hover:underline">Cari hesaba git →</Link>}
              </div>
            )}

            {/* Supplier contact */}
            {(purchase.supplier?.phone || purchase.supplier?.email) && (
              <div className="bg-white rounded-xl shadow-card p-4 space-y-1 text-sm border border-ink-200/80">
                {purchase.supplier?.phone && (
                  <div className="flex gap-2"><span className="text-ink-400 w-16">Telefon</span><span className="text-ink-700">{purchase.supplier.phone}</span></div>
                )}
                {purchase.supplier?.email && (
                  <div className="flex gap-2"><span className="text-ink-400 w-16">E-posta</span><span className="text-ink-700">{purchase.supplier.email}</span></div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Details */}
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80 order-first lg:order-none" data-testid="purchase-details">
            {/* Header */}
            <div className="bg-emerald-600 px-5 py-3">
              <h2 className="text-white font-bold text-sm uppercase tracking-wide">Ürün / Hizmetler</h2>
            </div>

            {/* Items table */}
            {purchase.incomingDocument && (
              <EInvoiceLines purchase={purchase} purchaseMaterials={purchaseMaterials} onSaved={() => { load(); loadPurchaseMaterials(); }} />
            )}
            {showStockLines && purchase.incomingDocument && (
              <h3 className="px-4 pt-4 pb-2 text-sm font-semibold text-ink-700 border-t border-ink-100" data-testid="purchase-stock-lines">Stoğa işlenen kalemler</h3>
            )}
            {!showStockLines ? null : purchaseMaterials.length === 0 ? (
              <div className="text-center py-12 text-ink-500 text-sm">Bu alışta kalem yok. Eklemek için Diğer → Düzenle&apos;yi kullanın.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs font-semibold text-ink-500 bg-ink-50 border-b">
                      <th className="px-4 py-3 text-center w-8">#</th>
                      <th className="px-4 py-3 text-left">Açıklama</th>
                      <th className="px-4 py-3 text-left">Hedef</th>
                      <th className="px-4 py-3 text-right">Miktar</th>
                      <th className="px-4 py-3 text-right">Fiyat</th>
                      <th className="px-4 py-3 text-right">Tutar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {purchaseMaterials.map((pm: any, idx: number) => {
                      const shown = shownLine({ quantity: pm.kgAmount ?? 0, unitPrice: pm.pricePerKg ?? 0, unit: purchaseLineUnit(pm), entered: pm.entered });
                      const tutar = shown.quantity * shown.unitPrice;
                      return (
                        <tr key={pm.id} className="hover:bg-ink-50/50">
                          <td className="px-4 py-3 text-center text-xs text-ink-400">{idx + 1}</td>
                          <td className="px-4 py-3">
                            {pm.material ? (
                              <p className="font-medium text-ink-700">{pm.material.name}</p>
                            ) : pm.product ? (
                              <div>
                                <p className="font-medium text-ink-700">{pm.product.name}</p>
                                {pm.product.code && <p className="text-xs font-mono text-ink-400">[{pm.product.code}]</p>}
                              </div>
                            ) : <span className="text-ink-300">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            {pm.subcontractor ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-medium">
                                <Factory className="w-2.5 h-2.5" />
                                {pm.subcontractor.name}
                              </span>
                            ) : (
                              <span className="text-xs text-ink-400">{purchase.warehouse?.name ?? 'Ana Depo'}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <p className="font-semibold text-ink-700">{shown.quantity.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shown.unit}</p>
                            {pm.entered && <p className="text-xs text-ink-500">{baseNote({ quantity: pm.kgAmount, entered: pm.entered }, purchaseLineUnit(pm))}</p>}
                            {pm.sizes && <p className="text-xs text-ink-500">{proformaSizes(pm.sizes)}</p>}
                            <p className="text-xs text-ink-400">
                              Stok: {(pm.material?.stock ?? pm.product?.stock ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {purchaseLineUnit(pm)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right text-ink-600">
                            {shown.unitPrice ? shown.unitPrice.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : <span className="text-ink-300">—</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-ink-700">
                            {tutar > 0 ? tutar.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : <span className="text-ink-300">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}


            {/* Totals summary */}
            <div className="px-5 py-4 border-t border-ink-100 bg-ink-50/60">
              <div className="max-w-xs ml-auto space-y-2 text-sm">
                {purchaseMaterials.length > 0 && <div className="flex justify-between text-ink-600">
                  <span>Toplam Miktar</span>
                  <span className="font-medium">{totalKg.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {totalUnit}</span>
                </div>}
                {Number(purchase.vatRate) > 0 && (<>
                  <div className="flex justify-between text-ink-600">
                    <span>Ara Toplam (KDV hariç)</span>
                    <span className="font-medium">{fmt(purchase.total / (1 + purchase.vatRate / 100))} {purchase.currency}</span>
                  </div>
                  <div className="flex justify-between text-ink-600" data-testid="purchase-vat">
                    <span>KDV (%{purchase.vatRate})</span>
                    <span className="font-medium">{fmt(purchase.total - purchase.total / (1 + purchase.vatRate / 100))} {purchase.currency}</span>
                  </div>
                </>)}
                <div className="flex justify-between text-ink-600">
                  <span>{Number(purchase.vatRate) > 0 ? 'Genel Toplam (KDV dahil)' : 'Brüt Toplam'}</span>
                  <span className="font-medium">{fmt(purchase.total)} {purchase.currency}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Emin misiniz?</h3>
                <p className="text-sm text-ink-600 whitespace-pre-line">{confirmModal.message}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal(null)} className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">Vazgeç</button>
              <button onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }} className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium" data-testid="confirm-yes">Sil</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
