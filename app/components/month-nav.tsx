'use client';

// Ay seçimi: önceki ay, ay adı, sonraki ay (gelecek ay seçilemez)
import { ChevronLeft, ChevronRight } from '@/app/components/icons';
import { monthLabel, shiftMonth, thisMonth } from '@/lib/reports/period';

export default function MonthNav({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const last = value >= thisMonth();
  const btn = 'w-10 h-10 inline-flex items-center justify-center text-ink-600 hover:bg-ink-50 disabled:opacity-30';
  return (
    <div className="inline-flex items-center rounded-lg border border-ink-200 bg-white overflow-hidden" data-testid="month-nav">
      <button type="button" onClick={() => onChange(shiftMonth(value, -1))} aria-label="Önceki ay" className={btn} data-testid="month-prev"><ChevronLeft className="w-4 h-4" /></button>
      <span className="min-w-[8.5rem] text-center text-sm font-semibold text-ink-900 capitalize" aria-live="polite" data-testid="month-label">{monthLabel(value)}</span>
      <button type="button" onClick={() => onChange(shiftMonth(value, 1))} disabled={last} aria-label="Sonraki ay" className={btn} data-testid="month-next"><ChevronRight className="w-4 h-4" /></button>
    </div>
  );
}
