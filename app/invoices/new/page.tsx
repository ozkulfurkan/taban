'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import DocumentEditor, { type DocHeader } from '@/app/components/document-editor';
import { useEInvoiceChoice } from '@/app/invoices/einvoice-option';
import { useLanguage } from '@/lib/i18n/language-context';
import { toPriceInput } from '@/lib/price-input';
import { type DocLine, emptyLine, invoiceItemsPayload, lineFromInvoiceItem } from '@/lib/document-lines';
import { saveInvoice, saveProforma } from '@/lib/document-submit';
import { ProformaFields, ProformaNote, useProformaForm } from '@/app/invoices/proforma/fields';
import SavedStrip from '@/app/components/saved-strip';
import { CashCollectionFields, useCashCollection } from '@/app/invoices/cash-collection';
import { fmtMoney } from '@/app/components/document-editor/shared';
import type { ShareDoc } from '@/app/components/share-doc';
import { docText, pdfName } from '@/lib/doc-share-text';
import { FileText } from '@/app/components/icons';
import { copyInvoiceItems, copyNotice } from '@/lib/invoice-copy';

// Yeni satış: ortak belge ekranı. Sipariş ya da portal "Satışa Çevir" ile
// gelindiğinde kalem otomatik doldurulur.
// "Kaydet ve yeni": ekran boş açılır; tahsilat yöntemi ve hesabı kalır.
export default function NewInvoicePage() {
  const cash = useCashCollection();
  const [round, setRound] = useState(0);
  const [last, setLast] = useState<Saved | null>(null);
  return <NewInvoice key={round} cash={cash} last={last} onNext={s => { cash.reset(); setLast(s); setRound(r => r + 1); window.scrollTo({ top: 0 }); }} />;
}

type Saved = { id: string; text: string; share: ShareDoc };

function NewInvoice({ cash, last, onNext }: { cash: ReturnType<typeof useCashCollection>; last: Saved | null; onNext: (s: Saved) => void }) {
  const { t } = useLanguage();
  const [showLast, setShowLast] = useState(true);
  const searchParams = useSearchParams();
  const customerId = searchParams?.get('customerId') ?? '';
  const prefillProductId = searchParams?.get('productId') ?? '';
  const prefillQuantity = searchParams?.get('quantity') ?? '';
  const orderId = searchParams?.get('orderId') ?? '';
  const [order, setOrder] = useState<any>(null);
  // Satış kopyalama: ?copyFrom=<satış> (aynı cari) ya da &customerId=<başka müşteri>
  const copyFrom = searchParams?.get('copyFrom') ?? '';
  // Maliyet hesabından proforma: ?proforma=1&calcId=<hesap>
  const calcId = searchParams?.get('calcId') ?? '';
  const [calc, setCalc] = useState<any>(null);
  useEffect(() => {
    if (!calcId) return;
    fetch(`/api/calculations/${calcId}`).then(r => r.json()).then(d => setCalc(d?.id ? d : { error: true })).catch(() => setCalc({ error: true }));
  }, [calcId]);
  const [copy, setCopy] = useState<{ lines: DocLine[]; header: Partial<DocHeader>; notice?: string; no: string } | null>(null);
  const [copyError, setCopyError] = useState('');

  // Satış mı proforma mı: ?proforma=1 proforma açar. ?proformaId=<id>: proformayı satışa çevirme (dolu satış ekranı)
  const proformaId = searchParams?.get('proformaId') ?? '';
  const [asProforma, setAsProforma] = useState(searchParams?.get('proforma') === '1' && !proformaId && !orderId);
  const pf = useProformaForm();
  const [source, setSource] = useState<any>(null);
  useEffect(() => {
    if (!proformaId) return;
    fetch(`/api/proformas/${proformaId}`).then(r => r.json()).then(d => setSource(d?.id ? d : { error: d?.error || 'Proforma bulunamadı' }))
      .catch(() => setSource({ error: 'Proforma yüklenemedi' }));
  }, [proformaId]);

  useEffect(() => {
    if (!copyFrom) return;
    (async () => {
      const src = await fetch(`/api/invoices/${copyFrom}`).then(r => r.json()).catch(() => null);
      if (!src?.id || src.isReturn) { setCopyError('Kopyalanacak satış bulunamadı.'); return; }
      const targetId = customerId || src.customerId;
      const [target, prices, company] = await Promise.all([
        targetId === src.customerId ? Promise.resolve({ currency: src.currency }) : fetch(`/api/customers/${targetId}`).then(r => r.json()).catch(() => null),
        fetch(`/api/customers/${targetId}/prices`).then(r => r.json()).catch(() => []),
        fetch('/api/company').then(r => r.json()).catch(() => null),
      ]);
      const to = target?.currency || src.currency || 'TRY';
      const from = src.currency || 'TRY';
      const special: Record<string, { unitPrice: number; currency: string }> = {};
      if (Array.isArray(prices)) for (const p of prices) special[p.productId] = { unitPrice: p.unitPrice, currency: p.currency };
      const r = copyInvoiceItems(src.items ?? [], { from, to, rates: { usd: Number(company?.usdToTry) || null, eur: Number(company?.eurToTry) || null }, special });
      setCopy({
        no: src.invoiceNo ?? '',
        lines: r.items.map(i => emptyLine({
          itemType: i.productId ? 'product' : 'free', productId: i.productId ?? undefined, description: i.description,
          quantity: toPriceInput(i.quantity), unitPrice: i.unitPrice == null ? '' : toPriceInput(i.unitPrice),
          discount: toPriceInput(i.discount), notes: i.notes, partVariantsData: i.partVariantsData as any, sizes: i.sizes,
        })),
        header: { ...(customerId ? {} : { partyId: src.customerId }), vatRate: String(src.vatRate ?? 0), notes: src.notes ?? '', currency: to },
        notice: copyNotice(r, from, to),
      });
    })();
  }, [copyFrom, customerId]);

  useEffect(() => {
    if (!orderId) return;
    fetch(`/api/orders/${orderId}`).then(r => r.json()).then(o => { if (o?.id) setOrder(o); }).catch(() => {});
  }, [orderId]);

  const prefillLines = useCallback((products: any[]): DocLine[] => {
    // Fiyat müşterinin para biriminde: özel fiyat → liste fiyatı (kurla çevrilmiş); bulunamazsa boş, elle girilir
    const priceOf = (productId?: string | null) => {
      const v = productId ? order?.prices?.[productId]?.unitPrice : undefined;
      return typeof v === 'number' && v > 0 ? toPriceInput(Math.round(v * 100) / 100) : '';
    };
    // Paket sipariş: her kalem kendi ürünü ve miktarıyla ayrı satır (renk açıklamaya eklenir)
    // Sevkiyat yapıldıysa fatura sevk edilen gerçek miktarlarla (ör. 500 kg sipariş → 490 kg sevk)
    const shipped: any[] | null = Array.isArray(order?.shipment?.items) ? order.shipment.items : null;
    const shippedQty = (index: number, fallback: number) => {
      const s = shipped?.find(x => x.index === index);
      return s ? Number(s.shipped) : fallback;
    };
    // Asorti: sevkiyatta gönderilen numaralar, yoksa siparişin numara dağılımı (sunucu toplam tutmazsa saklamaz)
    const sizesOf = (index: number, dist: unknown) => {
      const s = shipped?.find(x => x.index === index);
      const z = s ? s.sentSizes : dist;
      return z && typeof z === 'object' && !Array.isArray(z) && Object.keys(z).length ? (z as Record<string, number>) : undefined;
    };
    if (Array.isArray(order?.orderItems) && order.orderItems.length) {
      return (order.orderItems as any[]).map((item, index) => ({ item, index, qty: shippedQty(index, item.totalQuantity) })).filter(x => x.qty > 0).map(({ item, index, qty }) => {
        const p = item.productId ? products.find(x => x.id === item.productId) : undefined;
        const name = [item.productCode, item.productName || p?.name].filter(Boolean).join(' ') || 'Ürün';
        return emptyLine({
          itemType: p ? 'product' : 'free', productId: p?.id,
          description: item.color ? `${name} — ${item.color}` : name,
          quantity: String(qty),
          unitPrice: priceOf(p?.id),
          sizes: sizesOf(index, item.sizeDistribution),
        });
      });
    }
    if (order?.productId) {
      const p = products.find(x => x.id === order.productId);
      return [emptyLine({
        itemType: 'product', productId: order.productId,
        description: [order.productCode || p?.name || '', order.color].filter(Boolean).join(' — '),
        quantity: String(shippedQty(0, order.totalQuantity) || 1),
        unitPrice: priceOf(order.productId),
        partVariantsData: Array.isArray(order.partVariantsData) && order.partVariantsData.length ? order.partVariantsData : undefined,
        sizes: sizesOf(0, order.sizeDistribution),
      })];
    }
    if (prefillProductId) {
      const p = products.find(x => x.id === prefillProductId);
      if (p) return [emptyLine({ itemType: 'product', productId: p.id, description: p.name, quantity: prefillQuantity || '1', unitPrice: toPriceInput(p.unitPrice) })];
    }
    return [];
  }, [order, prefillProductId, prefillQuantity]);

  const setPfHead = pf.setHead, setCashCurrency = cash.setCurrency;
  const partyRef = useRef<any>(null);
  const onHead = useCallback((party: any | null, date: string) => { partyRef.current = party; setPfHead(party, date); setCashCurrency(party?.currency ?? ''); }, [setPfHead, setCashCurrency]);
  const ei = useEInvoiceChoice(false);
  const onSubmit = async (h: DocHeader, lines: DocLine[], _totals: unknown, andNew: boolean) => {
    if (asProforma) {
      const p = await saveProforma('POST', '/api/proformas', h, invoiceItemsPayload(lines), pf.payload());
      return p.ok ? { ok: true as const, redirect: `/invoices/proforma/${p.id}?yeni=1` } : p;
    }
    const r = await saveInvoice('POST', '/api/invoices', h, invoiceItemsPayload(lines), { isReturn: false, collection: cash.payload(), ...(proformaId ? { proformaId } : {}) });
    if (!r.ok) return r;
    if (orderId) {
      await fetch(`/api/orders/${orderId}/mark-converted`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId: r.id }),
      }).catch(() => {});
    }
    if (andNew) {
      onNext({ id: r.id, text: [r.invoiceNo, `${fmtMoney(r.total ?? 0)} ${r.currency ?? h.currency}`, cash.on ? 'ödemesi alındı' : ''].filter(Boolean).join(' · '),
        share: { pdfUrl: `/api/invoices/${r.id}/pdf`, fileName: pdfName(r.invoiceNo), phone: partyRef.current?.phone, text: docText({ name: partyRef.current?.name, what: 'satış belgeniz', no: r.invoiceNo, total: r.total ?? 0, currency: r.currency ?? h.currency }) } });
      return { ok: true as const, redirect: null };
    }
    return { ok: true as const, redirect: ei.redirectFor(r.id) };
  };

  if (proformaId && !source) return <AppShell><div className="py-16 text-center text-ink-400 text-sm">Proforma yükleniyor…</div></AppShell>;
  if (source && (source.error || source.invoiceId)) {
    return <AppShell><div className="max-w-xl mx-auto py-16 text-center space-y-2" data-testid="proforma-blocked">
      <p className="font-semibold text-ink-800">{source.error || `${source.no} zaten satışa çevrildi.`}</p>
      {source.invoice && <Link href={`/invoices/${source.invoice.id}`} className="text-sm text-brand-700 hover:underline">{source.invoice.invoiceNo} satışını aç</Link>}
    </div></AppShell>;
  }
  if (copyFrom && !copy) return <AppShell><div className="py-16 text-center text-ink-400 text-sm" data-testid="copy-loading">{copyError || 'Satış kopyalanıyor…'}</div></AppShell>;

  if (calcId && !calc) return <AppShell><div className="py-16 text-center text-ink-400 text-sm">Hesap yükleniyor…</div></AppShell>;

  // Siparişten gelindiyse sipariş yüklenince açılır (irsaliye no ve sevk tarihi sevkiyattan gelir)
  if (orderId && !order) return <AppShell><div className="py-16 text-center text-ink-400 text-sm">Sipariş yükleniyor…</div></AppShell>;
  // Sevk fişiyle hesaba işlenmiş siparişten ikinci satış açılmasın
  if (order && (order.shipments ?? []).some((x: any) => x.invoiceId)) {
    return <AppShell><div className="max-w-xl mx-auto py-16 text-center space-y-2" data-testid="convert-blocked">
      <p className="font-semibold text-ink-800">Bu sipariş sevk fişiyle cari hesaba işlendi.</p>
      <p className="text-sm text-ink-500">Aynı malı ikinci kez borç yazmamak için sipariş ayrıca satışa çevrilemez. Fişi Sevkiyat ekranından görebilirsiniz.</p>
    </div></AppShell>;
  }
  const shipmentHeader = order?.shipment ? {
    irsaliyeNo: order.shipment.deliveryNoteNo ?? '',
    sevkTarihi: order.shipment.shipmentDate ? new Date(order.shipment.shipmentDate).toISOString().split('T')[0] : undefined,
  } : undefined;
  const sourceHeader: Partial<DocHeader> | undefined = source ? { partyId: source.customerId, currency: source.currency, vatRate: String(source.vatRate ?? 0), notes: source.notes ?? '' } : undefined;

  return (
    <AppShell>
      {last && showLast && (
        <div className="mb-4">
          <SavedStrip testId="sale-next-saved" title="Satış kaydedildi." detail={last.text} onClose={() => setShowLast(false)} share={last.share}
            onPrint={() => { window.open(`/api/invoices/${last.id}/pdf`, '_blank', 'noopener'); }} actions={[
            { label: 'Satışı aç', icon: <FileText className="w-4 h-4" />, href: `/invoices/${last.id}`, testId: 'sale-next-open' },
          ]} />
        </div>
      )}
      <DocumentEditor
        initialHeader={sourceHeader ?? (copy ? copy.header : shipmentHeader ? Object.fromEntries(Object.entries(shipmentHeader).filter(([, v]) => v !== undefined)) as any : undefined)}
        initialLines={source ? (source.items ?? []).map(lineFromInvoiceItem) : calc?.id ? [emptyLine({ description: calc.name, unitPrice: toPriceInput(Math.round((calc.sellingPrice ?? 0) * 10000) / 10000) })] : copy?.lines}
        notice={source ? `${source.no} proformasından geldi. Miktar ve fiyatları değiştirebilirsiniz; kaydedince satış oluşur, bakiyeye ve stoğa yansır.` : copy ? [`${copy.no || 'Satış'} kopyalandı: tarih bugün, belge numarası yeni verilir.`, copy.notice].filter(Boolean).join(' ') : calc?.id ? `Birim fiyat "${calc.name}" hesabından geldi (${calc.currency || 'USD'}). Müşterinin para birimi farklıysa fiyatı düzeltin.` : undefined}
        kind="sale" mode="new"
        title={asProforma ? 'Yeni Proforma' : source ? 'Proformayı Satışa Çevir' : t('newInvoice', 'title')}
        saveLabel={asProforma ? 'Proformayı Kaydet' : t('newInvoice', 'save')}
        lockedPartyId={source?.customerId || customerId || undefined}
        proforma={asProforma}
        onHeadChange={onHead}
        top={orderId || source ? undefined : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="radiogroup" aria-label="Belge türü" className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5">
              {([[false, 'Satış'], [true, 'Proforma']] as const).map(([v, l]) => (
                <button key={l} type="button" role="radio" aria-checked={asProforma === v} onClick={() => setAsProforma(v)} data-testid={v ? 'mode-proforma' : 'mode-sale'}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${asProforma === v ? 'bg-brand-700 text-white' : 'text-ink-600 hover:bg-ink-50'}`}>{l}</button>
              ))}
            </div>
            {asProforma && <ProformaNote />}
          </div>
        )}
        extra={asProforma ? <ProformaFields form={pf} /> : undefined}
        belowTotals={asProforma ? undefined : <CashCollectionFields form={cash} />}
        saveAndNew={!asProforma && !orderId && !source && !copyFrom && !prefillProductId}
        prefillLines={orderId || prefillProductId ? prefillLines : undefined}
        infoRows={order?.orderNo ? [{ label: 'Sipariş No', value: order.orderNo }] : source ? [{ label: 'Proforma No', value: source.no }] : []}
        confirmStock={!asProforma}
        onSubmit={onSubmit}
      />
    </AppShell>
  );
}
