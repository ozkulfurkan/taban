import Link from 'next/link';

// Satış ve alış detayının başlığı: solda belgenin ne olduğu, sağda en çok üç düğme ve "Diğer" menüsü.
// Düğmeler tek boyda; dolu renk yalnız sıradaki asıl iş içindir.

const BASE = 'inline-flex items-center justify-center gap-2 px-3 sm:px-4 min-h-[40px] rounded-lg text-sm font-semibold transition-colors';
export const PRIMARY_BTN = `${BASE} bg-brand-700 hover:bg-brand-800 text-white`;
export const SECONDARY_BTN = `${BASE} bg-white border border-ink-200 hover:bg-ink-50 text-ink-700`;

export default function DetailHeader({ title, party, detail, amount, children }: {
  title: string; party?: { name: string; href: string } | null; detail?: string; amount: string; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl shadow-card border border-ink-200/80 px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-3" data-testid="detail-header">
      <div className="flex-1 min-w-[14rem]">
        <h1 className="text-lg font-bold text-ink-800 break-words">{title}</h1>
        <p className="text-sm text-ink-500">
          {party && <Link href={party.href} className="text-brand-700 font-medium hover:underline">{party.name}</Link>}
          {party && detail ? ' · ' : ''}{detail}
        </p>
      </div>
      <p className="text-lg font-bold text-ink-800 tabular-nums whitespace-nowrap">{amount}</p>
      <div className="flex flex-wrap gap-2 w-full sm:w-auto" data-testid="detail-actions">{children}</div>
    </div>
  );
}
