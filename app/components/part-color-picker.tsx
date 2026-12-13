'use client';

// Renk seçimi: ürün kartındaki renkler tek dokunuşla seçilir, listede olmayan renk elle yazılabilir.
// Ürün birden çok parçalıysa (ürün kartındaki parça listesi) her parça için ayrı renk seçilir.
// Değer tek metindir: "1.RENK: Siyah / 2.RENK: Beyaz" (lib/part-colors).
import { useEffect, useId, useState } from 'react';
import { joinPartColors, splitPartColors } from '@/lib/part-colors';

export default function PartColorPicker({ colors, slots, value, onChange, tid, compact, maxLength = 60 }: {
  /** Ürün kartındaki hazır renkler */
  colors: string[];
  /** Parça adları; boşsa tek renk */
  slots: string[];
  value: string;
  onChange: (v: string) => void;
  /** data-testid öneki: tek renkte `${tid}`, parçalıda `${tid}-${i}` */
  tid: string;
  /** Tablo içi: hazır renkler açılır listede (yazılabilir) */
  compact?: boolean;
  maxLength?: number;
}) {
  const listId = useId();
  const key = slots.join('|');
  const [vals, setVals] = useState<string[]>(() => splitPartColors(value, slots));
  // Dışarıdan değer değişirse (ürün değişti, kayıt yüklendi) parçalar yeniden ayrılır
  useEffect(() => {
    if (joinPartColors(slots, vals) !== (value ?? '').trim()) setVals(splitPartColors(value, slots));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, key]);

  const setAt = (i: number, v: string) => {
    const next = (slots.length ? slots : ['']).map((_, n) => (n === i ? v : vals[n] ?? ''));
    setVals(next);
    onChange(joinPartColors(slots, next));
  };
  const rows = slots.length ? slots : [''];
  const id = (i: number) => (slots.length ? `${tid}-${i}` : tid);

  if (compact) {
    return (
      <div className="mt-1 flex flex-wrap gap-1" data-testid={`${tid}-box`}>
        {colors.length > 0 && <datalist id={listId}>{colors.map(c => <option key={c} value={c} />)}</datalist>}
        {rows.map((slot, i) => (
          <label key={slot || i} className="flex items-center gap-1 text-[11px] text-ink-500">
            {slot && <span className="whitespace-nowrap">{slot}</span>}
            <input value={vals[i] ?? ''} onChange={e => setAt(i, e.target.value)} maxLength={maxLength} list={colors.length ? listId : undefined}
              placeholder="Renk" aria-label={slot ? `${slot} renk` : 'Renk'} data-testid={id(i)}
              className="w-28 px-2 py-1 border border-ink-200 rounded-lg text-xs text-ink-800" />
          </label>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid={`${tid}-box`}>
      {rows.map((slot, i) => {
        const cur = vals[i] ?? '';
        return (
          <div key={slot || i} className="flex flex-wrap items-center gap-2">
            {slot && <span className="w-24 shrink-0 text-xs font-semibold text-ink-600" data-testid={`${id(i)}-label`}>{slot}</span>}
            {colors.map(c => (
              <button key={c} type="button" onClick={() => setAt(i, cur === c ? '' : c)} aria-pressed={cur === c} data-testid={`${id(i)}-${c}`}
                className={`px-3 py-1.5 rounded-full border-2 text-sm font-semibold ${cur === c ? 'border-brand-700 bg-brand-700 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-brand-400'}`}>{c}</button>
            ))}
            <input value={colors.includes(cur) ? '' : cur} onChange={e => setAt(i, e.target.value)} maxLength={maxLength} data-testid={`${id(i)}-other`}
              placeholder={colors.length ? 'Başka renk' : 'Renk yazın (ör. Siyah)'} aria-label={slot ? `${slot} renk` : 'Renk'}
              className="min-w-0 w-36 px-3 py-1.5 border border-ink-200 rounded-full text-sm outline-none focus:ring-2 focus:ring-brand-600" />
          </div>
        );
      })}
    </div>
  );
}
