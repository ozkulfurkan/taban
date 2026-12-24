'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { motion, useAnimationControls, useReducedMotion } from 'framer-motion';
import { LAYER_COLORS, type CostLayer } from '@/lib/cost-layers';

const nf = (d: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Değer değişince sayı eskisinden yenisine akar (hareketi azalt ayarında anında değişir) */
export function AnimatedNumber({ value, decimals = 2, suffix = '', testId, className }: {
  value: number; decimals?: number; suffix?: string; testId?: string; className?: string;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (reduce || start === value) { from.current = value; setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 450));
      const v = k === 1 ? value : start + (value - start) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return <span data-testid={testId} className={`tabular-nums ${className ?? ''}`}>{nf(decimals).format(shown)}{suffix}</span>;
}

const SHAPES = {
  // Üstten taban
  sole: { path: 'M62 6 C94 6 110 40 107 84 C105 120 93 142 93 178 C93 208 99 228 95 258 C91 285 77 294 61 294 C43 294 31 283 29 257 C27 227 31 205 27 175 C23 141 11 118 13 80 C15 36 34 6 62 6 Z', top: 6, bottom: 294 },
  // Karıştırma kazanı
  tank: { path: 'M12 44 H108 V252 Q108 286 76 286 H44 Q12 286 12 252 Z', top: 58, bottom: 286 },
  // Koli: taban dışındaki ürünler
  box: { path: 'M14 70 Q14 58 26 58 H94 Q106 58 106 70 V244 Q106 256 94 256 H26 Q14 256 14 244 Z', top: 58, bottom: 256 },
} as const;

/**
 * Animasyonlu maliyet görseli: taban, kazan ya da koli; kalemlerin payı kadar katmanlarla dolar.
 * Renk tek başına anlam taşımaz; altındaki listede ad, tutar ve yüzde yazılıdır.
 */
export function CostVisual({ shape, layers, format, emptyText }: {
  shape: keyof typeof SHAPES; layers: CostLayer[]; format: (v: number) => string; emptyText: string;
}) {
  const id = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const s = SHAPES[shape];
  const h = s.bottom - s.top;
  const mixer = useAnimationControls();
  const sig = layers.map(l => l.value).join('|');
  useEffect(() => {
    if (shape === 'tank' && !reduce && sig) void mixer.start({ scaleX: [1, -1, 1, -1, 1], transition: { duration: 1.4, ease: 'easeInOut' } });
  }, [sig, shape, reduce, mixer]);

  let y: number = s.bottom;
  const rects = layers.map(l => { const hh = l.share * h; y -= hh; return { ...l, y, hh }; });
  const spring = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 120, damping: 18 };
  return (
    <div className="flex items-center gap-4" data-testid="cost-visual">
      <svg viewBox="0 0 120 300" className="h-48 sm:h-56 w-auto flex-shrink-0" role="img"
        aria-label={layers.length ? layers.map(l => `${l.label} %${Math.round(l.share * 100)}`).join(', ') : emptyText}>
        <defs><clipPath id={`clip-${id}`}><path d={s.path} /></clipPath></defs>
        <g clipPath={`url(#clip-${id})`}>
          <rect x="0" y="0" width="120" height="300" className="fill-ink-100" />
          {rects.map(r => (
            <motion.rect key={r.key} x="0" width="120" fill={LAYER_COLORS.light[r.slot]}
              initial={{ y: s.bottom, height: 0 }}
              animate={{ y: r.y, height: Math.max(0, r.hh - (rects.length > 1 ? 2 : 0)), opacity: active && active !== r.key ? 0.3 : 1 }}
              transition={spring} onMouseEnter={() => setActive(r.key)} onMouseLeave={() => setActive(null)}>
              <title>{`${r.label}: ${format(r.value)} (%${Math.round(r.share * 100)})`}</title>
            </motion.rect>
          ))}
        </g>
        <path d={s.path} fill="none" strokeWidth="3" className="stroke-ink-400" />
        {shape === 'tank' && (
          <g className="pointer-events-none">
            <path d="M8 44 H112" strokeWidth="6" strokeLinecap="round" className="stroke-ink-400" />
            <motion.g animate={mixer} style={{ transformOrigin: '60px 150px', transformBox: 'view-box' as any }}>
              <path d="M60 8 V250 M36 190 L84 206 M36 246 L84 230" strokeWidth="5" strokeLinecap="round" fill="none" className="stroke-ink-700" opacity="0.55" />
            </motion.g>
          </g>
        )}
      </svg>
      {layers.length ? (
        <ul className="flex-1 min-w-0 space-y-1" data-testid="cost-layers">
          {[...layers].reverse().map(l => (
            <li key={l.key} onMouseEnter={() => setActive(l.key)} onMouseLeave={() => setActive(null)}
              className={`flex items-center gap-2 text-xs rounded px-1 py-0.5 ${active === l.key ? 'bg-ink-100' : ''}`}>
              <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: LAYER_COLORS.light[l.slot] }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink-700">{l.label}</span>
                <span className="block text-ink-500 tabular-nums">{format(l.value)}</span>
              </span>
              <span className="font-semibold text-ink-700 tabular-nums">%{Math.round(l.share * 100)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="flex-1 text-xs text-ink-500">{emptyText}</p>}
    </div>
  );
}
