'use client';

import { companyProfile } from '@/lib/company-profile';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import { Calculator, ChevronRight, Loader2, Plus, Search } from '@/app/components/icons';
import { matchesText } from '@/lib/search';

type Row = { id: string; name: string; code: string | null; unit: string; unitPrice: number; currency: string; partCount: number; cost: number; margin: number | null; rateMissing: boolean };
const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Tabancı: ürünlerin maliyeti ve kârı tek listede; satıra dokununca canlı hesap açılır.
export default function MaliyetPage() {
  const router = useRouter();
  const user = useSession().data?.user as any;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => { const p = companyProfile(user?.companyType); if (user && !p.recipe) router.replace(p.calculator ? '/hesaplayici' : '/products'); }, [user, router]);
  useEffect(() => {
    fetch('/api/product-costs').then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setRows(d.items); })
      .catch(e => { setError(e?.message || 'Liste alınamadı'); setRows([]); });
  }, []);
  const shown = useMemo(() => (rows ?? []).filter(r => !q.trim() || matchesText(`${r.name} ${r.code ?? ''}`, q.trim())), [rows, q]);

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title">Maliyet Hesaplama</h1>
            <p className="text-ink-500 text-sm">{companyProfile(user?.companyType).recipeQuantity ? 'Ürün maliyeti' : 'Çift maliyeti'}, satış fiyatı ve kâr. <Link href="/calculations" className="underline">Eski hesaplamalar</Link></p>
          </div>
          {user?.role !== 'VIEWER' && (
            <Link href="/maliyet/yeni" data-testid="cost-new" className="flex items-center gap-2 px-4 py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium shadow-sm">
              <Plus className="w-4 h-4" /> Yeni maliyet hesabı
            </Link>
          )}
        </div>
        {error && <p className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</p>}
        {rows === null ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
        ) : !rows.length ? (!error &&
          <div className="text-center py-16 bg-white rounded-xl shadow-card border border-ink-200/80">
            <Calculator className="w-12 h-12 text-ink-300 mx-auto mb-3" />
            <p className="text-ink-600 font-medium">Henüz ürün yok</p>
            <p className="text-ink-500 text-sm mt-1">Yeni maliyet hesabıyla başlayın; kaydedince ürün kartı kendiliğinden oluşur.</p>
          </div>
        ) : (
          <>
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün adı veya kod" aria-label="Ürün ara"
                className="w-full pl-9 pr-3 py-2 border border-ink-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80 divide-y divide-ink-100">
              {shown.map(r => (
                <Link key={r.id} href={`/maliyet/${r.id}`} data-testid={`cost-row-${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-50/80">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink-800 truncate">{r.name}</p>
                    <p className="text-xs text-ink-500">{[r.code, r.partCount ? `${r.partCount} parça` : 'Reçete girilmemiş'].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-semibold text-ink-800">{r.cost > 0 ? `${fmt(r.cost)} ${r.currency}` : '—'}</p>
                    <p className="text-xs text-ink-500">Satış {r.unitPrice > 0 ? `${fmt(r.unitPrice)} ${r.currency}` : '—'}</p>
                  </div>
                  <span className={`w-20 text-right text-xs font-semibold ${r.margin === null ? 'text-ink-400' : r.margin < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {r.rateMissing ? 'Kur eksik' : r.margin === null ? '—' : `${r.margin < 0 ? 'Zarar' : 'Kâr'} %${Math.abs(r.margin).toLocaleString('tr-TR')}`}
                  </span>
                  <ChevronRight className="w-4 h-4 text-ink-300" />
                </Link>
              ))}
              {!shown.length && <p className="px-4 py-8 text-center text-sm text-ink-500">Aramaya uyan ürün yok.</p>}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
