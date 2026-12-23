'use client';

import { useDepots, withCurrent, type Depot } from '@/app/components/depot-select';
import { needsRecipe } from '@/lib/product-options';
import { isPairUnit } from '@/lib/order-units';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Pencil, Trash2, AlertTriangle, X, ChevronDown, Info } from '@/app/components/icons';
import { matchesText } from '@/lib/search';
import { fmtQty } from '@/lib/stock-display';
import { fromPriceInput, toPriceInput, normalizePriceInput, blockDot } from '@/lib/price-input';
import { CURRENCIES } from '@/lib/money';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { type DocKind, type DocLine, docTotals, emptyLine, lineBaseQty, lineNet, lineProblem, isPurchaseKind } from '@/lib/document-lines';
import StickySaveBar from '@/app/components/sticky-save-bar';
import BackLink from '@/app/components/back-link';
import LineModal from './line-modal';
import QuickAddModal from './quick-add-modal';
import StockConfirm, { stockImpact, type Deduction, type Shortage } from './stock-confirm';
import { ACCENTS, type Accent, useDocText, fmtMoney } from './shared';
import { materialUnit } from '@/lib/material-units';
import { sumSizes } from '@/lib/sizes';
import { baseNote } from '@/lib/pack';
import { proformaSizes } from '@/lib/proforma';
import { recentFirst } from '@/lib/recent-products';
import { riskStatus } from '@/lib/money';
import { RiskBanner, lastBoughtNote, useCustomerRisk, useRecentProducts } from '@/app/components/customer-insights';
import { useSession } from 'next-auth/react';
import { buysProducts, companyProfile } from '@/lib/company-profile';

export interface DocHeader {
  partyId: string;
  invoiceNo: string;
  date: string;
  time: string;
  dueDate: string;
  irsaliyeNo: string;
  sevkTarihi: string;
  currency: string;
  vatRate: string;
  notes: string;
  subcontractorId: string;
  /** Depo; boş: Ana Depo */
  warehouseId: string;
}

export type DocTotals = ReturnType<typeof docTotals>;
/** redirect yoksa ekranı açan sayfa kendisi yeniler ("Kaydet ve yeni") */
export type SubmitResult = { ok: true; redirect: string | null } | { ok: false; error: string };

const VAT_RATES = ['0', '1', '8', '10', '18', '20'];
const ACCENT_BY_KIND: Record<DocKind, Accent> = { sale: 'blue', return: 'red', purchase: 'indigo', purchaseReturn: 'amber' };

function today() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

const asList = (d: any): any[] => (Array.isArray(d) ? d : d?.customers ?? d?.suppliers ?? d?.items ?? []);

// Satış, iade ve alış belgelerinin (yeni ve düzenleme) ortak ekranı.
export default function DocumentEditor({
  kind, mode, title, saveLabel, lockedPartyId, initialHeader, initialLines, prefillLines,
  infoRows = [], notice, minLines = 1, confirmStock = false, onSubmit, extra, taxAdjust, proforma = false, top, onHeadChange, saveAndNew = false, belowTotals, dateLabel, depot,
}: {
  /** Düzenlenen belgenin deposu (kapatılmış olsa da seçenekte kalır) */
  depot?: Depot | null;
  kind: DocKind;
  mode: 'new' | 'edit';
  title: string;
  saveLabel: string;
  lockedPartyId?: string;
  initialHeader?: Partial<DocHeader>;
  initialLines?: DocLine[];
  // Ürün listesi yüklenince eklenecek satırlar (sipariş/portal "Satışa Çevir")
  prefillLines?: (products: any[]) => DocLine[];
  infoRows?: { label: string; value: string }[];
  notice?: string;
  minLines?: number;
  confirmStock?: boolean;
  /** Belge bilgilerinin altında ek alan (ör. e-belge gönderim seçeneği) */
  extra?: React.ReactNode;
  /** e-Fatura türü (G-33): istisnada KDV %0, tevkifatta ödenecek tutar (gösterim; kesin tutar sunucuda) */
  taxAdjust?: { zeroVat: boolean; withholdingRate: number | null; vatNotCollected?: boolean };
  /** Proforma: numara otomatik; vade, irsaliye ve risk uyarısı gösterilmez (bakiyeye ve stoğa yansımaz) */
  proforma?: boolean;
  /** Tarih alanının adı (ör. "İlk satış") */
  dateLabel?: string;
  /** Başlığın altında (ör. Satış / Proforma seçimi) */
  top?: React.ReactNode;
  /** Seçili cari ve belge günü değişince (ekteki alanların varsayılanları için) */
  onHeadChange?: (party: any | null, date: string) => void;
  /** Toplamın hemen altında (ör. peşin tahsilat) */
  belowTotals?: React.ReactNode;
  /** "Kaydet ve yeni" düğmesi: onSubmit'e andNew=true gelir */
  saveAndNew?: boolean;
  onSubmit: (header: DocHeader, lines: DocLine[], totals: DocTotals, andNew: boolean) => Promise<SubmitResult>;
}) {
  const router = useRouter();
  const tx = useDocText();
  const accent = ACCENT_BY_KIND[kind];
  const a = ACCENTS[accent];
  const isPurchase = isPurchaseKind(kind);

  const [header, setHeader] = useState<DocHeader>(() => {
    const t = today();
    return {
      partyId: lockedPartyId ?? '', invoiceNo: '', date: t.date, time: t.time, dueDate: '', irsaliyeNo: '',
      sevkTarihi: isPurchaseKind(kind) ? '' : t.date, currency: 'TRY', vatRate: '0', notes: '', subcontractorId: '', warehouseId: '',
      ...initialHeader,
    };
  });
  const [lines, setLines] = useState<DocLine[]>(initialLines ?? []);
  const [touched, setTouched] = useState(false);
  const [parties, setParties] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const { data: session } = useSession() || {};
  // Miktarın yanında yazılan birim; çift yazılmaz (bugünkü görünüm)
  const unitOf = (l: DocLine) => {
    if (l.pack) return l.pack.unit;
    if (l.itemType === 'material') return materialUnit(materials.find(m => m.id === l.materialId));
    const u = l.productId ? products.find(p => p.id === l.productId)?.unit : null;
    return isPairUnit(u) ? '' : u;
  };
  // Al-sat firması alışta ürün girer; hammadde seçeneği yalnız eskiden kalan hammaddesi varsa görünür
  const materialLines = isPurchase && (!buysProducts((session?.user as any)?.companyType) || materials.length > 0);
  const depots = withCurrent(useDepots(!proforma), depot);
  const [subcontractors, setSubcontractors] = useState<any[]>([]);
  const [customerPrices, setCustomerPrices] = useState<Record<string, { unitPrice: number; currency: string }>>({});
  // Yeni firma tiplerinde alışta son alış fiyatı önerilir (satış fiyatı alış maliyeti sayılmaz)
  const buyPrices = isPurchase && companyProfile((session?.user as any)?.companyType).productOptions;
  const [lastPrices, setLastPrices] = useState<Record<string, { unitPrice: number; currency: string }>>({});
  useEffect(() => {
    if (!buyPrices) return;
    fetch('/api/purchases/last-prices').then(r => r.json()).then((d: any) => {
      if (Array.isArray(d)) setLastPrices(Object.fromEntries(d.map(p => [p.productId, p])));
    }).catch(() => {});
  }, [buyPrices]);
  const [lineModal, setLineModal] = useState<{ line: DocLine; index: number | null } | null>(null);
  const [quickAdd, setQuickAdd] = useState(false);
  const [stock, setStock] = useState<{ deductions: Deduction[]; shortages: Shortage[] } | null>(null);
  const [search, setSearch] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [errors, setErrors] = useState<{ party?: string; lines?: string }>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(() => {
    // Kapalı başlar; açan kullanıcıda ve düzenlemede açık kalır
    if (mode === 'edit') return true;
    try { return localStorage.getItem('doc_editor_advanced') === 'true'; } catch { return false; }
  });
  const prefilled = useRef(false);
  // Firma ayarları: yeni belgede varsayılan KDV oranı; kur girilmemişse (1) dövizli belgede uyarı
  const [rates, setRates] = useState<{ usdToTry: number; eurToTry: number } | null>(null);
  const [deductAtSale, setDeductAtSale] = useState(true);
  const [rateAck, setRateAck] = useState(false);
  const vatTouched = useRef(false); // kullanıcı KDV seçtiyse geç gelen firma oranı onu ezmesin
  useEffect(() => {
    fetch('/api/company').then(r => r.json()).then(c => {
      if (!c || c.error) return;
      setDeductAtSale(c.materialDeduction !== 'PRODUCTION');
      setRates({ usdToTry: Number(c.usdToTry) || 1, eurToTry: Number(c.eurToTry) || 1 });
      if (mode === 'new' && initialHeader?.vatRate === undefined && c.vatRate != null && !vatTouched.current) setHeader(h => ({ ...h, vatRate: String(c.vatRate) }));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rateMissing = !!rates && ((header.currency === 'USD' && rates.usdToTry <= 1) || (header.currency === 'EUR' && rates.eurToTry <= 1));
  const initialPartyId = initialHeader?.partyId;

  // Listeler
  useEffect(() => {
    const partyUrl = isPurchase ? '/api/suppliers' : '/api/customers';
    fetch(partyUrl).then(r => r.json()).then(async d => {
      const list = asList(d);
      // Liste sayfalı olabilir: kilitli ya da düzenlenen belgenin carisi listede yoksa ayrıca getir
      const needed = lockedPartyId || initialPartyId;
      if (needed && !list.some(p => p.id === needed)) {
        const one = await fetch(`${partyUrl}/${needed}`).then(r => r.json()).catch(() => null);
        if (one?.id) list.unshift({ id: one.id, name: one.name, currency: one.currency, isForeign: one.isForeign });
      }
      setParties(list);
    }).catch(() => {});
    fetch('/api/products').then(r => r.json()).then(d => setProducts(asList(d))).catch(() => {});
    fetch('/api/materials').then(r => r.json()).then(d => setMaterials(asList(d))).catch(() => {});
    if (isPurchase) fetch('/api/subcontractors').then(r => r.json()).then(d => setSubcontractors(asList(d))).catch(() => {});
  }, [isPurchase, lockedPartyId, initialPartyId]);

  useEffect(() => {
    if (prefilled.current || !prefillLines || products.length === 0) return;
    const extra = prefillLines(products);
    if (extra.length) { setLines(p => (p.length ? p : extra)); prefilled.current = true; }
  }, [products, prefillLines]);

  const party = parties.find(p => p.id === header.partyId);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onHeadChange?.(party ?? null, header.date); }, [party, header.date]);

  // Cari seçilince para birimi carininkine kilitlenir; satışta müşteriye özel fiyatlar gelir
  useEffect(() => {
    if (party?.currency && mode === 'new') setHeader(h => ({ ...h, currency: party.currency }));
    if (!isPurchase && header.partyId) {
      fetch(`/api/customers/${header.partyId}/prices`).then(r => r.json()).then((d: any[]) => {
        const map: Record<string, { unitPrice: number; currency: string }> = {};
        if (Array.isArray(d)) for (const p of d) map[p.productId] = { unitPrice: p.unitPrice, currency: p.currency };
        setCustomerPrices(map);
      }).catch(() => setCustomerPrices({}));
    }
  }, [header.partyId, party?.currency, isPurchase, mode]);

  const setField = (k: keyof DocHeader, v: string) => {
    if (k === 'vatRate') vatTouched.current = true;
    setHeader(h => ({ ...h, [k]: v }));
    setTouched(true);
  };

  // Alışta da KDV seçilir (test raporu H-7); kalemler KDV hariç, toplam KDV dahil
  const vatRate = taxAdjust?.zeroVat ? 0 : parseFloat(header.vatRate) || 0;
  const whRate = taxAdjust?.withholdingRate ?? null;
  const notCollected = !!taxAdjust?.vatNotCollected;
  const totals = useMemo(() => {
    const t = docTotals(lines, vatRate);
    const withheld = whRate ? Math.round(t.vatAmount * whRate / 10 * 100) / 100 : 0;
    // İhraç kayıtlı: KDV gösterilir, ödenecek = KDV hariç
    const payable = notCollected ? t.subtotal : Math.round((t.total - withheld) * 100) / 100;
    return { ...t, withheld, payable };
  }, [lines, vatRate, whRate, notCollected]);
  const showPayable = totals.withheld > 0 || notCollected;

  const { guard } = useLeaveGuard(!saving && (touched || (mode === 'new' && lines.length > 0)));

  // Satışta: müşterinin son aldığı ürünler aramada öne alınır; risk limiti uyarısı (engellemez)
  const isSale = kind === 'sale';
  const recent = useRecentProducts(isSale ? header.partyId : null);
  const recentMap = useMemo(() => new Map(recent.map(r => [r.productId, r])), [recent]);
  const risk = useCustomerRisk(isSale && !proforma ? header.partyId : null);
  // Düzenlemede belge zaten bakiyede; yalnız yeni satışın tutarı riske eklenir (cari dövizinde)
  const riskExtra = isSale && mode === 'new' && risk && header.currency === risk.currency ? totals.total : 0;
  const riskOver = !!risk?.limit && riskStatus(risk.limit, risk.risk, riskExtra).level === 'over';
  const [riskAck, setRiskAck] = useState(false);
  useEffect(() => { setRiskAck(false); }, [header.partyId]);

  // Arama: satışta ürünler, alışta hammadde + ürün. Satışta arama boşken son aldıkları listelenir.
  const results = useMemo(() => {
    const q = search.trim();
    if (q.length < 2) {
      if (!isSale || q.length > 0 || !recent.length) return [];
      const byId = new Map(products.map(p => [p.id, p]));
      return recent.map(r => byId.get(r.productId)).filter(Boolean).slice(0, 8).map(ref => ({ type: 'product' as const, ref }));
    }
    const hit = (x: any) => matchesText(x.name, q) || (x.code && matchesText(x.code, q)) || (x.barcode && String(x.barcode) === q);
    const list: Array<{ type: 'product' | 'material'; ref: any }> = [];
    if (isPurchase) for (const m of materials) if (hit(m)) list.push({ type: 'material', ref: m });
    for (const p of products) if (hit(p)) list.push({ type: 'product', ref: p });
    return (isSale ? recentFirst(list, recent, r => (r.type === 'product' ? r.ref.id : '')) : list).slice(0, 30);
  }, [search, products, materials, isPurchase, isSale, recent]);
  const showRecentHead = isSale && search.trim().length === 0 && results.length > 0;

  useEffect(() => { setHighlight(-1); }, [search]);

  const priceOf = (type: 'product' | 'material', ref: any) => {
    if (type === 'material') return ref.currency && ref.currency !== header.currency ? '' : toPriceInput(ref.pricePerKg ?? '');
    if (buyPrices) {
      const last = lastPrices[ref.id];
      return last && last.currency === header.currency ? toPriceInput(last.unitPrice) : '';
    }
    const special = !isPurchase ? customerPrices[ref.id] : undefined;
    if (special) return toPriceInput(special.unitPrice);
    return ref.currency && ref.currency !== header.currency ? '' : toPriceInput(ref.unitPrice ?? '');
  };

  const openFromCatalog = (type: 'product' | 'material', ref: any, price = priceOf(type, ref)) => {
    setSearch('');
    setShowResults(false);
    const line = emptyLine({
      itemType: type,
      productId: type === 'product' ? ref.id : undefined,
      materialId: type === 'material' ? ref.id : undefined,
      description: ref.name,
      unitPrice: price,
    });
    // B-7: fiyatı bilinen kalem doğrudan satıra eklenir (miktar ve fiyat satırda düzenlenir);
    // fiyatı yoksa (farklı para birimi / fiyatsız) ayrıntı penceresi açılır
    if (line.unitPrice) {
      setLines(prev => [...prev, line]);
      setErrors(e => ({ ...e, lines: undefined }));
      setTouched(true);
    } else setLineModal({ index: null, line });
  };

  // Satırda doğrudan düzenleme (miktar, birim fiyat)
  const updateLine = (i: number, field: 'quantity' | 'unitPrice', value: string) => {
    setLines(prev => prev.map((l, idx) => (idx === i ? { ...l, [field]: normalizePriceInput(value) } : l)));
    setTouched(true);
  };

  const openManual = () => setLineModal({ index: null, line: emptyLine({ itemType: isPurchase ? (materialLines ? 'material' : 'product') : 'free' }) });

  const confirmLine = (line: DocLine) => {
    setLines(prev => (lineModal?.index == null ? [...prev, line] : prev.map((l, i) => (i === lineModal.index ? line : l))));
    setErrors(e => ({ ...e, lines: undefined }));
    setTouched(true);
    setLineModal(null);
  };

  const removeLine = (i: number) => { setLines(prev => prev.filter((_, idx) => idx !== i)); setTouched(true); };

  // Kayıt sürerken ve detay sayfası açılana kadar ikinci tıklama yeni kayıt açmaz
  const busy = useRef(false);
  const andNew = useRef(false);
  const submit = async () => {
    if (busy.current) return;
    busy.current = true;
    let saved = false;
    setSaving(true);
    setSaveError('');
    try {
      const r = await onSubmit(header, lines, totals, andNew.current);
      if (r.ok) { saved = true; if (r.redirect) router.replace(r.redirect); return; } // düzenleme ekranı geçmişte kalmasın
      setStock(null);
      setSaveError(r.error);
      window.scrollTo?.({ top: 0, behavior: 'smooth' });
    } catch {
      setSaveError('Kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally { if (!saved) { busy.current = false; setSaving(false); } }
  };

  const handleSave = (next = false) => {
    andNew.current = next;
    const errs: typeof errors = {};
    if (!header.partyId) errs.party = tx('requiredParty');
    if (lines.length < minLines) errs.lines = tx('requiredLines');
    const problem = lines.map((l, i) => lineProblem(kind, l, i)).find(Boolean);
    setErrors(errs);
    if (errs.party || errs.lines) return;
    if (problem) { setSaveError(problem); return; }
    if (rateMissing && !rateAck && !proforma) {
      setRateAck(true);
      setSaveError(`Döviz kuru girilmemiş: 1 ${header.currency} = 1 TL kabul ediliyor. Ayarlar sayfasından kuru güncelleyin ya da yine de kaydetmek için tekrar Kaydet'e basın.`);
      return;
    }
    // Risk limiti aşılıyorsa bir kez uyarılır; ikinci Kaydet'te kaydedilir (engellemez)
    if (riskOver && !riskAck) {
      setRiskAck(true);
      setSaveError('Bu satışla müşterinin risk limiti aşılıyor. Yine de kaydetmek için tekrar Kaydet\'e basın.');
      window.scrollTo?.({ top: 0, behavior: 'smooth' });
      return;
    }
    if (confirmStock) {
      const impact = stockImpact(lines, products, materials, deductAtSale);
      if (impact.deductions.length || impact.shortages.length) { setStock(impact); return; }
    }
    submit();
  };

  const partyLabel = isPurchase ? tx('supplier') : tx('customer');
  const input = `w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 ${a.ring}`;
  const label = 'block text-xs font-medium text-ink-500 mb-1';
  const showDiscountCol = lines.some(l => fromPriceInput(l.discount || '0') > 0);

  return (
    <div className="space-y-3">
      {saveError && (
        <div role="alert" className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{saveError}</span>
          <button onClick={() => setSaveError('')} aria-label={tx('close')}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="space-y-1 min-w-0">
        {/* Geri: tarayıcı geçmişi yerine sabit olarak carinin sayfası (yoksa liste) */}
        <BackLink
          href={header.partyId ? `${isPurchase ? '/suppliers' : '/customers'}/${header.partyId}` : isPurchase ? '/purchases' : '/invoices'}
          prefix={header.partyId ? (isPurchase ? tx('supplier') : tx('customer')) : undefined}
          label={header.partyId ? party?.name ?? '…' : isPurchase ? tx('purchasesList') : tx('salesList')}
        />
        <h1 className="page-title truncate">{title}</h1>
      </div>

      {notice && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2.5 text-sm">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" /> {notice}
        </div>
      )}

      {top}

      {isSale && !proforma && <RiskBanner risk={risk} extra={riskExtra} tid="doc-risk" />}

      <div className="flex gap-4 items-start flex-col lg:flex-row">
        {/* SOL: belge bilgileri */}
        <section className="w-full lg:w-[340px] lg:flex-shrink-0 bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" aria-label={title}>
          <div className={`${a.head} px-4 py-3`}>
            <p className="text-white font-semibold text-sm truncate">{party?.name || (isPurchase ? tx('noSupplier') : tx('noCustomer'))}</p>
          </div>
          <div className="p-4 space-y-3">
            <div>
              <label className={label} htmlFor="doc-party">{partyLabel} *</label>
              {lockedPartyId || mode === 'edit' ? (
                <div className="px-3 py-2 border border-ink-200 bg-ink-50 rounded-lg text-sm text-ink-700 font-medium">{party?.name ?? '…'}</div>
              ) : (
                <select id="doc-party" value={header.partyId}
                  onChange={e => { setField('partyId', e.target.value); setErrors(x => ({ ...x, party: undefined })); }}
                  className={`${input} bg-white ${errors.party ? 'border-red-400 ring-1 ring-red-400' : ''}`}>
                  <option value="">{isPurchase ? tx('selectSupplier') : tx('selectCustomer')}</option>
                  {parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              {errors.party && <p className="mt-1 text-xs text-red-500 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{errors.party}</p>}
            </div>
            {!proforma && (
              <div>
                <label className={label} htmlFor="doc-no">{tx('docNo')}</label>
                <input id="doc-no" value={header.invoiceNo} onChange={e => setField('invoiceNo', e.target.value)} placeholder={tx('autoNo')} className={input} />
              </div>
            )}
            {infoRows.map(r => (
              <div key={r.label}>
                <span className={label}>{r.label}</span>
                <div className="px-3 py-2 border border-ink-200 bg-ink-50 rounded-lg text-sm text-ink-700 font-medium">{r.value}</div>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={label} htmlFor="doc-date">{dateLabel ?? tx('date')}</label>
                <input id="doc-date" type="date" value={header.date} onChange={e => setField('date', e.target.value)} className={input} />
              </div>
              <div>
                <label className={label} htmlFor="doc-currency">{tx('currency')}</label>
                {party || mode === 'edit' ? (
                  <div className="px-3 py-2 border border-ink-200 bg-ink-50 rounded-lg text-sm font-semibold text-ink-700" title={tx('partyCurrency')}>{header.currency}</div>
                ) : (
                  <select id="doc-currency" value={header.currency} onChange={e => setField('currency', e.target.value)} className={`${input} bg-white`}>
                    {CURRENCIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                )}
                {rateMissing && !proforma && (
                  <p className="mt-1 text-xs text-amber-700" data-testid="doc-rate-missing">
                    Döviz kuru girilmemiş (1 {header.currency} = 1 TL). <a href="/settings" className="underline">Ayarlar&apos;dan güncelleyin</a>
                  </p>
                )}
              </div>
              {/* B-8: KDV oranı belge başında, para biriminin yanında */}
              <div>
                <label className={label} htmlFor="doc-vat">{tx('vatRate')}</label>
                <select id="doc-vat" value={header.vatRate} onChange={e => setField('vatRate', e.target.value)} className={`${input} bg-white`}>
                  {Array.from(new Set([...VAT_RATES, String(parseFloat(header.vatRate) || 0)])).map(r => <option key={r} value={r}>%{r}</option>)}
                </select>
              </div>
            </div>
            {!proforma && (depots.length > 0 || (isPurchase && subcontractors.length > 0)) && (
              <div>
                <label className={label} htmlFor="doc-depot">{tx(kind === 'sale' || kind === 'purchaseReturn' ? 'depotReturn' : 'depot')}</label>
                <select id="doc-depot" value={header.subcontractorId ? `f:${header.subcontractorId}` : header.warehouseId}
                  onChange={e => { const v = e.target.value; const f = v.startsWith('f:'); setHeader(h => ({ ...h, subcontractorId: f ? v.slice(2) : '', warehouseId: f ? '' : v })); setTouched(true); }} className={`${input} bg-white`}>
                  <option value="">{tx('mainDepot')}</option>
                  {depots.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  {isPurchase && subcontractors.length > 0 && (
                    <optgroup label={tx('subcontractors')}>{subcontractors.map(s => <option key={s.id} value={`f:${s.id}`}>{s.name}</option>)}</optgroup>
                  )}
                </select>
              </div>
            )}
            <button type="button"
              onClick={() => { const n = !showAdvanced; setShowAdvanced(n); try { localStorage.setItem('doc_editor_advanced', String(n)); } catch {} }}
              className={`flex items-center gap-1 text-xs font-medium py-0.5 ${a.text}`} aria-expanded={showAdvanced}>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} /> {tx(isPurchase || proforma ? 'advanced' : 'advancedSale')}
            </button>
            {showAdvanced && (
              <div className="space-y-3">
                {!proforma && <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={label} htmlFor="doc-time">{tx('time')}</label>
                    <input id="doc-time" type="time" value={header.time} onChange={e => setField('time', e.target.value)} className={input} />
                  </div>
                  {!isPurchase && (
                    <div>
                      <label className={label} htmlFor="doc-due">{tx('dueDate')}</label>
                      <input id="doc-due" type="date" value={header.dueDate} onChange={e => setField('dueDate', e.target.value)} className={input} />
                    </div>
                  )}
                </div>}
                {!isPurchase && !proforma && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={label} htmlFor="doc-waybill">{tx('waybillNo')}</label>
                      <input id="doc-waybill" value={header.irsaliyeNo} onChange={e => setField('irsaliyeNo', e.target.value)} className={input} />
                    </div>
                    <div>
                      <label className={label} htmlFor="doc-ship">{tx('shipDate')}</label>
                      <input id="doc-ship" type="date" value={header.sevkTarihi} onChange={e => setField('sevkTarihi', e.target.value)} className={input} />
                    </div>
                  </div>
                )}
                <div>
                  <label className={label} htmlFor="doc-notes">{tx('notes')}</label>
                  <textarea id="doc-notes" rows={3} value={header.notes} onChange={e => setField('notes', e.target.value)} className={`${input} resize-none`} />
                </div>
              </div>
            )}
          </div>
          {extra && <div className="px-4 pb-4">{extra}</div>}
        </section>

        {/* SAĞ: kalemler */}
        <section className="flex-1 min-w-0 w-full bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" aria-label={tx('lines')}>
          <div className="bg-ink-50 border-b border-ink-200 px-4 py-3">
            <p className="section-title">{tx('lines')}</p>
          </div>
          <div className="p-4 space-y-4">
            <div className="relative">
              <input
                value={search}
                onChange={e => { setSearch(e.target.value); setShowResults(true); }}
                onFocus={() => setShowResults(true)}
                onBlur={() => setTimeout(() => setShowResults(false), 150)}
                onKeyDown={e => {
                  if (e.key === 'Escape') { setShowResults(false); return; }
                  if (!results.length) return;
                  if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight(i => Math.min(i + 1, results.length - 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight(i => Math.max(i - 1, 0)); }
                  else if (e.key === 'Enter') {
                    e.preventDefault();
                    const r = results[highlight >= 0 ? highlight : 0];
                    if (r) openFromCatalog(r.type, r.ref);
                  }
                }}
                placeholder={materialLines ? tx('searchProductsMaterials') : tx('searchProducts')}
                aria-label={materialLines ? tx('searchProductsMaterials') : tx('searchProducts')}
                className={`w-full px-3 py-2.5 border-2 border-ink-200 ${a.border} rounded-lg text-sm outline-none`}
              />
              {showResults && (search.trim().length > 0 || showRecentHead) && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-ink-200 rounded-lg shadow-lg z-20 max-h-64 overflow-y-auto" role="listbox" data-testid="doc-search-results">
                  {showRecentHead && <div className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-brand-700 bg-brand-50/60" data-testid="doc-recent-head">Son aldıkları</div>}
                  {search.trim().length > 0 && search.trim().length < 2 ? (
                    <div className="px-4 py-3 text-sm text-ink-400">{tx('typeMore')}</div>
                  ) : results.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-ink-400">{tx('noResults')}</div>
                  ) : results.map((r, idx) => (
                    <button key={`${r.type}-${r.ref.id}`} type="button" role="option" aria-selected={idx === highlight}
                      onMouseDown={() => openFromCatalog(r.type, r.ref)} onMouseEnter={() => setHighlight(idx)}
                      className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 text-sm text-left ${idx === highlight ? `${a.soft}` : 'hover:bg-ink-50'}`}>
                      <span className="min-w-0 truncate">
                        {isPurchase && (
                          <span className={`mr-2 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${r.type === 'material' ? 'bg-amber-100 text-amber-700' : 'bg-brand-100 text-brand-800'}`}>
                            {r.type === 'material' ? tx('material') : tx('product')}
                          </span>
                        )}
                        <span className="font-medium text-ink-800">{r.ref.name}</span>
                        {r.ref.code && <span className="ml-1.5 text-xs text-ink-400">{r.ref.code}</span>}
                        {isSale && r.type === 'product' && recentMap.has(r.ref.id) && (
                          <span className="block text-xs text-brand-700" data-testid="doc-recent-note">{lastBoughtNote(recentMap.get(r.ref.id)!)}</span>
                        )}
                      </span>
                      <span className="text-xs text-ink-400 flex-shrink-0 tabular-nums">
                        {r.type === 'product' && r.ref.trackStock === false ? r.ref.unit ?? '' : <>{fmtQty(r.ref.stock ?? 0)} {r.type === 'material' ? materialUnit(r.ref) : r.ref.unit ?? ''}</>}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <button type="button" onClick={openManual} className={`flex items-center gap-1.5 text-sm font-medium ${a.text}`}>
                <Plus className="w-4 h-4" /> {tx('manualLine')}
              </button>
              <button type="button" onClick={() => setQuickAdd(true)} className="flex items-center gap-1.5 text-sm font-medium text-ink-600 hover:text-ink-800">
                <Plus className="w-4 h-4" /> {isPurchase ? tx('quickAddItem') : tx('quickAddProduct')}
              </button>
            </div>

            {lines.length === 0 ? (
              <div className={`text-center py-10 border-2 border-dashed rounded-xl text-sm ${errors.lines ? 'border-red-300 bg-red-50 text-red-500' : 'border-ink-200 text-ink-400'}`}>
                {errors.lines ? <span className="inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{errors.lines}</span>
                  : materialLines ? tx('emptyLinesPurchase') : tx('emptyLines')}
              </div>
            ) : (
              <>
                {/* Masaüstü: tablo */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-ink-500 font-medium border-b">
                        <th className="text-left pb-2">{tx('item')}</th>
                        <th className="text-right pb-2 px-2 w-24">{tx('qty')}</th>
                        <th className="text-right pb-2 px-2 w-28">{tx('unitPrice')}</th>
                        {showDiscountCol && <th className="text-right pb-2 px-2 w-16">{tx('discount')}</th>}
                        <th className="text-right pb-2 w-32">{tx('lineTotal')}</th>
                        <th className="w-16"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {lines.map((l, i) => (
                        <tr key={l.key} className="hover:bg-ink-50/50">
                          <td className="py-2 pr-2"><LineName l={l} kind={kind} products={products} tx={tx} /></td>
                          <td className="py-1.5 px-2 text-right whitespace-nowrap">
                            <input type="text" inputMode="decimal" value={l.quantity} onChange={e => updateLine(i, 'quantity', e.target.value)} onKeyDown={blockDot}
                              aria-label={`${tx('qty')} ${i + 1}`} data-testid={`line-qty-${i}`}
                              className="w-20 px-2 py-1 border border-ink-200 rounded text-right tabular-nums outline-none focus:ring-2 focus:ring-brand-600" />
                            {unitOf(l) ? <span className="ml-1 text-xs text-ink-400">{unitOf(l)}</span> : null}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <input type="text" inputMode="decimal" value={l.unitPrice} onChange={e => updateLine(i, 'unitPrice', e.target.value)} onKeyDown={blockDot}
                              aria-label={`${tx('unitPrice')} ${i + 1}`} data-testid={`line-price-${i}`}
                              className={`w-24 px-2 py-1 border rounded text-right tabular-nums outline-none focus:ring-2 focus:ring-brand-600 ${l.unitPrice ? 'border-ink-200' : 'border-red-300 bg-red-50'}`} />
                          </td>
                          {showDiscountCol && <td className="py-2 px-2 text-right text-ink-500">{fromPriceInput(l.discount) > 0 ? `%${l.discount}` : '—'}</td>}
                          <td className="py-2 text-right font-semibold text-ink-800 whitespace-nowrap tabular-nums">{fmtMoney(lineNet(l))}</td>
                          <td className="py-2 pl-2" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center gap-1 justify-end">
                              <button type="button" onClick={() => setLineModal({ index: i, line: l })} aria-label={tx('edit')} title="Detay (iskonto, açıklama)" className="p-1.5 text-ink-400 hover:text-ink-700 rounded"><Pencil className="w-3.5 h-3.5" /></button>
                              <button type="button" onClick={() => removeLine(i)} aria-label={tx('remove')} title={tx('remove')} className="p-1.5 text-ink-400 hover:text-red-500 rounded"><Trash2 className="w-3.5 h-3.5" /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Telefon: kartlar */}
                <ul className="sm:hidden space-y-2">
                  {lines.map((l, i) => (
                    <li key={l.key} className="border border-ink-200 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" className="min-w-0 text-left flex-1" onClick={() => setLineModal({ index: i, line: l })}>
                          <LineName l={l} kind={kind} products={products} tx={tx} />
                          <p className="text-xs text-ink-500 mt-1 tabular-nums">
                            {fmtQty(fromPriceInput(l.quantity))}{unitOf(l) ? ` ${unitOf(l)}` : ''} × {fmtMoney(fromPriceInput(l.unitPrice))}
                            {fromPriceInput(l.discount) > 0 ? ` · %${l.discount}` : ''}
                          </p>
                        </button>
                        <div className="text-right flex-shrink-0">
                          <p className="font-semibold text-ink-800 tabular-nums">{fmtMoney(lineNet(l))}</p>
                          <button type="button" onClick={() => removeLine(i)} aria-label={tx('remove')} className="mt-1 p-1 text-ink-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {(lines.length > 0 || !isPurchase) && (
              <div className="border-t pt-4 space-y-2">
                {(
                  <div className="flex justify-between text-sm text-ink-600"><span>{tx('subtotal')}</span><span className="tabular-nums">{fmtMoney(totals.subtotal)} {header.currency}</span></div>
                )}
                {vatRate > 0 && (
                  <div className="flex justify-between text-sm text-ink-600"><span>{tx('vat')} (%{vatRate})</span><span className="tabular-nums">{fmtMoney(totals.vatAmount)} {header.currency}</span></div>
                )}
                {showPayable && (
                  <div className="flex justify-between text-sm text-ink-600"><span>Vergiler dahil toplam</span><span className="tabular-nums">{fmtMoney(totals.total)} {header.currency}</span></div>
                )}
                {notCollected && <p className="text-xs text-ink-500" data-testid="doc-vat-not-collected">İhraç kayıtlı: KDV tahsil edilmez.</p>}
                {totals.withheld > 0 && (<>
                  <div className="flex justify-between text-sm text-ink-600" data-testid="doc-withholding"><span>Tevkifat ({whRate}/10)</span><span className="tabular-nums">−{fmtMoney(totals.withheld)} {header.currency}</span></div>
                </>)}
                <div className="flex justify-between text-base font-bold text-ink-800 border-t pt-2">
                  <span>{showPayable ? 'Ödenecek Tutar' : tx('grandTotal')}</span><span className="tabular-nums">{fmtMoney(totals.payable)} {header.currency}</span>
                </div>
              </div>
            )}
            {belowTotals && <div className="border-t border-ink-100 pt-4 mt-4 sm:max-w-sm sm:ml-auto">{belowTotals}</div>}
            {/* Telefonda alt çubukta yer yok: toplam kesilmesin */}
            {saveAndNew && (
              <button type="button" onClick={() => handleSave(true)} disabled={saving} data-testid="save-and-new-phone"
                className="sm:hidden mt-3 w-full px-4 py-2.5 border border-brand-700 text-brand-700 rounded-lg text-sm font-semibold disabled:opacity-50">Kaydet ve yeni</button>
            )}
          </div>
        </section>
      </div>

      <StickySaveBar
        summaryLabel={showPayable ? 'Ödenecek Tutar' : tx('grandTotal')}
        summaryValue={`${fmtMoney(totals.payable)} ${header.currency}`}
        onSave={() => handleSave()}
        saving={saving}
        tone={kind === 'return' ? 'danger' : kind === 'purchase' ? 'indigo' : kind === 'purchaseReturn' ? 'amber' : 'primary'}
        saveLabel={saveLabel}
        savingLabel={tx('saving')}
      >
        {saveAndNew && (
          <button type="button" onClick={() => handleSave(true)} disabled={saving} data-testid="save-and-new"
            className="hidden sm:block px-4 py-2.5 border border-brand-700 text-brand-700 hover:bg-brand-50 rounded-lg text-sm font-semibold disabled:opacity-50 whitespace-nowrap">Kaydet ve yeni</button>
        )}
      </StickySaveBar>
      {guard}

      {lineModal && (
        <LineModal
          kind={kind} accent={accent} initial={lineModal.line} isNew={lineModal.index == null}
          currency={header.currency} products={products} materials={materials} customerPrices={customerPrices} allowMaterial={materialLines}
          onConfirm={confirmLine} onClose={() => setLineModal(null)}
        />
      )}
      {quickAdd && (
        <QuickAddModal
          accent={accent} allowMaterial={materialLines} defaultType={materialLines ? 'material' : 'product'} currency={header.currency}
          onClose={() => setQuickAdd(false)}
          onCreated={(type, rec) => {
            if (type === 'material') setMaterials(p => [...p, rec]); else setProducts(p => [...p, rec]);
            setQuickAdd(false);
            // Az önce yazılan fiyat kullanılır
            openFromCatalog(type, rec, buyPrices && type === 'product' && rec.currency === header.currency ? toPriceInput(rec.unitPrice ?? '') : undefined);
          }}
        />
      )}
      {stock && (
        <StockConfirm deductions={stock.deductions} shortages={stock.shortages} saving={saving}
          onCancel={() => setStock(null)} onConfirm={submit} />
      )}
    </div>
  );
}

function LineName({ l, kind, products, tx }: { l: DocLine; kind: DocKind; products: any[]; tx: ReturnType<typeof useDocText> }) {
  const companyType = (useSession()?.data?.user as any)?.companyType;
  const product = l.productId ? products.find(p => p.id === l.productId) : null;
  return (
    <div className="min-w-0">
      <p className="font-medium text-ink-800 truncate">
        {isPurchaseKind(kind) && (
          <span className={`mr-1.5 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded align-middle ${l.itemType === 'material' ? 'bg-amber-100 text-amber-700' : 'bg-brand-100 text-brand-800'}`}>
            {l.itemType === 'material' ? tx('material') : tx('product')}
          </span>
        )}
        {l.description}
      </p>
      {kind === 'sale' && product && (
        (product.parts ?? []).length
          ? <p className="text-xs text-brand-700 truncate">{product.parts.map((p: any) => p.name).join(', ')}</p>
          : needsRecipe(product, companyType) ? <p className="text-xs text-amber-600">⚠ {tx(companyProfile(companyType).recipeQuantity ? 'noRecipeShort' : 'noPartsShort')}</p> : null
      )}
      {l.pack && product && <p className="text-xs text-ink-500" data-testid="line-pack-text">{baseNote({ quantity: lineBaseQty(l), entered: { qty: 1 } }, product?.unit)}</p>}
      {l.sizes && Math.abs(sumSizes(l.sizes) - lineBaseQty(l)) < 1e-9 && <p className="text-xs text-ink-500 truncate" data-testid="line-sizes-text">{proformaSizes(l.sizes)}</p>}
      {l.notes && <p className="text-xs text-ink-400 truncate">{l.notes}</p>}
    </div>
  );
}
