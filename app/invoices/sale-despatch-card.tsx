'use client';

// G-37: satış detayında e-İrsaliye kutusu. Yalnız irsaliye gönderilmişse (ya da hata almışsa) veya satış bir sevk fişinden
// açıldıysa görünür; irsaliye kesmek başlıktaki "e-Belge" menüsündedir.
import Link from 'next/link';
import { FileDown, Truck } from '@/app/components/icons';
import { STATUS_LABEL, STATUS_TONE } from '@/app/invoices/einvoice-card';
import { AWAITING_SIGN_NOTE, awaitingPortalSign } from '@/lib/einvoice/codes';

export type SaleDispatch = { id: string; no: string; fromInvoice: boolean; edocument: { id: string; documentNo: string; status: string; message: string | null } | null } | null;

export default function SaleDespatchCard({ isReturn, dispatch, onRetry }: {
  isReturn: boolean;
  dispatch: SaleDispatch;
  /** Hata almış irsaliyeyi yeniden dene (pencere açar); yetkisi olmayan kullanıcıda verilmez */
  onRetry?: () => void;
}) {
  if (isReturn || !dispatch) return null;
  const doc = dispatch.edocument;
  const sent = doc && !['ERROR', 'PORTAL_DELETED'].includes(doc.status);
  if (!sent && dispatch.fromInvoice && doc?.status !== 'ERROR') return null;
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium';

  return (
    <div className="bg-white rounded-xl border border-ink-200 p-4 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="sale-despatch-card">
      <Truck className="w-5 h-5 text-brand-600" />
      <h3 className="font-semibold text-ink-800">e-İrsaliye</h3>
      {sent ? (<>
        <span className="font-mono text-sm text-ink-800" data-testid="sale-despatch-no">{doc!.documentNo}</span>
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_TONE[doc!.status] ?? 'bg-ink-100'}`} data-testid="sale-despatch-status">{STATUS_LABEL[doc!.status] ?? doc!.status}</span>
        <Link href={`/sevkiyat/${dispatch.id}`} className="text-sm text-brand-700 hover:underline">Sevk fişi {dispatch.no}</Link>
        {doc!.status === 'SENT' && awaitingPortalSign(doc!.message) && <span className="basis-full text-sm text-amber-800" data-testid="edoc-awaiting-sign">{AWAITING_SIGN_NOTE}</span>}
        {doc!.status !== 'QUEUED' && <a href={`/api/einvoice/${doc!.id}/pdf`} target="_blank" rel="noopener" className={`${btn} border border-ink-200 text-ink-700 hover:bg-ink-50 ml-auto`}><FileDown className="w-4 h-4" /> PDF</a>}
      </>) : !dispatch.fromInvoice ? (
        <span className="text-sm text-ink-600">Bu satış <Link href={`/sevkiyat/${dispatch.id}`} className="text-brand-700 hover:underline">{dispatch.no}</Link> sevk fişinden açıldı; e-İrsaliye o fişten gönderilir.</span>
      ) : (<>
        <span className="text-sm text-red-700" data-testid="sale-despatch-error">Gönderim hata aldı: {doc!.message}</span>
        {onRetry && <button type="button" onClick={onRetry} className={`${btn} bg-brand-600 hover:bg-brand-700 text-white ml-auto`} data-testid="sale-despatch-open">
          <Truck className="w-4 h-4" /> Tekrar dene
        </button>}
      </>)}
    </div>
  );
}
