'use client';

// Satış detayındaki "e-Belge → e-Fatura / e-Arşiv" penceresi: tür, test ortamı, iade referansı, eksik müşteri / firma
// bilgileri, irsaliyesiz satış uyarısı (G-37), onay ve sonuç tek pencerede. Gönderilen belgenin durumu e-Belge kartında.
import { useCallback, useEffect, useRef, useState } from 'react';
import { toDateInputValue } from '@/lib/time';
import { AlertTriangle, FileCheck, FileDown, Loader2, Send, X } from '@/app/components/icons';
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, type EInvoicePreview } from '@/app/invoices/einvoice-card';
import MissingFieldsForm, { inlineComplete, isInline, missingBody, type Missing, type MissingValues } from '@/app/components/missing-fields-form';

type DespatchNote = 'REPLACES' | 'NONE';
type Result = { id: string; kind: string; documentNo: string; status: string; message: string | null };

/** İrsaliyesi olmayan satışın e-Faturası öncesi uyarı gerekir mi (iade hariç; ayarlardan kapatılabilir) */
export function needsDespatchWarning(p: EInvoicePreview, isReturn: boolean) {
  return !isReturn && (p.warnNoDespatch ?? true) && !p.irsaliyeNo && !p.edocument;
}

export default function EInvoiceModal({ invoiceId, purchaseId, isReturn, preview, initialRef, autoSend, onClose, onChanged, onDespatch }: {
  /** Satış */
  invoiceId?: string;
  /** Tedarikçiye iade (alıcı tedarikçi) */
  purchaseId?: string;
  isReturn: boolean;
  preview: EInvoicePreview;
  /** İade: formdan gelen iade edilen fatura no / tarihi */
  initialRef?: { no: string; date: string };
  /** Formda "e-belge olarak gönder" ya da e-İrsaliye penceresinden "Şimdi e-Fatura gönder": sorulacak bir şey yoksa onaysız gönderir */
  autoSend?: boolean;
  onClose: () => void;
  /** Belge gönderildi / bilgiler kaydedildi (satış ve önizleme yeniden yüklenir) */
  onChanged: () => void;
  /** İrsaliyesiz satış uyarısında "Önce e-İrsaliye kes" */
  onDespatch?: () => void;
}) {
  const p = preview;
  const [missing, setMissing] = useState<Missing[]>(p.missing ?? []);
  const [values, setValues] = useState<MissingValues>({});
  const [refNo, setRefNo] = useState(initialRef?.no || p.edocument?.refDocumentNo || '');
  const [refDate, setRefDate] = useState(initialRef?.date || (p.edocument?.refDate ? toDateInputValue(new Date(p.edocument.refDate)) : ''));
  const [step, setStep] = useState<'despatch' | 'form'>(() => (needsDespatchWarning(p, isReturn) ? 'despatch' : 'form'));
  const [note, setNote] = useState<DespatchNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const autoDone = useRef(false);

  const kind = p.edocument?.kind ?? p.kind;
  const endpoint = purchaseId ? `/api/purchases/${purchaseId}/einvoice` : `/api/invoices/${invoiceId}/einvoice`;
  const owner = purchaseId ? { purchaseId } : { invoiceId };
  const party = purchaseId ? 'Tedarikçi' : 'Müşteri';
  const kindLabel = kind ? KIND_LABEL[kind] : 'e-Fatura / e-Arşiv';
  const blocking = missing.filter(m => !isInline(m));
  const refOk = !isReturn || (!!refNo.trim() && !!refDate);

  const send = useCallback(async () => {
    setTouched(true);
    if (blocking.length || !refOk || !inlineComplete(missing, values)) return;
    setBusy(true); setError('');
    try {
      // Önce pencerede girilen eksik bilgiler müşteriye / firmaya kaydedilir
      if (missing.some(isInline)) {
        const r = await fetch('/api/einvoice/missing', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...owner, ...missingBody(values) }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { setError(d.error || 'Bilgiler kaydedilemedi'); return; }
        setMissing([]); setValues({});
        onChanged();
      }
      const r = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isReturn ? { refDocumentNo: refNo.trim(), refDate } : note === 'REPLACES' ? { despatchNote: note } : {}),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422) { setMissing(d.missing ?? []); setError(d.error || 'Eksik bilgiler var'); return; }
      if (!r.ok && !d?.id) { setError(d.error || 'Gönderilemedi'); return; }
      setResult(d);
      onChanged();
    } finally { setBusy(false); }
  }, [blocking.length, refOk, missing, values, endpoint, purchaseId, invoiceId, isReturn, refNo, refDate, note, onChanged]);

  // Sorulacak bir şey yoksa (eksik, uyarı, iade referansı) onaysız gönderilir
  useEffect(() => {
    if (!autoSend || autoDone.current) return;
    autoDone.current = true;
    if (!missing.length && step === 'form' && refOk) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
              {kind ? `${party} ${kind === 'EFATURA' ? 'e-Fatura mükellefi: e-Fatura' : 'mükellef değil: e-Arşiv'} gönderilecek.` : 'Tür, gönderimde mükellef sorgusuyla seçilir.'}
            </p>
            {p.testMode && <p className="text-xs font-medium px-2 py-1 rounded-lg bg-amber-100 text-amber-800 inline-block" data-testid="einvoice-test-mode">Test ortamına gönderilir, GİB&apos;e gitmez</p>}
            {p.edocument?.status === 'ERROR' && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2" data-testid="ei-prev-error">Önceki deneme hata aldı: {p.edocument.message}</p>}
            {!isReturn && p.irsaliyeNo && <p className="text-xs text-ink-500" data-testid="einvoice-despatch-ref">Faturaya bağlanacak irsaliye: <span className="font-mono">{p.irsaliyeNo}</span></p>}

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
            {step === 'form' && (
              <button type="button" onClick={() => void send()} disabled={busy || blocking.length > 0} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-confirm-yes">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {missing.some(isInline) ? 'Kaydet ve gönder' : 'Gönder'}
              </button>
            )}
          </>)}
        </div>
      </div>
    </div>
  );
}
