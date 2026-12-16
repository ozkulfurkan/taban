'use client';

// Satış detayındaki "e-Belge → e-Fatura / e-Arşiv" penceresi: tür, kur bilgisi, fatura tipi (G-44), test ortamı, iade
// referansı, eksik müşteri / firma bilgileri, irsaliyesiz satış uyarısı (G-37), onay ve sonuç tek pencerede.
// Seçilen tip satışa yazılır (KDV / toplam yeniden hesaplanır); senaryo e-Fatura'da gönder menüsünden seçilir.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toDateInputValue } from '@/lib/time';
const formatMoney = (n: number, currency: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
import { AlertTriangle, ChevronDown, FileCheck, FileDown, Loader2, Send, X } from '@/app/components/icons';
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, type EInvoicePreview } from '@/app/invoices/einvoice-card';
import EInvoiceTypeFields from '@/app/invoices/einvoice-type';
import { DEFAULT_TAX, EINVOICE_TYPES, EXPORT_EXEMPTION_CODE, INCOTERMS, PACKAGE_TYPES, TRANSPORT_MODES, forcesZeroVat, legalNote, taxTotals, type EInvoiceTax, type EInvoiceType } from '@/lib/einvoice/codes';
import MissingFieldsForm, { inlineComplete, isInline, missingBody, type Missing, type MissingValues } from '@/app/components/missing-fields-form';

type Kind = 'EFATURA' | 'EARSIV';
type Scenario = 'TEMEL' | 'TICARI' | 'IHRACAT';
/** Yurt dışı müşteride belge yolu */
type ForeignMode = 'IHRACAT' | 'EARSIV';
const RATE_KEY = 'einvoice_show_rate';

/** Seçilen tip için eksik kod (gönderimden önce pencerede uyarılır) */
function taxProblem(t: EInvoiceTax, vatRate: number): string | null {
  if ((t.einvoiceType === 'ISTISNA' || t.einvoiceType === 'IHRACKAYITLI') && !t.exemptionCode) return t.einvoiceType === 'ISTISNA' ? 'İstisna kodunu seçin.' : 'İhraç kayıtlı satış kodunu seçin.';
  if (t.einvoiceType === 'TEVKIFAT' && (!t.withholdingCode || !t.withholdingRate)) return 'Tevkifat kodunu ve oranını seçin.';
  if ((t.einvoiceType === 'TEVKIFAT' || t.einvoiceType === 'IHRACKAYITLI') && !(vatRate > 0)) return 'Bu tipte KDV oranı 0 olamaz.';
  return null;
}

type DespatchNote = 'REPLACES' | 'NONE';
type Result = { id: string; kind: string; documentNo: string; status: string; message: string | null };

/** İrsaliyesi olmayan satışın e-Faturası öncesi uyarı gerekir mi (iade hariç; ayarlardan kapatılabilir) */
export function needsDespatchWarning(p: EInvoicePreview, isReturn: boolean) {
  return !isReturn && (p.warnNoDespatch ?? true) && !p.irsaliyeNo && !p.edocument;
}

export default function EInvoiceModal({ invoiceId, purchaseId, isReturn, preview, initialRef, onClose, onChanged, onDespatch }: {
  /** Satış */
  invoiceId?: string;
  /** Tedarikçiye iade (alıcı tedarikçi) */
  purchaseId?: string;
  isReturn: boolean;
  preview: EInvoicePreview;
  /** İade: formdan gelen iade edilen fatura no / tarihi */
  initialRef?: { no: string; date: string };
  onClose: () => void;
  /** Belge gönderildi / bilgiler kaydedildi (satış ve önizleme yeniden yüklenir) */
  onChanged: () => void;
  /** İrsaliyesiz satış uyarısında "Önce e-İrsaliye kes" */
  onDespatch?: () => void;
}) {
  const p = preview;
  // İhracat bilgileri ve GTİP bu pencerede gösterilir / girilir: eksik listesinde ayrıca engel olarak gösterilmez
  const ownMissing = useCallback((list: Missing[]) => (p.isForeign ? list.filter(m => !m.key.startsWith('invoice.export') && m.key !== 'items.gtip') : list), [p.isForeign]);
  const [missing, setMissingRaw] = useState<Missing[]>(() => ownMissing(p.missing ?? []));
  const setMissing = useCallback((list: Missing[]) => setMissingRaw(ownMissing(list)), [ownMissing]);
  const [values, setValues] = useState<MissingValues>({});
  const [refNo, setRefNo] = useState(initialRef?.no || p.edocument?.refDocumentNo || '');
  const [refDate, setRefDate] = useState(initialRef?.date || (p.edocument?.refDate ? toDateInputValue(new Date(p.edocument.refDate)) : ''));
  const [step, setStep] = useState<'despatch' | 'form'>(() => (needsDespatchWarning(p, isReturn) ? 'despatch' : 'form'));
  const [note, setNote] = useState<DespatchNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [kind, setKind] = useState<Kind | null>(() => ((p.edocument?.kind ?? p.kind) as Kind | null) ?? null);
  const [checking, setChecking] = useState(false);
  const [menu, setMenu] = useState(false);
  // Fatura tipi ve KDV oranı (satış; iadede seçilmez)
  const sale = !purchaseId && !isReturn ? p.sale : undefined;
  const [tax, setTax] = useState<EInvoiceTax>(() => ({
    ...DEFAULT_TAX,
    ...(sale ? {
      einvoiceType: (sale.einvoiceType as EInvoiceType) || 'SATIS', exemptionCode: sale.exemptionCode, withholdingCode: sale.withholdingCode,
      withholdingRate: sale.withholdingRate, exemptionNote: sale.exemptionNote,
    } : {}),
  }));
  const [vatRate, setVatRate] = useState<string>(() => String(sale?.vatRate ?? 20));
  // Yurt dışı müşteri: İhracat (Gümrük'e e-Fatura, varsayılan) ya da e-Arşiv (hizmet / yurt içinde teslim)
  const foreign = !!(sale && p.isForeign);
  const [mode, setMode] = useState<ForeignMode>(() => (p.edocument?.status === 'ERROR' && p.edocument.kind === 'EARSIV') || (sale?.einvoiceScenario !== 'IHRACAT' && p.edocument?.kind === 'EARSIV') ? 'EARSIV' : 'IHRACAT');
  const exporting = foreign && mode === 'IHRACAT';
  const [exp, setExp] = useState(() => ({
    exportDeliveryTerms: sale?.exportDeliveryTerms ?? '', exportTransportMode: sale?.exportTransportMode ?? '3',
    exportPackageType: sale?.exportPackageType ?? 'CT', exportPackageCount: sale?.exportPackageCount ? String(sale.exportPackageCount) : '',
  }));
  useEffect(() => { if (foreign) setKind(mode === 'IHRACAT' ? 'EFATURA' : 'EARSIV'); }, [foreign, mode]);
  const noGtip = exporting ? (p.items ?? []).filter(it => !/^\d{12}$/.test(it.gtip ?? '')) : [];
  const exportTax: EInvoiceTax = { ...DEFAULT_TAX, einvoiceScenario: 'IHRACAT', einvoiceType: 'ISTISNA', exemptionCode: EXPORT_EXEMPTION_CODE, exemptionNote: tax.exemptionNote };
  // Dövizli satışta kur açıklaması (gösterilip gösterilmeyeceği tarayıcıda hatırlanır)
  const [showRate, setShowRate] = useState(true);
  const [rateText, setRateText] = useState(p.rateNote ?? '');
  useEffect(() => { try { if (localStorage.getItem(RATE_KEY) === '0') setShowRate(false); } catch {} }, []);
  const changeShowRate = (v: boolean) => { setShowRate(v); try { localStorage.setItem(RATE_KEY, v ? '1' : '0'); } catch {} };

  const types: readonly EInvoiceType[] = kind === 'EARSIV' ? EINVOICE_TYPES.filter(t => t !== 'IHRACKAYITLI') : EINVOICE_TYPES;
  useEffect(() => {
    if (!types.includes(tax.einvoiceType)) setTax(x => ({ ...x, einvoiceType: 'SATIS', exemptionCode: null, withholdingCode: null, withholdingRate: null, exemptionNote: null }));
  }, [types, tax.einvoiceType]);
  const zeroVat = exporting || forcesZeroVat(tax.einvoiceType);
  const vatNum = zeroVat ? 0 : Number(String(vatRate).replace(',', '.'));
  const totals = useMemo(() => (sale && Number.isFinite(vatNum) ? taxTotals(sale.subtotal, vatNum, exporting ? exportTax : tax) : null), [sale, vatNum, tax, exporting]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalChanges = !!(sale && totals && Math.abs(totals.total - sale.total) > 0.005);
  const exportProblem = !exporting ? null
    : noGtip.length ? 'GTİP eksik kalemler var: ürün kartına 12 haneli GTİP girip satışı yeniden kaydedin.'
    : !exp.exportDeliveryTerms || !exp.exportTransportMode || !exp.exportPackageType || !(Number(exp.exportPackageCount) >= 1) ? 'Teslim şartı, taşıma şekli, kap cinsi ve kap adedini girin.' : null;
  const problem = sale ? (exporting ? exportProblem : Number.isFinite(vatNum) && vatNum >= 0 && vatNum <= 100 ? taxProblem(tax, vatNum) : 'KDV oranını girin.') : null;

  // Tür bilinmiyorsa mükellef sorgusu (VKN eksikse önce eksik bilgiler girilir)
  const checkKind = useCallback(async (): Promise<Kind | null> => {
    if (!p.customerId) return null;
    setChecking(true);
    try {
      const r = await fetch('/api/einvoice/check-user', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerId: p.customerId }) });
      const d = await r.json().catch(() => ({}));
      const k: Kind | null = r.ok && typeof d.einvoiceUser === 'boolean' ? (d.einvoiceUser ? 'EFATURA' : 'EARSIV') : null;
      if (k) setKind(k);
      return k;
    } finally { setChecking(false); }
  }, [p.customerId]);
  useEffect(() => {
    if (!kind && !purchaseId && !(p.missing ?? []).some(m => m.key === 'customer.taxId')) void checkKind();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const endpoint = purchaseId ? `/api/purchases/${purchaseId}/einvoice` : `/api/invoices/${invoiceId}/einvoice`;
  const owner = purchaseId ? { purchaseId } : { invoiceId };
  const party = purchaseId ? 'Tedarikçi' : 'Müşteri';
  const kindLabel = kind ? KIND_LABEL[kind] : 'e-Fatura / e-Arşiv';
  const blocking = missing.filter(m => !isInline(m));
  const refOk = !isReturn || (!!refNo.trim() && !!refDate);

  const send = useCallback(async (scenario: Scenario = 'TEMEL') => {
    setTouched(true); setMenu(false);
    if (blocking.length || !refOk || !inlineComplete(missing, values) || problem) return;
    setBusy(true); setError('');
    try {
      // Önce pencerede girilen eksik bilgiler müşteriye / firmaya kaydedilir
      if (missing.some(isInline)) {
        const r = await fetch('/api/einvoice/missing', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...owner, ...missingBody(values) }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { setError(d.error || 'Bilgiler kaydedilemedi'); return; }
        setMissing([]); setValues({});
        onChanged();
        // VKN yeni girildiyse tür şimdi belli olur; seçenekler değişebileceği için kullanıcı yeniden onaylar
        if (!kind && !purchaseId) {
          const k = await checkKind();
          if (k && !isReturn) { setError(`Bilgiler kaydedildi. Müşteri ${k === 'EFATURA' ? 'e-Fatura mükellefi' : 'mükellef değil (e-Arşiv)'}; fatura tipini kontrol edip gönderin.`); return; }
        }
      }
      const rate = p.rateNote ? (showRate ? rateText : null) : undefined;
      const payload = purchaseId ? { refDocumentNo: refNo.trim(), refDate }
        : isReturn ? { refDocumentNo: refNo.trim(), refDate, rateNote: rate }
        : {
          ...(note === 'REPLACES' ? { despatchNote: note } : {}),
          rateNote: rate,
          vatRate: vatNum,
          tax: exporting
            ? { ...exportTax, ...exp, exportPackageCount: Number(exp.exportPackageCount) }
            : { ...tax, einvoiceScenario: kind === 'EARSIV' ? 'TEMEL' : scenario },
        };
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422) { setMissing(d.missing ?? []); setError(d.error || 'Eksik bilgiler var'); return; }
      if (!r.ok && !d?.id) { setError(d.error || 'Gönderilemedi'); return; }
      setResult(d);
      onChanged();
    } finally { setBusy(false); }
  }, [blocking.length, refOk, missing, values, problem, endpoint, purchaseId, invoiceId, isReturn, refNo, refDate, note, onChanged, kind, checkKind, p.rateNote, showRate, rateText, vatNum, tax, exporting, exp]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const sentOk = result && result.status !== 'ERROR';
  const btn = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60';
  const input = 'mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="ei-title" data-testid="einvoice-modal">
      <div className="absolute inset-0 bg-black/40" onClick={() => !busy && onClose()} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 id="ei-title" className="text-white font-semibold text-base flex items-center gap-2"><FileCheck className="w-5 h-5" /> {isReturn ? `İade faturası · ${kindLabel}` : `${kindLabel} gönder`}</h3>
          <button type="button" onClick={onClose} disabled={busy} className="text-white/80 hover:text-white" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {result ? (
            <div className={`rounded-lg p-3 text-sm border ${sentOk ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`} data-testid="ei-result">
              <p className="flex flex-wrap items-center gap-2 font-medium text-ink-800">
                <FileCheck className="w-4 h-4 text-brand-600" /> {KIND_LABEL[result.kind] ?? result.kind} <span className="font-mono" data-testid="ei-result-no">{result.documentNo}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_TONE[result.status] ?? 'bg-ink-100'}`} data-testid="ei-result-status">{STATUS_LABEL[result.status] ?? result.status}</span>
              </p>
              {result.message && <p className={`mt-1 ${sentOk ? 'text-ink-600' : 'text-red-700'}`}>{result.message}</p>}
              {sentOk && result.status !== 'QUEUED' && (
                <a href={`/api/einvoice/${result.id}/pdf`} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border border-ink-200 bg-white hover:bg-ink-50"><FileDown className="w-4 h-4" /> PDF</a>
              )}
            </div>
          ) : step === 'despatch' ? (
            <div className="space-y-3 text-sm text-ink-800" data-testid="einvoice-despatch-warning">
              <p className="font-medium text-amber-900 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Bu satış için e-İrsaliye kesilmedi.</p>
              <p className="text-ink-600">Mal sevk edildiyse önce e-İrsaliye kesin; fatura irsaliye numarasıyla gider. Mal faturayla birlikte teslim edildiyse faturaya &quot;İrsaliye yerine geçer&quot; yazılır.</p>
              <div className="grid gap-2">
                {onDespatch && <button type="button" onClick={onDespatch} className={`${btn} justify-center bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-despatch-first">Önce e-İrsaliye kes</button>}
                <button type="button" onClick={() => { setNote('REPLACES'); setStep('form'); }} className={`${btn} justify-center border border-ink-200 bg-white text-ink-700 hover:bg-ink-50`} data-testid="einvoice-despatch-replaces">Mal faturayla teslim edildi</button>
                <button type="button" onClick={() => { setNote('NONE'); setStep('form'); }} className={`${btn} justify-center border border-ink-200 bg-white text-ink-700 hover:bg-ink-50`} data-testid="einvoice-despatch-none">İrsaliyesiz gönder</button>
              </div>
              <p className="text-[11px] text-ink-400">Bu uyarıyı Ayarlar → E-Fatura Ayarları → Genel → İrsaliye uyarısı ile kapatabilirsiniz.</p>
            </div>
          ) : (<>
            <p className="text-sm text-ink-600" data-testid="ei-kind">
              {checking ? 'Mükellef sorgulanıyor…'
                : foreign ? (exporting ? "Yurt dışı müşteri: İhracat faturası Gümrük'e e-Fatura olarak gönderilecek; yabancı alıcı faturada ayrıca yazılır." : 'Yurt dışı müşteri: e-Arşiv (yabancı alıcı) gönderilecek.')
                : kind ? `${party} ${kind === 'EFATURA' ? 'e-Fatura mükellefi: e-Fatura' : 'mükellef değil: e-Arşiv'} gönderilecek.` : 'Tür, gönderimde mükellef sorgusuyla seçilir.'}
            </p>
            {p.testMode && <p className="text-xs font-medium px-2 py-1 rounded-lg bg-amber-100 text-amber-800 inline-block" data-testid="einvoice-test-mode">Test ortamına gönderilir, GİB&apos;e gitmez</p>}
            {p.edocument?.status === 'ERROR' && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2" data-testid="ei-prev-error">Önceki deneme hata aldı: {p.edocument.message}</p>}
            {!isReturn && p.irsaliyeNo && <p className="text-xs text-ink-500" data-testid="einvoice-despatch-ref">Faturaya bağlanacak irsaliye: <span className="font-mono">{p.irsaliyeNo}</span></p>}

            {p.rateNote && (
              <div className="space-y-2" data-testid="einvoice-rate">
                <label className="block text-xs text-ink-500">Kur bilgisi
                  <select value={showRate ? '1' : '0'} onChange={(e) => changeShowRate(e.target.value === '1')} className={`${input} bg-white`} data-testid="einvoice-rate-show">
                    <option value="1">Kur bilgisi gözüksün</option>
                    <option value="0">Kur bilgisi gözükmesin</option>
                  </select>
                </label>
                {showRate && (
                  <textarea value={rateText} onChange={(e) => setRateText(e.target.value)} rows={2} maxLength={300} aria-label="Faturaya yazılacak kur bilgisi"
                    className={`${input} mt-0 resize-y`} data-testid="einvoice-rate-note" />
                )}
              </div>
            )}

            {foreign && (
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Belge türü" data-testid="einvoice-foreign-mode">
                {([['IHRACAT', 'İhracat', "Mal yurt dışına çıkıyor: Gümrük'e e-Fatura, KDV %0 (301)"], ['EARSIV', 'e-Arşiv', 'Hizmet ihracatı ya da yurt içinde teslim']] as const).map(([v, label, hint]) => (
                  <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)} disabled={!!p.edocument && p.edocument.status === 'ERROR'}
                    className={`text-left rounded-lg border px-3 py-2 text-sm ${mode === v ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600' : 'border-ink-200 bg-white hover:bg-ink-50'}`} data-testid={`einvoice-mode-${v.toLowerCase()}`}>
                    <span className="font-medium text-ink-800">{label}</span>
                    <span className="block text-[11px] text-ink-500">{hint}</span>
                  </button>
                ))}
              </div>
            )}
            {exporting ? (
              <div className="space-y-2 border-t border-brand-200 pt-2" data-testid="einvoice-export">
                <p className="text-sm text-ink-700">Fatura tipi: <span className="font-medium">İstisna · 301 Mal ihracatı</span> (KDV %0)</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-ink-500">Teslim şartı
                    <select value={exp.exportDeliveryTerms} onChange={e => setExp(x => ({ ...x, exportDeliveryTerms: e.target.value }))} className={`${input} bg-white ${touched && !exp.exportDeliveryTerms ? 'border-red-400' : ''}`} data-testid="einvoice-export-terms">
                      <option value="">Seçin</option>
                      {INCOTERMS.map(x => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-ink-500">Taşıma şekli
                    <select value={exp.exportTransportMode} onChange={e => setExp(x => ({ ...x, exportTransportMode: e.target.value }))} className={`${input} bg-white`} data-testid="einvoice-export-transport">
                      {TRANSPORT_MODES.map(x => <option key={x.code} value={x.code}>{x.name}</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-ink-500">Kap cinsi
                    <select value={exp.exportPackageType} onChange={e => setExp(x => ({ ...x, exportPackageType: e.target.value }))} className={`${input} bg-white`} data-testid="einvoice-export-package">
                      {PACKAGE_TYPES.map(x => <option key={x.code} value={x.code}>{x.name} ({x.code})</option>)}
                    </select>
                  </label>
                  <label className="text-xs text-ink-500">Kap adedi
                    <input value={exp.exportPackageCount} onChange={e => setExp(x => ({ ...x, exportPackageCount: e.target.value.replace(/\D/g, '') }))} inputMode="numeric" maxLength={7} placeholder="ör. 12"
                      className={`${input} ${touched && !(Number(exp.exportPackageCount) >= 1) ? 'border-red-400' : ''}`} data-testid="einvoice-export-count" />
                  </label>
                </div>
                {noGtip.length > 0 && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2" data-testid="einvoice-export-gtip">
                    12 haneli GTİP eksik kalemler (ürün kartına girip satışı yeniden kaydedin):
                    <ul className="mt-1 list-disc pl-4">
                      {noGtip.slice(0, 8).map(it => <li key={it.id}>{it.productId ? <a href={`/products/${it.productId}`} className="underline">{it.description}</a> : it.description}</li>)}
                    </ul>
                  </div>
                )}
                <label className="block text-xs text-ink-500">Faturaya yazılacak açıklama
                  <textarea value={tax.exemptionNote ?? legalNote({ ...exportTax, exemptionNote: null }, p.exemptionNotes ?? {}) ?? ''} rows={2} maxLength={1000}
                    onChange={e => setTax(x => ({ ...x, exemptionNote: e.target.value }))} className={`${input} bg-white resize-y`} data-testid="einvoice-export-note" />
                </label>
                <p className="text-[11px] text-ink-400">Fatura Gümrük&apos;ün posta kutusuna gider; gümrük beyannamesi bu faturayla açılır. Teslim ve kap bilgileri her kaleme yazılır.</p>
              </div>
            ) : sale ? (
              <EInvoiceTypeFields tax={tax} setTax={setTax} firmNotes={p.exemptionNotes ?? {}} types={types} showScenario={false}
                extra={(
                  <label className="text-xs text-ink-500">KDV oranı (%)
                    <input value={zeroVat ? '0' : vatRate} onChange={(e) => setVatRate(e.target.value)} disabled={zeroVat} inputMode="decimal"
                      className={`${input} bg-white disabled:bg-ink-50`} data-testid="einvoice-vat-rate" />
                  </label>
                )} />
            ) : (
              <p className="text-sm text-ink-700" data-testid="einvoice-type-return">Fatura tipi: <span className="font-medium">İade</span></p>
            )}
            {sale && totals && totalChanges && (
              <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2" data-testid="einvoice-total-change">
                Satış toplamı <span className="font-medium">{formatMoney(sale.total, sale.currency)}</span> → <span className="font-medium">{formatMoney(totals.total, sale.currency)}</span> olarak güncellenecek{totals.withheld > 0 ? ` (tevkif edilen KDV ${formatMoney(totals.withheld, sale.currency)})` : ''}. Cari bakiye de değişir.
              </p>
            )}
            {touched && problem && <p className="text-xs text-red-600" data-testid="einvoice-type-problem">{problem}</p>}

            {isReturn && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-ink-500">İade edilen fatura no
                  <input value={refNo} onChange={(e) => setRefNo(e.target.value.toUpperCase())} maxLength={40} placeholder="ör. FTR2026000000012"
                    className={`${input} font-mono ${touched && !refNo.trim() ? 'border-red-400' : ''}`} data-testid="einvoice-ref-no" />
                </label>
                <label className="text-xs text-ink-500">İade edilen fatura tarihi
                  <input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)}
                    className={`${input} ${touched && !refDate ? 'border-red-400' : ''}`} data-testid="einvoice-ref-date" />
                </label>
              </div>
            )}

            <MissingFieldsForm missing={missing} values={values} onChange={setValues} testId="ei-missing" />
            {touched && !inlineComplete(missing, values) && <p className="text-xs text-red-600">Eksik bilgileri doldurun.</p>}
            {blocking.length > 0 && <p className="text-xs text-red-600">Bağlantıdaki bilgiler tamamlanmadan gönderilemez.</p>}
            {error && <p className="text-sm text-red-600" role="alert" data-testid="einvoice-error">{error}</p>}

            <p className="text-xs text-ink-500" data-testid="einvoice-confirm">
              Belge {kindLabel} olarak entegratöre gönderilecek{note === 'REPLACES' ? '; açıklamaya "İrsaliye yerine geçer." yazılır' : ''}. Gönderildikten sonra {purchaseId ? 'iadenin' : 'satışın'} tutarı ve kalemleri değiştirilemez{purchaseId ? '' : '; düzeltme iade faturasıyla yapılır'}.
            </p>
          </>)}
        </div>

        <div className="px-5 py-3 border-t border-ink-100 flex flex-wrap justify-end gap-2">
          {result ? (<>
            {!sentOk && <button type="button" onClick={() => setResult(null)} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="ei-retry">Düzelt ve tekrar dene</button>}
            <button type="button" onClick={onClose} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="ei-close">Kapat</button>
          </>) : (<>
            <button type="button" onClick={onClose} disabled={busy} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`}>Vazgeç</button>
            {step === 'form' && (sale && kind !== 'EARSIV' && !exporting ? (
              // e-Fatura: senaryo gönder menüsünden seçilir (ticari fatura alıcı tarafından kabul / red edilebilir)
              <div className="relative">
                <button type="button" onClick={() => setMenu(m => !m)} disabled={busy || checking || blocking.length > 0} aria-haspopup="menu" aria-expanded={menu}
                  className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-confirm-yes">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {missing.some(isInline) ? 'Kaydet ve gönder' : 'Gönder'} <ChevronDown className="w-4 h-4" />
                </button>
                {menu && (
                  <div role="menu" className="absolute right-0 bottom-full mb-1 w-60 bg-white border border-ink-200 rounded-lg shadow-lg overflow-hidden z-10">
                    <button type="button" role="menuitem" onClick={() => void send('TEMEL')} className="w-full text-left px-3 py-2 text-sm hover:bg-ink-50" data-testid="einvoice-send-temel">
                      Temel fatura gönder
                    </button>
                    <button type="button" role="menuitem" onClick={() => void send('TICARI')} className="w-full text-left px-3 py-2 text-sm hover:bg-ink-50 border-t border-ink-100" data-testid="einvoice-send-ticari">
                      Ticari fatura gönder
                      <span className="block text-[11px] text-ink-400">Alıcı 8 gün içinde kabul ya da reddedebilir</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" onClick={() => void send(exporting ? 'IHRACAT' : 'TEMEL')} disabled={busy || checking || blocking.length > 0} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-confirm-yes">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {missing.some(isInline) ? 'Kaydet ve gönder' : exporting ? 'İhracat faturası gönder' : kind === 'EARSIV' ? 'e-Arşiv gönder' : 'Gönder'}
              </button>
            ))}
          </>)}
        </div>
      </div>
    </div>
  );
}
