'use client';

// Sevk fişi detayındaki e-İrsaliye kartı: durum, PDF, UBL XML. Gönderim (taşıma ve eksik bilgilerle) pencerede yapılır;
// kart sade kalır.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FileCheck, FileDown, Loader2, RefreshCw, Send } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { AWAITING_SIGN_NOTE, awaitingPortalSign } from '@/lib/einvoice/codes';
import { STATUS_LABEL, STATUS_TONE, LOCKING_STATUSES } from '@/app/invoices/einvoice-card';
import EDespatchModal from '@/app/invoices/edespatch-modal';

type Doc = { id: string; documentNo: string; uuid: string; status: string; message: string | null; sentAt: string | null };
type Missing = { key: string; label: string; href: string; suggest?: string };
type Preview = { configured: boolean; testMode: boolean; missing: Missing[]; canSend: boolean; edocument: Doc | null };

/** e-İrsaliyesi gönderilmiş fişi silerken sorulan onay */
export const GIB_DESPATCH_DELETE_CONFIRM = 'Bu sevk fişinin e-İrsaliyesi gönderildi.\n\nİrsaliyeyi GİB / entegratör portalında sildiniz mi? Evet derseniz fiş silinir; e-İrsaliye kaydı "Portalda silindi" olarak geçmişte kalır.';

export const despatchLocked = (doc?: { status: string } | null) => !!doc && LOCKING_STATUSES.includes(doc.status);

export default function EDespatchCard({ dispatchId, onChange, onSendInvoice }: {
  dispatchId: string;
  onChange: () => void;
  /** Pencerede e-İrsaliye gönderildikten sonra "Şimdi e-Fatura gönder" (sayfa karar verir) */
  onSendInvoice?: () => void;
}) {
  const [p, setP] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const refreshed = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/dispatches/${dispatchId}/edespatch`);
    if (!r.ok) return null;
    const d = await r.json();
    setP(d);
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
      {doc && doc.status === 'SENT' && awaitingPortalSign(doc.message) && <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800" data-testid="edoc-awaiting-sign">{AWAITING_SIGN_NOTE}</p>}

      {showSend && p.missing.length > 0 && (
        <p className="text-xs text-ink-500" data-testid="edespatch-missing-note">Gönderirken {p.missing.length} bilgi istenecek ({p.missing.slice(0, 3).map(m => m.label.replace(/ \(.*\)$/, '').toLocaleLowerCase('tr')).join(', ')}{p.missing.length > 3 ? '…' : ''}).</p>
      )}

      {error && <p className="text-sm text-red-600" role="alert" data-testid="edespatch-error">{error}</p>}

      <div className="flex flex-wrap gap-2">
          {showSend && (
            <button type="button" disabled={!!busy} onClick={() => setOpen(true)}
              className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="edespatch-send">
              <Send className="w-4 h-4" /> {doc?.status === 'ERROR' ? 'Tekrar gönder' : 'e-İrsaliye olarak gönder'}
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

      {open && (
        <EDespatchModal dispatchId={dispatchId}
          onClose={() => { setOpen(false); void load(); }}
          onSent={() => { void load(); onChange(); }}
          onSendInvoice={onSendInvoice ? () => { setOpen(false); onSendInvoice(); } : undefined} />
      )}
    </div>
  );
}
