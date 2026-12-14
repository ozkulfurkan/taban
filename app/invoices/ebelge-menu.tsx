'use client';

// Satış detayı başlığındaki "e-Belge" düğmesi: e-Fatura / e-Arşiv ve e-İrsaliye pencerelerini açar. Gönderilmiş
// belgeler menüde pasif görünür; durumları sayfadaki kartlardadır.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FileCheck, Send, Truck } from '@/app/components/icons';
import { KIND_LABEL, RETRY_STATUSES, STATUS_LABEL, type EInvoicePreview } from '@/app/invoices/einvoice-card';
import type { SaleDispatch } from '@/app/invoices/sale-despatch-card';

export default function EBelgeMenu({ preview: p, isReturn, dispatch, onInvoice, onDespatch, className }: {
  preview: EInvoicePreview | null;
  isReturn: boolean;
  dispatch: SaleDispatch;
  onInvoice: () => void;
  onDespatch: () => void;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  // Yalnız e-belge göndermeye yetkili kullanıcı
  if (!p?.canSend) return null;

  const doc = p.edocument;
  const kind = doc?.kind ?? p.kind;
  const invoiceOpen = !doc || RETRY_STATUSES.includes(doc.status);
  const invoiceLabel = !invoiceOpen
    ? `${KIND_LABEL[doc!.kind] ?? doc!.kind} · ${doc!.documentNo} (${STATUS_LABEL[doc!.status] ?? doc!.status})`
    : doc ? `${KIND_LABEL[doc.kind] ?? 'e-Fatura'} tekrar gönder` : `${kind ? KIND_LABEL[kind] : 'e-Fatura / e-Arşiv'} gönder`;

  const dDoc = dispatch?.edocument ?? null;
  const fromDispatch = !!dispatch && !dispatch.fromInvoice;
  const despatchSent = !!dDoc && !['ERROR', 'PORTAL_DELETED'].includes(dDoc.status);
  // Faturası gönderilmiş satışa sonradan e-İrsaliye kesilebilir (faturaya bağlanmaz); uyarı pencerede
  const despatchLabel = despatchSent ? `e-İrsaliye · ${dDoc!.documentNo} (${STATUS_LABEL[dDoc!.status] ?? dDoc!.status})`
    : dDoc?.status === 'ERROR' ? 'e-İrsaliye tekrar dene' : 'e-İrsaliye kes';

  const item = 'flex w-full items-center gap-2 px-3 py-2 text-sm text-left';
  const on = `${item} text-ink-700 hover:bg-ink-50`;
  const off = `${item} text-ink-400 cursor-default`;
  const pick = (fn: () => void) => () => { setOpen(false); fn(); };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(o => !o)} className={className} aria-haspopup="menu" aria-expanded={open} data-testid="ebelge-menu">
        <FileCheck className="w-4 h-4" /> e-Belge <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full mt-1 z-30 min-w-[240px] max-w-[calc(100vw-2rem)] bg-white border border-ink-200 rounded-lg shadow-lg py-1">
          {!p.configured ? (
            <Link role="menuitem" href="/settings/efatura?tab=entegrator" className={on} data-testid="ebelge-setup">
              <FileCheck className="w-4 h-4 text-ink-500" /> Önce entegratör bilgilerini girin
            </Link>
          ) : (<>
            <button role="menuitem" type="button" disabled={!invoiceOpen} onClick={pick(onInvoice)} className={invoiceOpen ? on : off} data-testid="ebelge-efatura">
              <Send className="w-4 h-4 shrink-0 text-ink-500" /> <span className="min-w-0 truncate">{invoiceLabel}</span>
            </button>
            {!isReturn && (fromDispatch ? (
              <Link role="menuitem" href={`/sevkiyat/${dispatch!.id}`} className={on} data-testid="ebelge-edespatch-dispatch">
                <Truck className="w-4 h-4 shrink-0 text-ink-500" /> <span className="min-w-0 truncate">e-İrsaliye sevk fişinden: {dispatch!.no}</span>
              </Link>
            ) : (
              <button role="menuitem" type="button" disabled={despatchSent} onClick={pick(onDespatch)} className={despatchSent ? off : on} data-testid="ebelge-edespatch">
                <Truck className="w-4 h-4 shrink-0 text-ink-500" /> <span className="min-w-0 truncate">{despatchLabel}</span>
              </button>
            ))}
          </>)}
        </div>
      )}
    </div>
  );
}
