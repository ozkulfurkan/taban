'use client';

// "E-posta gönder": belgeyi (ekstre, fatura, e-İrsaliye) carinin kayıtlı e-posta adresine PDF ekiyle gönderir.
// Onay penceresinde alıcı adres gösterilir; adres yoksa cari kartına yönlendirilir.
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2, Mail } from '@/app/components/icons';
import Modal from '@/app/components/modal';

export default function DocMailButton({ endpoint, body, email, what, editHref, testId = 'doc-email', className, label = 'E-posta gönder', control }: {
  /** POST adresi */
  endpoint: string;
  body?: Record<string, unknown>;
  /** Carinin kayıtlı e-posta adresi (gösterim için; sunucu kendi kaydını kullanır) */
  email?: string | null;
  /** Ne gönderiliyor: "01.11.2026 – 21.12.2026 hesap ekstresi", "SLS2026000012 numaralı fatura" */
  what: string;
  /** Adres yoksa düzenleme sayfası */
  editHref?: string;
  testId?: string;
  className?: string;
  label?: string;
  /** Pencere dışarıdan (ör. "Diğer" menüsünden) açılır; düğme çizilmez */
  control?: { open: boolean; onClose: () => void };
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = control ? control.open : ownOpen;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const addr = (email || '').split(/[;,]/).map(s => s.trim()).find(Boolean) || '';

  const close = () => { if (!busy) { if (control) control.onClose(); else setOwnOpen(false); setError(''); setSentTo(''); } };
  const send = async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || 'E-posta gönderilemedi');
      setSentTo(d.to || addr);
    } catch (e: any) { setError(e?.message || 'E-posta gönderilemedi'); }
    finally { setBusy(false); }
  };

  return (
    <>
      {!control && <button type="button" onClick={() => setOwnOpen(true)} data-testid={testId}
        className={className ?? 'flex items-center gap-2 px-4 py-2 bg-ink-800 hover:bg-ink-900 text-white rounded-lg text-sm font-medium transition-colors'}>
        <Mail className="w-4 h-4" /> {label}
      </button>}
      <Modal isOpen={open} onClose={close} title="E-postayla gönder">
        <div className="space-y-4" data-testid="doc-email-modal">
          {sentTo ? (
            <div className="flex items-start gap-3 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3" data-testid="doc-email-sent">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <p className="text-sm text-emerald-900"><b>Gönderildi.</b> {what} <b>{sentTo}</b> adresine PDF olarak gönderildi.</p>
            </div>
          ) : addr ? (
            <p className="text-sm text-ink-700">{what} <b>{addr}</b> adresine PDF eki olarak gönderilsin mi?</p>
          ) : (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900" data-testid="doc-email-noaddr">
              Carinin e-posta adresi kayıtlı değil.{editHref ? <> <Link href={editHref} className="font-medium underline">Cari kartından ekleyin</Link>.</> : ' Cari kartından ekleyin.'}
            </div>
          )}
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <div className="flex gap-3 justify-end">
            <button type="button" onClick={close} className="px-4 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">
              {sentTo ? 'Kapat' : 'Vazgeç'}
            </button>
            {!sentTo && addr && (
              <button type="button" onClick={send} disabled={busy} data-testid="doc-email-send"
                className="px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-60">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Gönder
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
