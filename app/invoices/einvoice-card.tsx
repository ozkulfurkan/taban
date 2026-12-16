'use client';

// Satış detayındaki e-Belge kartı: gönderilmiş belgenin durumu, PDF / XML, e-Arşiv iptali. Gönderim e-Fatura penceresinde
// (app/invoices/einvoice-modal.tsx), satış başlığındaki "e-Belge" menüsünden açılır.
import { useState } from 'react';
import { CheckCircle, FileCheck, Loader2, RefreshCw, Send, X, FileDown } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { AWAITING_SIGN_NOTE, awaitingPortalSign } from '@/lib/einvoice/codes';

type Doc = { id: string; kind: string; profile?: string | null; documentNo: string; uuid: string; status: string; message: string | null; sentAt: string | null; refDocumentNo: string | null; refDate: string | null };
type Missing = { key: string; label: string; href: string; suggest?: string };
/** GET /api/invoices/[id]/einvoice */
export type EInvoicePreview = {
  configured: boolean; kind: 'EFATURA' | 'EARSIV' | null; missing: Missing[]; needsRef: boolean; canSend: boolean; edocument: Doc | null;
  testMode?: boolean; irsaliyeNo?: string | null; warnNoDespatch?: boolean;
  /** Satış penceresinde tür seçimi ve tutar önizlemesi (tedarikçiye iadede yok) */
  customerId?: string;
  sale?: {
    subtotal: number; vatRate: number; vatAmount: number; total: number; currency: string;
    einvoiceScenario: string | null; einvoiceType: string | null; exemptionCode: string | null;
    withholdingCode: string | null; withholdingRate: number | null; exemptionNote: string | null;
    exportDeliveryTerms?: string | null; exportTransportMode?: string | null; exportPackageType?: string | null; exportPackageCount?: number | null;
  };
  /** Yurt dışı müşteri: pencerede İhracat (Gümrük'e e-Fatura) ya da e-Arşiv seçilir */
  isForeign?: boolean;
  /** Satış kalemleri (İhracat'ta GTİP kontrolü) */
  items?: Array<{ id: string; description: string; productId: string | null; gtip: string | null }>;
  /** Dövizli satışta kur açıklaması önerisi */
  rateNote?: string | null;
  exemptionNotes?: Record<string, string> | null;
};

export const KIND_LABEL: Record<string, string> = { EFATURA: 'e-Fatura', EARSIV: 'e-Arşiv', EIRSALIYE: 'e-İrsaliye' };
export const STATUS_LABEL: Record<string, string> = {
  QUEUED: 'Gönderiliyor', DRAFT: 'Taslak', SENT: 'Gönderildi', ACCEPTED: 'Kabul edildi',
  REJECTED: 'Reddedildi', ERROR: 'Hata', CANCELLED: 'İptal edildi', PORTAL_DELETED: 'Portalda silindi',
};
/** Bu durumlardaki e-belge satışı kilitler (lib/einvoice/lock.ts ile aynı) */
export const LOCKING_STATUSES = ['QUEUED', 'DRAFT', 'SENT', 'ACCEPTED'];
/** e-Belgeli satışı silerken sorulan onay */
export const GIB_DELETE_CONFIRM = {
  title: 'Bu faturayı GİB portal üzerinden sildiniz mi?',
  message: 'e-Belgesi gönderilmiş satış ancak belge GİB / entegratör portalında silindiyse silinmelidir.\n\nEvet derseniz satış, stok ve cari hareketleriyle birlikte silinir; e-belge kaydı "Portalda silindi" olarak geçmişte kalır.',
  yes: 'Evet, sildim',
  no: 'Hayır',
};
export const STATUS_TONE: Record<string, string> = {
  QUEUED: 'bg-ink-100 text-ink-700', DRAFT: 'bg-ink-100 text-ink-700', SENT: 'bg-sky-100 text-sky-800',
  ACCEPTED: 'bg-emerald-100 text-emerald-800', REJECTED: 'bg-red-100 text-red-700', ERROR: 'bg-red-100 text-red-700', CANCELLED: 'bg-amber-100 text-amber-800',
  PORTAL_DELETED: 'bg-ink-100 text-ink-500',
};

/** Hata alan / reddedilen / iptal edilen belge yeniden gönderilebilir */
export const RETRY_STATUSES = ['ERROR', 'REJECTED', 'CANCELLED'];

/** Satış detayındaki e-Belge kartı: yalnız gönderilmiş (ya da hata almış) belge varken görünür. Gönderim pencerede. */
export default function EInvoiceCard({ preview: p, onChange, onResend, testId = 'einvoice-card', title = 'e-Belge' }: {
  preview: EInvoicePreview | null;
  testId?: string;
  title?: string;
  /** Durum değişti (satış ve önizleme yeniden yüklenir) */
  onChange: () => void;
  /** "Tekrar gönder": e-Fatura penceresini açar */
  onResend: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);

  const doc = p?.edocument ?? null;
  const act = async (kind: 'refresh' | 'cancel') => {
    if (!doc) return;
    setBusy(kind); setError(''); setConfirmCancel(false);
    try {
      const r = await fetch(`/api/einvoice/${doc.id}/${kind}`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error || 'İşlem yapılamadı');
      onChange();
    } finally { setBusy(null); }
  };

  if (!p || !doc) return null;
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-60';

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-4 space-y-3" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck className="w-5 h-5 text-brand-600" />
        <h3 className="font-semibold text-ink-800">{title}</h3>
        {(KIND_LABEL[doc.kind] ?? doc.kind) !== title && <span className="text-sm font-medium text-ink-700" data-testid="einvoice-kind">{KIND_LABEL[doc.kind] ?? doc.kind}{doc.profile === 'TICARIFATURA' ? ' (Ticari)' : ''}</span>}
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_TONE[doc.status] ?? 'bg-ink-100'}`} data-testid="einvoice-status">{STATUS_LABEL[doc.status] ?? doc.status}</span>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-sm">
        <div><dt className="text-xs text-ink-400">Belge No</dt><dd className="font-mono text-ink-800" data-testid="einvoice-no">{doc.documentNo}</dd></div>
        <div className="min-w-0"><dt className="text-xs text-ink-400">ETTN (UUID)</dt><dd className="font-mono text-xs text-ink-600 break-all">{doc.uuid}</dd></div>
        {doc.sentAt && <div><dt className="text-xs text-ink-400">Gönderim</dt><dd className="text-ink-700">{formatDate(doc.sentAt)}</dd></div>}
        {doc.refDocumentNo && <div><dt className="text-xs text-ink-400">İade edilen belge</dt><dd className="text-ink-700">{doc.refDocumentNo}{doc.refDate ? ` · ${formatDate(doc.refDate)}` : ''}</dd></div>}
        {doc.message && <div className="sm:col-span-3"><dt className="text-xs text-ink-400">Entegratör mesajı</dt><dd className={doc.status === 'ERROR' || doc.status === 'REJECTED' ? 'text-red-700' : 'text-ink-700'} data-testid="einvoice-message">{doc.message}</dd></div>}
      </dl>

{doc.status === 'SENT' && awaitingPortalSign(doc.message) && <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800" data-testid="edoc-awaiting-sign">{AWAITING_SIGN_NOTE}</p>}
      {error && <p className="text-sm text-red-600" role="alert" data-testid="einvoice-error">{error}</p>}

      {confirmCancel ? (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-ink-800 space-y-2" data-testid="einvoice-cancel-confirm">
          <p>{doc.documentNo} numaralı e-Arşiv faturası iptal edilecek. İptalden sonra belgeyi düzenleyip yeniden gönderebilirsiniz.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void act('cancel')} className={`${btn} bg-red-600 hover:bg-red-700 text-white`} data-testid="einvoice-cancel-yes"><X className="w-4 h-4" /> İptal et</button>
            <button type="button" onClick={() => setConfirmCancel(false)} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`}>Vazgeç</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {p.canSend && p.configured && RETRY_STATUSES.includes(doc.status) && (
            <button type="button" disabled={!!busy} onClick={onResend} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-send">
              <Send className="w-4 h-4" /> Tekrar gönder
            </button>
          )}
          {!['QUEUED', 'ERROR'].includes(doc.status) && (<>
            <button type="button" disabled={!!busy} onClick={() => void act('refresh')} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="einvoice-refresh">
              {busy === 'refresh' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Durumu yenile
            </button>
            <a href={`/api/einvoice/${doc.id}/pdf`} target="_blank" rel="noopener" className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="einvoice-pdf">
              <FileDown className="w-4 h-4" /> PDF
            </a>
            <a href={`/api/einvoice/${doc.id}/xml`} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`} data-testid="einvoice-xml" title="GİB'deki resmi UBL XML">
              <FileDown className="w-4 h-4" /> XML
            </a>
          </>)}
          {p.canSend && doc.kind === 'EARSIV' && ['SENT', 'ACCEPTED'].includes(doc.status) && (
            <button type="button" disabled={!!busy} onClick={() => setConfirmCancel(true)} className={`${btn} border border-red-200 text-red-700 hover:bg-red-50`} data-testid="einvoice-cancel">
              {busy === 'cancel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />} e-Arşiv iptal
            </button>
          )}
          {doc.status === 'ACCEPTED' && <span className="inline-flex items-center gap-1 text-sm text-emerald-700"><CheckCircle className="w-4 h-4" /> Alıcı kabul etti</span>}
        </div>
      )}
    </div>
  );
}
