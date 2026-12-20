'use client';

// Makbuzu link ile paylaşma: WhatsApp, e-posta, kopyala, cihazın paylaş menüsü.
// Link imzalıdır (lib/receipt-share.ts); makbuz silinince açılmaz.
import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Mail, MessageCircle, Share2 } from '@/app/components/icons';
import Modal from '@/app/components/modal';
import { waPhone } from '@/app/components/statement-share';
import { RECEIPT_TITLE, receiptTotals, type ReceiptLine, type ReceiptTypeKey } from '@/lib/receipt-doc';
import type { ReceiptRowLike } from '@/app/components/receipt-flows';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const titleCase = (s: string) => s.toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g, c => c.toLocaleUpperCase('tr-TR'));

export function ReceiptShareModal({ receipt, onClose }: { receipt: ReceiptRowLike; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [contact, setContact] = useState<{ name: string; phone?: string | null; email?: string | null } | null>(null);
  const [lines, setLines] = useState<ReceiptLine[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const canNativeShare = typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function';

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/receipts/${receipt.id}`);
        const d = await r.json();
        if (!r.ok || !d.shareUrl) throw new Error(d?.error || 'Link oluşturulamadı');
        if (!alive) return;
        setUrl(d.shareUrl); setLines(d.lines || []);
        const partyPath = d.customerId ? `/api/customers/${d.customerId}` : d.supplierId ? `/api/suppliers/${d.supplierId}` : null;
        const p = partyPath ? await fetch(partyPath).then(x => (x.ok ? x.json() : null)).catch(() => null) : null;
        if (alive) setContact({ name: p?.name || d.party?.name || '', phone: p?.phone, email: p?.email });
      } catch (e: any) { if (alive) setError(e?.message || 'Link oluşturulamadı'); }
    })();
    return () => { alive = false; };
  }, [receipt.id]);

  const title = titleCase(RECEIPT_TITLE[receipt.type as ReceiptTypeKey] || 'Makbuz');
  const total = receiptTotals(lines).map(t => `${fmt(t.amount)} ${t.currency}`).join(' + ');
  const message = url
    ? `Sayın ${contact?.name || ''}, ${receipt.no} numaralı ${title.toLocaleLowerCase('tr-TR')}${total ? ` (${total})` : ''} bu linkte: ${url}`
    : '';
  const wa = `https://wa.me/${waPhone(contact?.phone)}?text=${encodeURIComponent(message)}`;
  const mail = `mailto:${contact?.email || ''}?subject=${encodeURIComponent(`${title} ${receipt.no}`)}&body=${encodeURIComponent(message)}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { (document.getElementById('receipt-share-url') as HTMLInputElement | null)?.select(); return; }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal isOpen onClose={onClose} title={`${receipt.no} paylaş`}>
      <div className="space-y-4" data-testid="receipt-share-modal">
        <p className="text-sm text-ink-600">Linki açan kişi makbuzu giriş yapmadan görür, yazdırır ya da PDF olarak kaydeder. Makbuz silinirse link açılmaz.</p>
        {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : !url ? (
          <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>
        ) : (
          <>
            <div className="flex gap-2">
              <input id="receipt-share-url" readOnly value={url} aria-label="Makbuz linki" data-testid="receipt-share-url"
                onFocus={e => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2 border border-ink-200 rounded-lg text-sm bg-ink-50 text-ink-700" />
              <button onClick={copy}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-white transition-colors ${copied ? 'bg-emerald-600' : 'bg-ink-800 hover:bg-ink-900'}`}>
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <a href={wa} target="_blank" rel="noopener noreferrer" data-testid="receipt-share-wa"
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white">
                <MessageCircle className="w-4 h-4" /> WhatsApp
              </a>
              <a href={mail} data-testid="receipt-share-mail"
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-ink-100 hover:bg-ink-200 text-ink-700">
                <Mail className="w-4 h-4" /> E-posta
              </a>
              {canNativeShare && (
                <button onClick={() => (navigator as any).share({ title: `${title} ${receipt.no}`, text: message, url }).catch(() => {})}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-ink-100 hover:bg-ink-200 text-ink-700">
                  <Share2 className="w-4 h-4" /> Paylaş
                </button>
              )}
            </div>
            {contact && !contact.phone && <p className="text-xs text-ink-500">Caride telefon kayıtlı değil; WhatsApp açılınca kişiyi siz seçersiniz.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
