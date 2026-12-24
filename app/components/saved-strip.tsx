'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle, Printer, X } from '@/app/components/icons';
import WhatsAppButton, { type ShareDoc } from '@/app/components/share-doc';

// Yeni kaydedilen belgenin (?yeni=1) detayında üstte çıkan "kaydedildi" kutusu ve sıradaki işler.

/** Adresteki işaret okunur ve kaldırılır: sayfa yenilenince ya da adres paylaşılınca kutu yeniden çıkmaz */
export function useJustSaved(): [boolean, () => void] {
  const sp = useSearchParams();
  const [on, setOn] = useState(() => sp?.get('yeni') === '1');
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('yeni')) return;
    u.searchParams.delete('yeni');
    window.history.replaceState(null, '', u.pathname + u.search);
  }, []);
  return [on, () => setOn(false)];
}

type Action = { label: string; icon?: React.ReactNode; testId?: string; primary?: boolean } & ({ href: string } | { onClick: () => void });

export default function SavedStrip({ title, detail, actions, onClose, testId, share, onPrint }: {
  title: string; detail?: string; actions: Action[]; onClose: () => void; testId: string;
  /** Verilirse "WhatsApp'tan gönder" düğmesi çıkar */
  share?: ShareDoc;
  /** Verilirse "Yazdır" düğmesi çıkar */
  onPrint?: () => void;
}) {
  const look = (primary?: boolean) => `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold ${primary
    ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800'}`;
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3 flex-wrap" data-testid={testId} role="status">
      <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
      <p className="flex-1 min-w-[12rem] text-emerald-900"><b>{title}</b> {detail}</p>
      {share && <WhatsAppButton doc={share} className={look()} />}
      {onPrint && <button type="button" onClick={onPrint} data-testid="saved-print" className={look()}><Printer className="w-4 h-4" /> Yazdır</button>}
      {actions.map(a => ('href' in a
        ? <Link key={a.label} href={a.href} data-testid={a.testId} className={look(a.primary)}>{a.icon} {a.label}</Link>
        : <button key={a.label} type="button" onClick={a.onClick} data-testid={a.testId} className={look(a.primary)}>{a.icon} {a.label}</button>))}
      <button type="button" aria-label="Kapat" onClick={onClose} className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg"><X className="w-4 h-4" /></button>
    </div>
  );
}
