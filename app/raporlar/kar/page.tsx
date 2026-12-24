'use client';

// Aylık kâr (lib/reports/profit.ts): satıştan kâra inen döküm ve ürün listesi. Tutarlar TL.
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import MonthNav from '@/app/components/month-nav';
import { AlertTriangle, ArrowLeft, Loader2 } from '@/app/components/icons';
import { canSeePage } from '@/lib/access';
import { isMonth, thisMonth } from '@/lib/reports/period';
import type { ProfitReport } from '@/lib/reports/profit';
import { fmtMoney, fmtQty } from '@/lib/reports/registry';

const tl = (n: number) => fmtMoney(n, 'TL');
const SOURCE = { recipe: 'Reçete', purchase: 'Son alış fiyatı', service: 'Hizmet' } as const;
const PERSONNEL_KEY = 'kar_personel';

export default function ProfitPage() {
  return <Suspense fallback={null}><Profit /></Suspense>;
}

function Line({ label, value, minus, strong, sub, testId }: { label: ReactNode; value: number; minus?: boolean; strong?: boolean; sub?: boolean; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? 'py-3 font-semibold text-ink-900' : sub ? 'py-1 pl-4 text-sm text-ink-500' : 'py-2 text-sm text-ink-700'}`}>
      <span className="min-w-0">{label}</span>
      <span className="tabular-nums whitespace-nowrap" data-testid={testId}>{minus && value !== 0 ? (value > 0 ? '− ' : '+ ') : ''}{tl(minus ? Math.abs(value) : value)}</span>
    </div>
  );
}

function Profit() {
  const user = useSession().data?.user as any;
  const asked = useSearchParams()?.get('ay');
  const [month, setMonth] = useState(isMonth(asked) && asked <= thisMonth() ? asked : thisMonth());
  const [data, setData] = useState<ProfitReport | null>(null);
  const [error, setError] = useState('');
  const [personnel, setPersonnel] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => { try { setPersonnel(localStorage.getItem(PERSONNEL_KEY) === '1'); } catch { /* gizli pencere */ } }, []);
  useEffect(() => {
    let live = true;
    setData(null); setError(''); setAll(false);
    fetch(`/api/reports/profit?month=${month}`).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); if (live) setData(j); })
      .catch(e => { if (live) setError(e?.message || 'Rapor yüklenemedi'); });
    return () => { live = false; };
  }, [month]);
  const toggle = (on: boolean) => { setPersonnel(on); try { localStorage.setItem(PERSONNEL_KEY, on ? '1' : '0'); } catch { /* gizli pencere */ } };

  const staff = data?.personnel ?? 0;
  const profit = data ? Math.round((data.gross - data.expenses.total - (personnel ? staff : 0)) * 100) / 100 : 0;
  const unknown = data?.products.filter(p => p.cost === null) ?? [], known = data?.products.filter(p => p.cost !== null) ?? [];
  const canProduct = canSeePage(user, '/products');
  const name = (p: ProfitReport['products'][number]) => (p.productId && canProduct ? <Link href={`/products/${p.productId}`} className="hover:underline">{p.name}</Link> : p.name);

  return (
    <AppShell>
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/raporlar" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-ink-700"><ArrowLeft className="w-4 h-4" /> Raporlar</Link>
            <h1 className="page-title mt-1">Aylık kâr</h1>
          </div>
          <MonthNav value={month} onChange={setMonth} />
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {!data ? !error && <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : (
          <>
            {unknown.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="profit-unknown">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <p>{tl(data.unknownSales)} tutarındaki satışın maliyeti bilinmiyor ve <strong>kâra katılmadı</strong>. Ürüne eksiksiz reçete ya da alış fiyatı girince hesaba girer.</p>
              </div>
            )}
            <section className="card px-5 py-3 divide-y divide-ink-100" data-testid="profit-statement">
              <div className="pb-1">
                <Line label="Satışlar (KDV hariç)" value={data.sales} testId="profit-sales" />
                {data.returns > 0 && <Line label="İadeler" value={data.returns} minus testId="profit-returns" />}
                {data.unknownSales !== 0 && <Line label="Maliyeti bilinmeyen satışlar" value={data.unknownSales} minus testId="profit-unknown-sales" />}
                <Line label="Ürün maliyeti" value={data.cost} minus testId="profit-cost" />
              </div>
              <Line label="Brüt kâr" value={data.gross} strong testId="profit-gross" />
              <div className="py-1">
                <Line label={canSeePage(user, '/giderler') ? <Link href="/giderler" className="hover:underline">Giderler</Link> : 'Giderler'} value={data.expenses.total} minus testId="profit-expenses" />
                {data.expenses.categories.map(c => <Line key={c.category} label={c.category} value={c.amount} sub />)}
                {data.personnel !== null && (
                  <label className="flex items-center gap-2 py-2 text-sm text-ink-700 cursor-pointer">
                    <input type="checkbox" checked={personnel} onChange={e => toggle(e.target.checked)} className="w-4 h-4 accent-brand-700 shrink-0" data-testid="profit-personnel-toggle" />
                    <span className="flex-1">Maaş ve avans ödemelerini de düş<span className="block text-xs text-ink-500">Reçetelerde işçilik yazıyorsa kapalı bırakın, iki kez düşmesin.</span></span>
                    <span className={`tabular-nums whitespace-nowrap ${personnel ? '' : 'text-ink-400'}`} data-testid="profit-personnel">{personnel && staff > 0 ? '− ' : ''}{tl(staff)}</span>
                  </label>
                )}
              </div>
              <div className={`flex items-baseline justify-between gap-4 py-3 text-lg font-semibold ${profit < 0 ? 'text-red-700' : 'text-emerald-800'}`}>
                <span>{profit < 0 ? 'Zarar' : 'Kâr'}</span><span className="tabular-nums whitespace-nowrap" data-testid="profit-net">{tl(profit)}</span>
              </div>
            </section>
            <ul className="text-xs text-ink-500 space-y-1 list-disc pl-4">
              <li>Ürün maliyeti <strong>bugünkü</strong> hammadde, alış fiyatı ve kurla hesaplanır; satıldığı günkü maliyet değildir.</li>
              <li>Tedarikçiden alışlar ayrıca düşülmez, ürün maliyetinin içindedir.</li>
              <li>Ödediğiniz KDV’yi gider yazarsanız kâr olduğundan düşük görünür.</li>
              {data.rateFallback && <li className="text-amber-800">Bazı günlerin TCMB kuru bulunamadı; Ayarlar’daki kur kullanıldı.</li>}
            </ul>

            {unknown.length > 0 && (
              <section className="space-y-2">
                <h2 className="section-title">Maliyeti bilinmeyenler</h2>
                <ul className="card divide-y divide-ink-100">
                  {unknown.map(p => <li key={p.key} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span className="min-w-0"><span className="font-medium text-ink-900">{name(p)}</span><span className="block text-xs text-ink-500">{fmtQty(p.qty, p.unit)}{p.productId ? '' : ' · ürün kartı yok'}</span></span><span className="tabular-nums whitespace-nowrap">{tl(p.sales)}</span></li>)}
                </ul>
              </section>
            )}
            {known.length > 0 && (
              <section className="space-y-2" data-testid="profit-products">
                <h2 className="section-title">Ürünler</h2>
                <ul className="card divide-y divide-ink-100">
                  {(all ? known : known.slice(0, 20)).map(p => (
                    <li key={p.key} className="flex justify-between gap-3 px-4 py-2.5 text-sm" data-testid="profit-product">
                      <span className="min-w-0"><span className="font-medium text-ink-900">{name(p)}</span>
                        <span className="block text-xs text-ink-500">{fmtQty(p.qty, p.unit)} · satış {tl(p.sales)} · maliyet {tl(p.cost!)} ({SOURCE[p.source!]})</span></span>
                      <span className="text-right whitespace-nowrap tabular-nums"><span className={`font-semibold ${p.profit! < 0 ? 'text-red-700' : 'text-ink-900'}`}>{tl(p.profit!)}</span>
                        {p.margin !== null && <span className="block text-xs text-ink-500">%{p.margin.toLocaleString('tr-TR')}</span>}</span>
                    </li>
                  ))}
                </ul>
                {!all && known.length > 20 && <button onClick={() => setAll(true)} className="text-sm font-medium text-brand-700 hover:underline">Hepsini göster ({known.length})</button>}
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
