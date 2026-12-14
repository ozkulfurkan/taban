'use client';

// Satış detayındaki e-Belge kartı: gönderim (eksik listesiyle), durum, PDF, e-Arşiv iptali.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle, FileCheck, Loader2, RefreshCw, Send, X, FileDown } from '@/app/components/icons';
import { formatDate, toDateInputValue } from '@/lib/time';
import { missingBody, type MissingValues } from '@/app/components/missing-fields-form';
import MissingFieldsModal from '@/app/components/missing-fields-modal';

type Doc = { id: string; kind: string; profile?: string | null; documentNo: string; uuid: string; status: string; message: string | null; sentAt: string | null; refDocumentNo: string | null; refDate: string | null };
type Missing = { key: string; label: string; href: string; suggest?: string };
type Preview = {
  configured: boolean; kind: 'EFATURA' | 'EARSIV' | null; missing: Missing[]; needsRef: boolean; canSend: boolean; edocument: Doc | null;
  testMode?: boolean; irsaliyeNo?: string | null; warnNoDespatch?: boolean;
};
type DespatchNote = 'REPLACES' | 'NONE';

export const KIND_LABEL: Record<string, string> = { EFATURA: 'e-Fatura', EARSIV: 'e-Arşiv' };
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

export default function EInvoiceCard({ invoiceId, isReturn, autoSend, initialRef, onChange, onDespatch, sendSignal }: {
  invoiceId: string;
  isReturn: boolean;
  /** Formda "e-belge olarak gönder" işaretlendiyse: kart açılınca onaysız gönderir */
  autoSend?: boolean;
  initialRef?: { no: string; date: string };
  onChange: () => void;
  /** İrsaliyesiz satış uyarısında "Önce e-İrsaliye kes" (G-37) */
  onDespatch?: () => void;
  /** Değeri artınca belge onaysız gönderilir (e-İrsaliye penceresindeki "Şimdi e-Fatura gönder") */
  sendSignal?: number;
}) {
  const [p, setP] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Missing[]>([]);
  const [confirm, setConfirm] = useState<null | 'send' | 'cancel' | 'despatch'>(null);
  const [note, setNote] = useState<DespatchNote | null>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  const [refNo, setRefNo] = useState(initialRef?.no ?? '');
  const [refDate, setRefDate] = useState(initialRef?.date ?? '');
  const autoDone = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/invoices/${invoiceId}/einvoice`);
    if (!r.ok) return;
    const d = await r.json();
    setP(d);
    setMissing(d.missing ?? []);
    if (d.edocument?.refDocumentNo) {
      setRefNo(d.edocument.refDocumentNo);
      if (d.edocument.refDate) setRefDate(toDateInputValue(new Date(d.edocument.refDate)));
    }
    return d as Preview;
  }, [invoiceId]);

  const send = useCallback(async (despatchNote?: DespatchNote | null) => {
    setBusy('send'); setError(''); setConfirm(null);
    try {
      const r = await fetch(`/api/invoices/${invoiceId}/einvoice`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isReturn ? { refDocumentNo: refNo, refDate } : despatchNote === 'REPLACES' ? { despatchNote } : {}),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 422) setMissing(d.missing ?? []);
      else if (!r.ok && !d?.id) setError(d.error || 'Gönderilemedi');
      await load();
      onChange();
    } finally { setBusy(null); }
  }, [invoiceId, isReturn, refNo, refDate, load, onChange]);

  useEffect(() => {
    void load().then((d) => {
      if (!autoSend || autoDone.current || !d) return;
      autoDone.current = true;
      // URL'deki işareti kaldır: sayfa yenilenince yeniden gönderilmesin
      window.history.replaceState(null, '', window.location.pathname);
      if (!(d.canSend && d.configured && !d.edocument && (!isReturn || (refNo && refDate)))) return;
      // Eksik bilgi varsa önce pencerede tamamlanır; kaydedince gönderim sürer
      if ((d.missing ?? []).length) { setMissingOpen(true); return; }
      // İrsaliyesiz satış: önce sorulur (G-37)
      if (needsDespatchWarning(d, isReturn)) setConfirm('despatch');
      else void send();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  // e-İrsaliye penceresinden "Şimdi e-Fatura gönder": irsaliye numarası yeni yazıldı, satış yeniden okunur
  useEffect(() => {
    if (!sendSignal) return;
    void load().then((d) => {
      if (!(d?.canSend && d.configured && (!d.edocument || d.edocument.status === 'ERROR'))) return;
      if ((d.missing ?? []).length) setMissingOpen(true); else void send();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendSignal]);

  const startSend = (d: Preview | null = p) => {
    if (d?.edocument?.status === 'ERROR') return void send(note);
    if (d && needsDespatchWarning(d, isReturn)) setConfirm('despatch');
    else { setNote(null); setConfirm('send'); }
  };

  // Gönder: eksik bilgi varsa önce pencere açılır
  const onSendClick = () => (missing.length ? setMissingOpen(true) : startSend());

  // Pencereden eksik bilgileri kaydet; eksik kalmadıysa gönderim (uyarı / onay) sürer
  const saveMissing = async (values: MissingValues): Promise<string | null> => {
    const r = await fetch('/api/einvoice/missing', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoiceId, ...missingBody(values) }) });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) return res.error || 'Kaydedilemedi';
    const d = await load();
    setMissingOpen(false);
    if (d && !(d.missing ?? []).length) startSend(d);
    return null;
  };

  const act = async (kind: 'refresh' | 'cancel') => {
    if (!p?.edocument) return;
    setBusy(kind); setError(''); setConfirm(null);
    try {
      const r = await fetch(`/api/einvoice/${p.edocument.id}/${kind}`, { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error || 'İşlem yapılamadı');
      await load();
      onChange();
    } finally { setBusy(null); }
  };

  if (!p) return null;
  const doc = p.edocument;
  if (!doc && !p.configured) {
    return p.canSend ? (
      <div className="bg-white rounded-xl border border-ink-200 p-4 text-sm text-ink-500 flex items-center gap-2" data-testid="einvoice-card">
        <FileCheck className="w-4 h-4 text-ink-400" />
        e-Fatura / e-Arşiv göndermek için <Link href="/settings/efatura?tab=entegrator" className="text-brand-700 hover:underline">entegratör bilgilerini girin</Link>.
      </div>
    ) : null;
  }

  const canRetry = doc && ['ERROR', 'REJECTED', 'CANCELLED'].includes(doc.status);
  const showSend = p.canSend && (!doc || canRetry);
  const kindGuess = doc?.kind ?? p.kind;
  const sendLabel = doc?.status === 'ERROR' ? 'Tekrar gönder' : `${kindGuess ? KIND_LABEL[kindGuess] : 'e-Belge'} olarak gönder`;
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-60';

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-4 space-y-3" data-testid="einvoice-card">
      <div className="flex flex-wrap items-center gap-2">
        <FileCheck className="w-5 h-5 text-brand-600" />
        <h3 className="font-semibold text-ink-800">e-Belge</h3>
        {doc && <>
          <span className="text-sm font-medium text-ink-700" data-testid="einvoice-kind">{KIND_LABEL[doc.kind] ?? doc.kind}{doc.profile === 'TICARIFATURA' ? ' (Ticari)' : ''}</span>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_TONE[doc.status] ?? 'bg-ink-100'}`} data-testid="einvoice-status">{STATUS_LABEL[doc.status] ?? doc.status}</span>
        </>}
        {!doc && kindGuess && <span className="text-sm text-ink-500">Müşteri {kindGuess === 'EFATURA' ? 'e-Fatura mükellefi: e-Fatura' : 'mükellef değil: e-Arşiv'} gönderilecek</span>}
        {!doc && !kindGuess && <span className="text-sm text-ink-500">Tür, gönderimde mükellef sorgusuyla seçilir</span>}
      </div>

      {doc && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-sm">
          <div><dt className="text-xs text-ink-400">Belge No</dt><dd className="font-mono text-ink-800" data-testid="einvoice-no">{doc.documentNo}</dd></div>
          <div className="min-w-0"><dt className="text-xs text-ink-400">ETTN (UUID)</dt><dd className="font-mono text-xs text-ink-600 break-all">{doc.uuid}</dd></div>
          {doc.sentAt && <div><dt className="text-xs text-ink-400">Gönderim</dt><dd className="text-ink-700">{formatDate(doc.sentAt)}</dd></div>}
          {doc.refDocumentNo && <div><dt className="text-xs text-ink-400">İade edilen belge</dt><dd className="text-ink-700">{doc.refDocumentNo}{doc.refDate ? ` · ${formatDate(doc.refDate)}` : ''}</dd></div>}
          {doc.message && <div className="sm:col-span-3"><dt className="text-xs text-ink-400">Entegratör mesajı</dt><dd className={doc.status === 'ERROR' || doc.status === 'REJECTED' ? 'text-red-700' : 'text-ink-700'} data-testid="einvoice-message">{doc.message}</dd></div>}
        </dl>
      )}

      {missing.length > 0 && showSend && (
        <p className="text-xs text-ink-500" data-testid="einvoice-missing-note">Gönderirken {missing.length} bilgi istenecek ({missing.slice(0, 3).map(m => m.label.replace(/ \(.*\)$/, '').toLocaleLowerCase('tr')).join(', ')}{missing.length > 3 ? '…' : ''}).</p>
      )}

      {showSend && p.testMode && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2" data-testid="einvoice-test-mode">
          Test Modu açık: belge test ortamına gönderilir, GİB&apos;e gitmez.
        </p>
      )}

      {!doc && !isReturn && p.irsaliyeNo && <p className="text-xs text-ink-500" data-testid="einvoice-despatch-ref">Faturaya bağlanacak irsaliye: <span className="font-mono">{p.irsaliyeNo}</span></p>}

      {showSend && isReturn && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg">
          <label className="text-xs text-ink-500">İade edilen fatura no
            <input value={refNo} onChange={(e) => setRefNo(e.target.value.toUpperCase())} maxLength={40} placeholder="ör. FTR2026000000012"
              className="mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm font-mono" data-testid="einvoice-ref-no" />
          </label>
          <label className="text-xs text-ink-500">İade edilen fatura tarihi
            <input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm" data-testid="einvoice-ref-date" />
          </label>
        </div>
      )}

      {error && <p className="text-sm text-red-600" role="alert" data-testid="einvoice-error">{error}</p>}

      {confirm === 'despatch' && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-ink-800 space-y-2" data-testid="einvoice-despatch-warning">
          <p className="font-medium text-amber-900 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> Bu satış için e-İrsaliye kesilmedi.</p>
          <p className="text-ink-600">Mal sevk edildiyse önce e-İrsaliye kesin; fatura irsaliye numarasıyla gider. Mal faturayla birlikte teslim edildiyse faturaya &quot;İrsaliye yerine geçer&quot; yazılır.</p>
          <div className="flex flex-wrap gap-2">
            {onDespatch && <button type="button" onClick={() => { setConfirm(null); onDespatch(); }} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-despatch-first">Önce e-İrsaliye kes</button>}
            <button type="button" onClick={() => { setNote('REPLACES'); setConfirm('send'); }} className={`${btn} border border-ink-200 bg-white text-ink-700 hover:bg-ink-50`} data-testid="einvoice-despatch-replaces">Mal faturayla teslim edildi</button>
            <button type="button" onClick={() => { setNote('NONE'); setConfirm('send'); }} className={`${btn} border border-ink-200 bg-white text-ink-700 hover:bg-ink-50`} data-testid="einvoice-despatch-none">İrsaliyesiz gönder</button>
            <button type="button" onClick={() => setConfirm(null)} className={`${btn} text-ink-500 hover:text-ink-700`}>Vazgeç</button>
          </div>
          <p className="text-[11px] text-ink-400">Bu uyarıyı Ayarlar → E-Fatura Ayarları → Genel → İrsaliye uyarısı ile kapatabilirsiniz.</p>
        </div>
      )}
      {confirm === 'send' && (
        <div className="rounded-lg bg-brand-50 border border-brand-200 p-3 text-sm text-ink-800 space-y-2" data-testid="einvoice-confirm">
          <p>Belge {kindGuess ? KIND_LABEL[kindGuess] : 'e-Belge'} olarak entegratöre gönderilecek{note === 'REPLACES' ? '; açıklamaya "İrsaliye yerine geçer." yazılır' : ''}. Gönderildikten sonra satışın tutarı ve kalemleri değiştirilemez; düzeltme iade faturasıyla yapılır.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void send(note)} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-confirm-yes"><Send className="w-4 h-4" /> Gönder</button>
            <button type="button" onClick={() => setConfirm(null)} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`}>Vazgeç</button>
          </div>
        </div>
      )}
      {confirm === 'cancel' && doc && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-ink-800 space-y-2" data-testid="einvoice-cancel-confirm">
          <p>{doc.documentNo} numaralı e-Arşiv faturası iptal edilecek. İptalden sonra satışı düzenleyip yeniden gönderebilirsiniz.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void act('cancel')} className={`${btn} bg-red-600 hover:bg-red-700 text-white`} data-testid="einvoice-cancel-yes"><X className="w-4 h-4" /> İptal et</button>
            <button type="button" onClick={() => setConfirm(null)} className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50`}>Vazgeç</button>
          </div>
        </div>
      )}

      {!confirm && (
        <div className="flex flex-wrap gap-2">
          {showSend && (
            <button type="button" disabled={!!busy || (isReturn && !(refNo && refDate))}
              onClick={onSendClick}
              className={`${btn} bg-brand-600 hover:bg-brand-700 text-white`} data-testid="einvoice-send">
              {busy === 'send' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {sendLabel}
            </button>
          )}
          {doc && !['QUEUED', 'ERROR'].includes(doc.status) && (<>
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
          {doc && p.canSend && doc.kind === 'EARSIV' && ['SENT', 'ACCEPTED'].includes(doc.status) && (
            <button type="button" disabled={!!busy} onClick={() => setConfirm('cancel')} className={`${btn} border border-red-200 text-red-700 hover:bg-red-50`} data-testid="einvoice-cancel">
              {busy === 'cancel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />} e-Arşiv iptal
            </button>
          )}
          {doc?.status === 'ACCEPTED' && <span className="inline-flex items-center gap-1 text-sm text-emerald-700"><CheckCircle className="w-4 h-4" /> Alıcı kabul etti</span>}
        </div>
      )}
      {missingOpen && (
        <MissingFieldsModal missing={missing} title="Göndermeden önce eksik bilgiler" testId="einvoice-missing-modal"
          onClose={() => setMissingOpen(false)} onSave={saveMissing} />
      )}
    </div>
  );
}

/** İrsaliyesi olmayan satışın e-Faturası öncesi uyarı gerekir mi (iade hariç; ayarlardan kapatılabilir) */
function needsDespatchWarning(p: Preview, isReturn: boolean) {
  return !isReturn && (p.warnNoDespatch ?? true) && !p.irsaliyeNo && !p.edocument;
}
