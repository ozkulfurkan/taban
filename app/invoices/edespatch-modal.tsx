'use client';

// G-37: e-İrsaliye penceresi. Satış ekranından (satıştan sevk fişi açılır) ya da sevk fişi ekranından (fişin kendisi)
// açılır. Taşıma bilgileri (plaka, şoför) ve eksik müşteri / firma bilgileri tek pencerede girilir, e-İrsaliye
// entegratöre gider. Ardından e-Fatura tek tıkla gönderilir.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileCheck, FileDown, Loader2, Send, Truck, X } from '@/app/components/icons';
import { STATUS_LABEL, STATUS_TONE } from '@/app/invoices/einvoice-card';
import MissingFieldsForm, { inlineComplete, missingBody, type Missing, type MissingValues } from '@/app/components/missing-fields-form';
import { isPlate, isTckn, normalizePlate } from '@/lib/einvoice/validators';

type Doc = { id: string; documentNo: string; status: string; message: string | null; sentAt: string | null };
type Info = {
  configured: boolean; testMode: boolean; canSend: boolean; isReturn: boolean; invoiceLocked: boolean; irsaliyeNo: string | null;
  dispatch: { id: string; no: string; fromInvoice: boolean; date?: string | null; carrier: string | null; vehiclePlate: string | null; driverName: string | null; driverTckn: string | null; notes?: string | null; edocument: Doc | null } | null;
  missing: Missing[]; lines: { name: string; quantity: number; unit: string }[];
  plates: string[]; drivers: { name: string; tckn: string }[];
};

const LAST_KEY = 'edespatch_last_transport';
const toLocal = (d: Date) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const nowLocal = () => toLocal(new Date());

/** Sevk fişi önizlemesini (GET /api/dispatches/[id]/edespatch) pencere biçimine çevirir */
function fromDispatchPreview(p: any): Info {
  return {
    configured: !!p.configured, testMode: !!p.testMode, canSend: !!p.canSend, isReturn: false, invoiceLocked: false, irsaliyeNo: null,
    dispatch: p.dispatch ? { ...p.dispatch, fromInvoice: false, edocument: p.edocument ?? null } : null,
    // Taşıma eksikleri pencerede alan olarak girilir; listede yalnız müşteri / firma eksikleri kalır
    missing: (p.missing ?? []).filter((m: Missing) => m.key.startsWith('customer.') || m.key.startsWith('company.')),
    lines: p.lines ?? [], plates: p.plates ?? [], drivers: p.drivers ?? [],
  };
}

export default function EDespatchModal({ invoiceId, dispatchId, onClose, onSent, onSendInvoice }: {
  /** Satıştan (satışın kalemleriyle sevk fişi açılır) */
  invoiceId?: string;
  /** Mevcut sevk fişinden */
  dispatchId?: string;
  onClose: () => void;
  /** e-İrsaliye gönderildi (satış yeniden yüklenir) */
  onSent: () => void;
  /** "Şimdi e-Fatura gönder" (satışın e-Belge kartı gönderimi başlatır) */
  onSendInvoice?: () => void;
}) {
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState('');
  const [t, setT] = useState({ date: nowLocal(), carrier: '', vehiclePlate: '', driverName: '', driverTckn: '', notes: '' });
  const [values, setValues] = useState<MissingValues>({});
  const [missing, setMissing] = useState<Missing[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Doc & { dispatchId?: string; dispatchNo?: string } | null>(null);

  const fromDispatch = !invoiceId && !!dispatchId;
  const endpoint = fromDispatch ? `/api/dispatches/${dispatchId}/edespatch` : `/api/invoices/${invoiceId}/edespatch`;

  useEffect(() => {
    fetch(endpoint, { cache: 'no-store' })
      .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Bilgiler alınamadı'); return d; })
      .then(raw => {
        const d: Info = fromDispatch ? fromDispatchPreview(raw) : raw;
        setInfo(d);
        setMissing(d.missing ?? []);
        // Sevk fişinde fişin kendi bilgileri; satışta önce önceki deneme, yoksa son kullanılan taşıma bilgisi,
        // yoksa kayıtlı ilk plaka / şoför
        let last: any = null;
        try { last = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { /* yok */ }
        const prev = fromDispatch || d.dispatch?.fromInvoice ? d.dispatch : null;
        const fill = (v: string | null | undefined, ...rest: (string | null | undefined)[]) => v || rest.find(Boolean) || '';
        setT(x => ({
          ...x,
          date: fromDispatch && prev?.date && new Date(prev.date).getTime() > Date.now() ? toLocal(new Date(prev.date)) : x.date,
          carrier: fill(prev?.carrier, fromDispatch ? '' : last?.carrier),
          vehiclePlate: fill(prev?.vehiclePlate, last?.vehiclePlate, d.plates[0]),
          driverName: fill(prev?.driverName, last?.driverName, d.drivers[0]?.name),
          driverTckn: fill(prev?.driverTckn, last?.driverTckn, d.drivers[0]?.tckn),
          notes: fromDispatch ? prev?.notes ?? '' : x.notes,
        }));
      })
      .catch(e => setLoadError(e.message));
  }, [endpoint, fromDispatch]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const plate = normalizePlate(t.vehiclePlate);
  const tckn = t.driverTckn.replace(/\D/g, '');
  const transportErrors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!isPlate(plate)) e.vehiclePlate = 'Geçerli bir plaka girin (ör. 34 ABC 123)';
    if (!t.driverName.trim()) e.driverName = 'Şoförün adını girin';
    if (!isTckn(tckn)) e.driverTckn = 'Geçerli bir TC Kimlik No girin (11 hane)';
    return e;
  }, [plate, tckn, t.driverName]);
  const [touched, setTouched] = useState(false);

  const pickDriver = (name: string) => {
    const d = info?.drivers.find(x => x.name === name);
    setT(x => ({ ...x, driverName: name, driverTckn: d ? d.tckn : x.driverTckn }));
  };

  const send = async () => {
    setTouched(true);
    if (Object.keys(transportErrors).length || !inlineComplete(missing, values)) return;
    setBusy(true); setError('');
    try {
      const transport = { ...t, vehiclePlate: plate, driverTckn: tckn, date: t.date ? new Date(t.date).toISOString() : undefined };
      const r = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transport, ...missingBody(values) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422) { setMissing((d.missing ?? []).filter((m: Missing) => !m.key.startsWith('dispatch.'))); setError(d.error || 'Eksik bilgiler var'); return; }
      if (!r.ok && !d?.id) { setError(d.error || 'Gönderilemedi'); return; }
      try { localStorage.setItem(LAST_KEY, JSON.stringify({ carrier: t.carrier, vehiclePlate: plate, driverName: t.driverName, driverTckn: tckn })); } catch { /* yok */ }
      setResult(d);
      onSent();
    } finally { setBusy(false); }
  };

  const sentOk = result && result.status !== 'ERROR';
  const input = 'mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm';
  const err = (k: string) => touched && transportErrors[k] ? <span className="block mt-0.5 text-[11px] text-red-600" data-testid={`ed-err-${k}`}>{transportErrors[k]}</span> : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="ed-title" data-testid="edespatch-modal">
      <div className="absolute inset-0 bg-black/40" onClick={() => !busy && onClose()} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 id="ed-title" className="text-white font-semibold text-base flex items-center gap-2"><Truck className="w-5 h-5" /> {fromDispatch ? `e-İrsaliye gönder${info?.dispatch?.no ? ` · ${info.dispatch.no}` : ''}` : 'e-İrsaliye kes'}</h3>
          <button type="button" onClick={onClose} disabled={busy} className="text-white/80 hover:text-white" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {loadError && <p className="text-sm text-red-600" role="alert">{loadError}</p>}
          {!info && !loadError && <p className="text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yükleniyor…</p>}

          {info && !info.configured && (
            <p className="text-sm text-ink-600">e-İrsaliye göndermek için <Link href="/settings/efatura?tab=entegrator" className="text-brand-700 hover:underline">entegratör bilgilerini girin</Link>.</p>
          )}
          {info && info.configured && !info.canSend && <p className="text-sm text-ink-600">e-İrsaliyeyi yalnız firma yöneticisi gönderebilir.</p>}

          {info && info.configured && info.canSend && result && (
            <div className="space-y-3" data-testid="ed-result">
              <div className={`rounded-lg p-3 text-sm border ${sentOk ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <p className="flex flex-wrap items-center gap-2 font-medium text-ink-800">
                  <FileCheck className="w-4 h-4 text-brand-600" /> e-İrsaliye <span className="font-mono" data-testid="ed-result-no">{result.documentNo}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_TONE[result.status] ?? 'bg-ink-100'}`} data-testid="ed-result-status">{STATUS_LABEL[result.status] ?? result.status}</span>
                </p>
                {result.message && <p className={`mt-1 ${sentOk ? 'text-ink-600' : 'text-red-700'}`}>{result.message}</p>}
                {result.dispatchId && <p className="mt-1 text-xs text-ink-500">Sevk fişi: <Link href={`/sevkiyat/${result.dispatchId}`} className="text-brand-700 hover:underline">{result.dispatchNo}</Link></p>}
              </div>
              {sentOk && <div className="flex flex-wrap gap-2">
                <a href={`/api/einvoice/${result.id}/pdf`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border border-ink-200 hover:bg-ink-50"><FileDown className="w-4 h-4" /> İrsaliye PDF</a>
              </div>}
            </div>
          )}

          {info && info.configured && info.canSend && !result && (<>
            {info.testMode && <p className="text-xs font-medium px-2 py-1 rounded-lg bg-amber-100 text-amber-800 inline-block" data-testid="ed-test-mode">Test ortamına gönderilir</p>}
            {info.invoiceLocked && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">Bu satışın e-Faturası zaten gönderildi; irsaliye kesilir ama faturaya bağlanamaz.</p>}
            {info.dispatch?.edocument?.status === 'ERROR' && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2" data-testid="ed-prev-error">Önceki deneme hata aldı: {info.dispatch.edocument.message}</p>}

            <div>
              <p className="text-xs font-semibold text-ink-500 mb-1">Sevk edilecek kalemler ({fromDispatch ? 'fişten' : 'satıştan'})</p>
              <ul className="text-sm text-ink-700 divide-y divide-ink-100 border border-ink-100 rounded-lg max-h-32 overflow-y-auto" data-testid="ed-lines">
                {info.lines.map((l, i) => <li key={i} className="px-3 py-1.5 flex justify-between gap-3"><span className="min-w-0 truncate">{l.name}</span><span className="shrink-0 text-ink-500">{l.quantity.toLocaleString('tr-TR')} {l.unit}</span></li>)}
              </ul>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-ink-500">Sevk tarihi ve saati
                <input type="datetime-local" value={t.date} onChange={e => setT(x => ({ ...x, date: e.target.value }))} className={input} data-testid="ed-date" />
              </label>
              <label className="text-xs text-ink-500">Taşıyıcı (isteğe bağlı)
                <input value={t.carrier} onChange={e => setT(x => ({ ...x, carrier: e.target.value }))} maxLength={100} placeholder="ör. kendi aracımız" className={input} data-testid="ed-carrier" />
              </label>
              <label className="text-xs text-ink-500">Araç plakası
                <input list="ed-plates" value={t.vehiclePlate} onChange={e => setT(x => ({ ...x, vehiclePlate: e.target.value.toLocaleUpperCase('tr') }))} maxLength={20} placeholder="34 ABC 123"
                  className={`${input} ${touched && transportErrors.vehiclePlate ? 'border-red-400' : ''}`} data-testid="ed-plate" />
                <datalist id="ed-plates">{info.plates.map(p => <option key={p} value={p} />)}</datalist>
                {err('vehiclePlate')}
              </label>
              <label className="text-xs text-ink-500">Şoför adı soyadı
                <input list="ed-drivers" value={t.driverName} onChange={e => pickDriver(e.target.value)} maxLength={100}
                  className={`${input} ${touched && transportErrors.driverName ? 'border-red-400' : ''}`} data-testid="ed-driver" />
                <datalist id="ed-drivers">{info.drivers.map(d => <option key={d.tckn} value={d.name} />)}</datalist>
                {err('driverName')}
              </label>
              <label className="text-xs text-ink-500">Şoför TC Kimlik No
                <input inputMode="numeric" maxLength={11} value={t.driverTckn} onChange={e => setT(x => ({ ...x, driverTckn: e.target.value.replace(/\D/g, '') }))}
                  className={`${input} ${touched && transportErrors.driverTckn ? 'border-red-400' : ''}`} data-testid="ed-tckn" />
                {err('driverTckn')}
              </label>
              <label className="text-xs text-ink-500">Not (isteğe bağlı)
                <input value={t.notes} onChange={e => setT(x => ({ ...x, notes: e.target.value }))} maxLength={500} className={input} data-testid="ed-notes" />
              </label>
            </div>
            {info.plates.length === 0 && <p className="text-[11px] text-ink-400">Plaka ve şoförleri <Link href="/settings/efatura?tab=irsaliye" className="text-brand-700 hover:underline">E-Fatura Ayarları → E-İrsaliye</Link>&apos;ye kaydederseniz burada seçilir.</p>}

            <MissingFieldsForm missing={missing} values={values} onChange={setValues} testId="ed-missing" />
            {touched && !inlineComplete(missing, values) && <p className="text-xs text-red-600">Eksik bilgileri doldurun.</p>}
            {error && <p className="text-sm text-red-600" role="alert" data-testid="ed-error">{error}</p>}
            <p className="text-xs text-ink-500">Fiyatsız gönderilir. Gönderildikten sonra {fromDispatch ? 'fiş' : 'satışın kalemleri'} değiştirilemez; düzeltme için irsaliye GİB portalında silinir.</p>
          </>)}
        </div>

        <div className="px-5 py-3 border-t border-ink-100 flex flex-wrap justify-end gap-2">
          {result ? (<>
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-ink-200 text-ink-700 hover:bg-ink-50" data-testid="ed-close">Kapat</button>
            {sentOk && onSendInvoice && !info?.invoiceLocked && (
              <button type="button" onClick={onSendInvoice} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white" data-testid="ed-send-invoice">
                <Send className="w-4 h-4" /> Şimdi e-Fatura / e-Arşiv gönder
              </button>
            )}
            {!sentOk && <button type="button" onClick={() => setResult(null)} className="px-4 py-2 rounded-lg text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white" data-testid="ed-retry">Düzelt ve tekrar dene</button>}
          </>) : (<>
            <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-ink-200 text-ink-700 hover:bg-ink-50">Vazgeç</button>
            {info?.configured && info.canSend && (
              <button type="button" onClick={() => void send()} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-60" data-testid="ed-send">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} e-İrsaliyeyi gönder
              </button>
            )}
          </>)}
        </div>
      </div>
    </div>
  );
}
