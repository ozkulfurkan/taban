'use client';

// Belge detayındaki "Yazdır" düğmesi. Belgenin e-Fatura / e-Arşiv PDF'i varsa düğme açılır menü olur:
// iç belge çıktısı ve entegratörden gelen resmî PDF.
import { useEffect, useRef, useState } from 'react';
import { Printer, ChevronDown, FileDown } from '@/app/components/icons';

export default function PrintMenu({ onPrint, eLabel, eHref, className, testId, align = 'left' }: {
  onPrint: () => void;
  /** Örn. "e-Fatura yazdır"; eHref yoksa düz Yazdır düğmesi */
  eLabel?: string;
  eHref?: string | null;
  className: string;
  /** Düz Yazdır düğmesinin test kimliği */
  testId?: string;
  /** Menünün açılacağı kenar (düğme sayfanın sağındaysa 'right') */
  align?: 'left' | 'right';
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

  if (!eHref) {
    return <button type="button" onClick={onPrint} className={className} data-testid={testId}><Printer className="w-4 h-4" /> Yazdır</button>;
  }
  const item = 'flex w-full items-center gap-2 px-3 py-2 text-sm text-ink-700 hover:bg-ink-50 text-left';
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} className={className} aria-haspopup="menu" aria-expanded={open} data-testid="print-menu">
        <Printer className="w-4 h-4" /> Yazdır <ChevronDown className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div role="menu" className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-1 z-30 min-w-[200px] bg-white border border-ink-200 rounded-lg shadow-lg py-1`}>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); onPrint(); }} data-testid="print-own">
            <Printer className="w-4 h-4 text-ink-500" /> Yazdır
          </button>
          <a role="menuitem" href={eHref} target="_blank" rel="noopener noreferrer" className={item} onClick={() => setOpen(false)} data-testid="print-einvoice">
            <FileDown className="w-4 h-4 text-ink-500" /> {eLabel ?? 'e-Fatura yazdır'}
          </a>
        </div>
      )}
    </div>
  );
}
