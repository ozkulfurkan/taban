'use client';

// G-27 F-1/E-3: sipariş başında tek bakışta durum çizgisi ve tek dokunuşla sonraki adım.
// Ana aşamalar: Alındı → Üretimde → Hazır → Sevk → Cariye işlendi. Kalıplama / boya / paketleme "Üretimde"nin altında yazılır.
import Link from 'next/link';
import { Check, Loader2, Truck, Factory, Package } from '@/app/components/icons';
import { nextStep, timelineStages, type Stage } from '@/lib/order-timeline';

// Hesap lib/order-timeline.ts'de (mobil de aynısını kullanır)
export { nextStep, timelineStages };

export function OrderTimeline({ stages, step, orderId, busy, onStatus, editable, cancelled }: {
  stages: Stage[]; step: ReturnType<typeof nextStep>; orderId: string; busy: boolean; editable: boolean; cancelled: boolean;
  onStatus: (to: string) => void;
}) {
  if (cancelled) {
    return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-800 font-semibold" data-testid="order-timeline">Sipariş iptal edildi</div>;
  }
  return (
    <div className="bg-white rounded-xl p-4 shadow-card border border-ink-200/80 space-y-4" data-testid="order-timeline">
      <ol className="grid grid-cols-5 gap-1">
        {stages.map((s, i) => {
          const dot = s.state === 'done' ? 'bg-emerald-600 text-white border-emerald-600'
            : s.state === 'partial' ? 'bg-amber-400 text-white border-amber-400'
              : s.state === 'current' ? 'bg-white text-brand-700 border-brand-600 ring-4 ring-brand-100' : 'bg-white text-ink-300 border-ink-200';
          return (
            <li key={s.key} className="relative flex flex-col items-center text-center min-w-0" data-testid={`tl-${s.key}`} data-state={s.state}>
              {i > 0 && <span className={`absolute top-4 right-1/2 w-full h-0.5 -z-0 ${s.state === 'todo' ? 'bg-ink-200' : 'bg-emerald-500'}`} aria-hidden="true" />}
              <span className={`relative z-10 w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold ${dot}`}>
                {s.state === 'done' ? <Check className="w-4 h-4" /> : s.state === 'partial' ? '½' : i + 1}
              </span>
              <span className={`mt-1.5 text-xs sm:text-sm font-semibold leading-tight ${s.state === 'todo' ? 'text-ink-400' : 'text-ink-800'}`}>{s.label}</span>
              {s.sub && <span className="text-[11px] text-ink-500 leading-tight mt-0.5" data-testid={`tl-${s.key}-sub`}>{s.sub}</span>}
            </li>
          );
        })}
      </ol>
      {editable && step && (
        <div className="flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
          <span className="text-sm text-ink-500">Sıradaki adım:</span>
          {step.kind === 'status' && (
            <button type="button" onClick={() => onStatus(step.to)} disabled={busy} data-testid="order-next"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white text-sm font-semibold">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : step.to === 'IN_PRODUCTION' ? <Factory className="w-4 h-4" /> : <Package className="w-4 h-4" />} {step.label}
            </button>
          )}
          {step.kind === 'ship' && (
            <Link href={`/sevkiyat/yeni?orderId=${orderId}`} data-testid="order-next-ship"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
              <Truck className="w-4 h-4" /> Sevk et
            </Link>
          )}
          {step.kind === 'confirm' && <span className="text-sm font-semibold text-amber-700" data-testid="order-next-confirm">{step.label} (aşağıda)</span>}
        </div>
      )}
    </div>
  );
}
