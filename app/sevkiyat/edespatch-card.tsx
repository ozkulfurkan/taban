'use client';

// Sevk fişi detayındaki e-İrsaliye kartı: gönderim (eksik listesiyle), durum, PDF, UBL XML.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, FileCheck, FileDown, Loader2, RefreshCw, Send } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { STATUS_LABEL, STATUS_TONE, LOCKING_STATUSES } from '@/app/invoices/einvoice-card';
import MissingFieldsForm, { inlineComplete, isInline, missingBody, type MissingValues } from '@/app/components/missing-fields-form';

type Doc = { id: string; documentNo: string; uuid: string; status: string; message: string | null; sentAt: string | null };
type Missing = { key: string; label: string; href: string; suggest?: string };
type Preview = { configured: boolean; testMode: boolean; missing: Missing[]; canSend: boolean; edocument: Doc | null };

/** e-İrsaliyesi gönderilmiş fişi silerken sorulan onay */
export const GIB_DESPATCH_DELETE_CONFIRM = 'Bu sevk fişinin e-İrsaliyesi gönderildi.\n\nİrsaliyeyi GİB / entegratör portalında sildiniz mi? Evet derseniz fiş silinir; e-İrsaliye kaydı "Portalda silindi" olarak geçmişte kalır.';

export const despatchLocked = (doc?: { status: string } | null) => !!doc && LOCKING_STATUSES.includes(doc.status);

export default function EDespatchCard({ dispatchId, onChange }: { dispatchId: string; onChange: () => void }) {
  const [p, setP] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Missing[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [values, setValues] = useState<MissingValues>({});
  const [savingMissing, setSavingMissing] = useState(false);
  const refreshed = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/dispatches/${dispatchId}/edespatch`);
    if (!r.ok) return null;
    const d = await r.json();
    setP(d);
    setMissing(d.missing ?? []);
    return d as Preview;
  }, [dispatchId]);

  const refresh = useCallback(async (docId: string, quiet = false) => {
    if (!quiet) { setBusy('refresh'); setError(''); }
    try {
      const r = await fetch(`/api/einvoice/${docId}/refresh`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok && !quiet) setError(d.error || 'Durum okunamadı');
      await load();
    } finally { if (!quiet) setBusy(null); }
  }, [load]);

  // Açılışta gönderilmiş belgenin durumu entegratörden bir kez sessizce okunur
  useEffect(() => {
    void load().then((d) => {
      if (refreshed.current || d?.edocument?.status !== 'SENT') return;
      refreshed.current = true;
      void refresh(d.edocument.id, true);
    });
  }, [load, refresh]);

  const send = async () => {
    setBusy('send'); setError(''); setConfirm(false);
    try {
      const r = await fetch(`/api/dispatches/${dispatchId}/edespatch`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422) setMissing(d.missing ?? []);
      else if (!r.ok && !d?.id) setError(d.error || 'Gönderilemedi');
      await load();
      onChange();
    } finally { setBusy(null); }
  };

  // G-37: eksik müşteri / firma bilgileri kartta girilir
  const saveMissing = async () => {
    setSavingMissing(true); setError('');
    try {
      const r = await fetch('/api/einvoice/missing', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dispatchId, ...missingBody(values) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Kaydedilemedi'); return; }
      setValues({});
      await load();
    } finally { setSavingMissing(false); }
  };

  if (!p) return null;
  const doc = p.edocument;
  if (!doc && !p.configured) {
    return p.canSend ? (
      <div className="bg-white rounded-xl border border-ink-200 p-4 text-sm text-ink-500 flex items-center gap-2" data-testid="edespatch-card">
        <FileCheck className="w-4 h-4 text-ink-400" />
        e-İrsaliye göndermek için <Link href="/settings/efatura?tab=entegrator" className="text-brand-700 hover:underline">entegratör bilgilerini girin</Link>.
      </div>
    ) : null;
  }

  const canRetry = doc && ['ERROR', 'REJECTED', 'CANCELLED', 'PORTAL_DELETED'].includes(doc.status);
  const showSend = p.canSend && (!doc || canRetry);
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-60';

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-4 space-y-3" data-testid="edespatch-card">
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck className="w-5 h-5 text-brand-600" />
        <h3 className="font-semibold text-ink-800">e-İrsaliye</h3>
        {doc && <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_TONE[doc.status] ?? 'bg-ink-100'}`} data-testid="edespatch-status">{STATUS_LABEL[doc.status] ?? doc.status}</span>}
        {p.testMode && <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800" title="Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri">Test ortamı</span>}
        {!doc && <span className="text-sm text-ink-500">Fiyatsız gönderilir. Müşteri e-İrsaliye kullanıcısı değilse de gönderilebilir; entegratör iletir.</span>}
      </div>

      {doc && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-sm">
          <div><dt className="text-xs text-ink-400">Belge No</dt><dd className="font-mono text-ink-800" data-testid="edespatch-no">{doc.documentNo}</dd></div>
          <div className="min-w-0"><dt className="text-xs text-ink-400">ETTN (UUID)</dt><dd className="font-mono text-xs text-ink-600 break-all">{doc.uuid}</dd></div>
          {doc.sentAt && <div><dt className="text-xs text-ink-400">Gönderim</dt><dd className="text-ink-700">{formatDate(doc.sentAt)}</dd></div>}
          {doc.message && <div className="sm:col-span-3"><dt className="text-xs text-ink-400">Entegratör mesajı</dt><dd className={doc.status === 'ERROR' || doc.status === 'REJECTED' ? 'text-red-700' : 'text-ink-700'} data-testid="edespatch-message">{doc.message}</dd></div>}
        </dl>
      )}

      {missing.length > 0 && showSend && (
        <div className="space-y-2">
          <MissingFieldsForm missing={missing} values={values} onChange={setValues} testId="edespatch-missing"
            linkFor={(m) => (m.key.startsWith('dispatch.') ? `/sevkiyat/${dispatchId}/duzenle` : m.href)} />
          {missing.some(isInline) && (
            <button type="button" disabled={savingMissing || !inlineComplete(missing, values)} onClick={() => void saveMissing()}
              className={`${btn} bg-amber-600 hover:bg-amber-700 text-white`} data-testid="edespatch-missing-save">
              {savingMissing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCheck className="w-4 h-4" />} Bilgileri kaydet
            </button>
          )}
        </div>
      )}

      {error && <p className="text-sm text-red-600" role="alert" data-testid="edespatch-error">{error}</p>}

      {confirm ? (
        <div className="rounded-lg bg-brand-50 border border-brand-200 p-3 text-sm text-ink-800 space-y-2" data-testid="edespatch-confirm">
          <p>Sevk fişi e-İrsaliye olarak {p.testMode ? <b>test ortamına</b> : 'GİB\'e'} gönderilecek. Gönderildikten sonra fiş değiştirilemez; düzeltme için irsaliye GİB portalında silinip yeni fiş kesilir.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void send()} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="edespatch-confirm-yes"><Send className="w-4 h-4" /> Gönder</button>
            <button type="button" onClick={() => setConfirm(false)} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`}>Vazgeç</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {showSend && (
            <button type="button" disabled={!!busy || missing.length > 0}
              onClick={() => (doc?.status === 'ERROR' ? void send() : setConfirm(true))}
              className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="edespatch-send">
              {busy === 'send' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {doc?.status === 'ERROR' ? 'Tekrar gönder' : 'e-İrsaliye olarak gönder'}
            </button>
          )}
          {doc && !['QUEUED', 'ERROR', 'PORTAL_DELETED'].includes(doc.status) && (<>
            <button type="button" disabled={!!busy} onClick={() => void refresh(doc.id)} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="edespatch-refresh">
              {busy === 'refresh' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Durumu yenile
            </button>
            <a href={`/api/einvoice/${doc.id}/pdf`} target="_blank" rel="noopener" className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="edespatch-pdf">
              <FileDown className="w-4 h-4" /> PDF
            </a>
            <a href={`/api/einvoice/${doc.id}/xml`} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="edespatch-xml" title="GİB'deki resmi UBL XML">
              <FileDown className="w-4 h-4" /> XML
            </a>
          </>)}
        </div>
      )}
    </div>
  );
}
