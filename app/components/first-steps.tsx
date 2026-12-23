'use client';

// Yeni firmanın ana sayfasındaki "İlk adımlar" kartı: firma bilgisi → müşteri → ürün → satış. Hepsi bitince ya da gizlenince kaybolur.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle, ChevronRight, X } from '@/app/components/icons';
import { canSeePage, type AccessUser } from '@/lib/access';

export type FirstStepsState = { company: boolean; customer: boolean; product: boolean; sale: boolean };

const STEPS: Array<{ key: keyof FirstStepsState; title: string; hint: string; href: string }> = [
  { key: 'company', title: 'Firma bilgilerinizi girin', hint: 'Vergi no, adres ve logo belgelerinizde görünür', href: '/settings' },
  { key: 'customer', title: 'İlk müşterinizi ekleyin', hint: 'Yalnız ad ve para birimi yeter', href: '/customers/new' },
  { key: 'product', title: 'İlk ürününüzü ekleyin', hint: 'Birimi, fiyatı ve varsa stoğu', href: '/products/new' },
  { key: 'sale', title: 'İlk satışınızı yapın', hint: 'Stok ve müşteri bakiyesi kendiliğinden güncellenir', href: '/invoices/new' },
];

export default function FirstSteps({ state, user }: { state: FirstStepsState | null | undefined; user: (AccessUser & { companyId?: string }) | undefined }) {
  const key = `first_steps_hidden_${user?.companyId ?? ''}`;
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(key) === '1'); } catch { setHidden(false); } }, [key]);
  if (!state || hidden) return null;
  const steps = STEPS.filter(s => canSeePage(user, s.href));
  if (!steps.length || steps.every(s => state[s.key])) return null;
  const next = steps.find(s => !state[s.key]);
  const done = steps.filter(s => state[s.key]).length;
  return (
    <section className="card p-5" data-testid="first-steps" aria-label="İlk adımlar">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ink-900">İlk adımlar</h2>
          <p className="text-sm text-ink-500">{done} / {steps.length} tamamlandı</p>
        </div>
        <button type="button" aria-label="İlk adımları gizle" title="Gizle" data-testid="first-steps-hide" className="p-2 -m-1 text-ink-400 hover:text-ink-700 rounded-lg"
          onClick={() => { setHidden(true); try { localStorage.setItem(key, '1'); } catch { /* yalnız bu oturumda gizlenir */ } }}><X className="w-4 h-4" /></button>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => {
          const ok = state[s.key];
          const cls = `h-full flex items-center gap-3 rounded-lg border px-3 py-3 ${ok ? 'border-emerald-200 bg-emerald-50' : s === next ? 'border-brand-300 bg-brand-50 hover:bg-brand-100' : 'border-ink-200 hover:bg-ink-50'}`;
          const body = (<>
            {ok ? <CheckCircle className="w-6 h-6 text-emerald-600 flex-shrink-0" />
              : <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${s === next ? 'bg-brand-700 text-white' : 'bg-ink-100 text-ink-600'}`}>{i + 1}</span>}
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-medium ${ok ? 'text-emerald-900' : 'text-ink-900'}`}>{s.title}</span>
              <span className="block text-xs text-ink-500">{ok ? 'Tamam' : s.hint}</span>
            </span>
            {!ok && <ChevronRight className="w-4 h-4 text-ink-400 flex-shrink-0" />}
          </>);
          return <li key={s.key} data-testid={`first-step-${s.key}`} data-done={ok}>{ok ? <div className={cls}>{body}</div> : <Link href={s.href} className={cls}>{body}</Link>}</li>;
        })}
      </ol>
    </section>
  );
}
