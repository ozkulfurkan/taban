import { legendTones } from '@/lib/statement-colors';

/** Ekstre tablosunun üstünde: listede geçen hareket türlerinin renk açıklaması */
export default function StatementLegend({ rows }: { rows: { hareket: string; isSubRow?: boolean }[] }) {
  const tones = legendTones(rows);
  if (tones.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-600" data-testid="statement-legend">
      {tones.map(t => (
        <span key={t.group} className="inline-flex items-center gap-1.5">
          <span className={`inline-block w-4 h-3.5 border-l-4 ${t.bar} ${t.row}`} />
          {t.label}
        </span>
      ))}
    </div>
  );
}
