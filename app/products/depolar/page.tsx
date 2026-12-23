'use client';

// Depolar: Ana Depo her zaman vardır; kullanıcı ek depo açarsa kayıt ekranlarında depo seçimi çıkar.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { PRIMARY_BTN, SECONDARY_BTN } from '@/app/components/detail-header';
import { ArrowRight, ChevronRight, Loader2, Plus, RotateCcw, Warehouse } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';
import DepotNameForm from './name-form';

type Depot = { id: string; name: string; main: boolean; archived: boolean; products: number; materials: number };
type Transfer = { id: string; date: string; from: string; to: string; notes: string | null; items: Array<{ id: string; name: string; unit: string; quantity: number }> };

const contents = (d: Depot) => [d.products ? `${d.products} çeşit ürün` : '', d.materials ? `${d.materials} çeşit hammadde` : ''].filter(Boolean).join(' · ') || 'Boş';

export default function DepotsPage() {
  const router = useRouter();
  const [depots, setDepots] = useState<Depot[] | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, t] = await Promise.all([fetch('/api/warehouses?ozet=1').then(r => r.json()), fetch('/api/depo-tasima').then(r => r.json())]);
      if (!Array.isArray(d)) throw new Error(d?.error);
      setDepots(d);
      if (Array.isArray(t)) setTransfers(t);
    } catch (e: any) { setDepots(x => x ?? []); setError(e?.message || 'Depolar yüklenemedi, sayfayı yenileyin'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async (name: string) => {
    const r = await fetch('/api/warehouses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return d.error || 'Depo açılamadı';
    setAdding(false);
    await load();
    return null;
  };
  const act = async (id: string, url: string, init: RequestInit) => {
    setBusy(id); setError('');
    try {
      const r = await fetch(url, init);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error || 'İşlem yapılamadı');
      await load();
    } catch { setError('Bağlantı kurulamadı, tekrar deneyin'); } finally { setBusy(''); }
  };
  const undo = (t: Transfer) => {
    if (window.confirm(`${t.from} → ${t.to} taşıması geri alınsın mı? Ürünler eski yerine döner: ${t.from}.`)) act(t.id, `/api/depo-tasima/${t.id}`, { method: 'DELETE' });
  };

  const open = depots?.filter(d => !d.archived) ?? [];
  const closed = depots?.filter(d => d.archived) ?? [];
  const extra = open.length > 1;

  return (
    <AppShell>
      <div className="space-y-4 max-w-4xl">
        <BackLink href="/products" label="Ürünler" />
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="page-title">Depolar</h1>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAdding(true)} data-testid="depot-new" className={PRIMARY_BTN}><Plus className="w-4 h-4" /> Yeni depo</button>
            {(extra || closed.length > 0) && <button type="button" onClick={() => router.push('/products/depolar/tasi')} data-testid="depot-transfer" className={SECONDARY_BTN}><ArrowRight className="w-4 h-4" /> Depolar arası taşı</button>}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        {adding && <DepotNameForm saveLabel="Depoyu aç" onSave={create} onCancel={() => setAdding(false)} />}

        {!depots ? <div className="flex justify-center py-12"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : (
          <>
            <ul className="bg-white rounded-xl shadow-card border border-ink-200/80 divide-y divide-ink-100 overflow-hidden" data-testid="depot-list">
              {open.map(d => (
                <li key={d.id}>
                  <Link href={`/products/depolar/${d.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-ink-50">
                    <Warehouse className="w-5 h-5 text-brand-700 flex-shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-ink-800">{d.name}</span>
                      {d.main && <span className="ml-2 px-2 py-0.5 rounded-full bg-ink-100 text-ink-600 text-xs">Varsayılan</span>}
                      <span className="block text-sm text-ink-500">{contents(d)}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-ink-400" />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-500">
              {extra
                ? 'Alış, satış, üretim ve stok ekranlarında depo seçebilirsiniz. Seçmezseniz Ana Depo kullanılır.'
                : 'Bütün ürün ve hammaddeleriniz Ana Depo’da. İkinci bir depo açarsanız alış, satış, üretim ve stok ekranlarında depo seçimi çıkar.'}
            </p>

            {closed.length > 0 && (
              <section className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden">
                <h2 className="section-title px-4 py-3 bg-ink-50 border-b border-ink-100">Kapatılan depolar</h2>
                <ul className="divide-y divide-ink-100">
                  {closed.map(d => (
                    <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <Link href={`/products/depolar/${d.id}`} className="min-w-0 flex-1 text-ink-600 hover:underline">{d.name} <span className="text-ink-500">· {contents(d)}</span></Link>
                      <button type="button" disabled={!!busy} onClick={() => act(d.id, `/api/warehouses/${d.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ archived: false }) })}
                        className="px-3 py-1.5 border border-ink-200 rounded-lg text-ink-700 hover:bg-ink-50">Yeniden aç</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {transfers.length > 0 && (
              <section className="bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden" data-testid="transfer-list">
                <h2 className="section-title px-4 py-3 bg-ink-50 border-b border-ink-100">Depolar arası taşımalar</h2>
                <ul className="divide-y divide-ink-100">
                  {transfers.map(t => (
                    <li key={t.id} className="flex items-start gap-3 px-4 py-3 text-sm" data-testid="transfer-row">
                      <span className="text-xs text-ink-500 whitespace-nowrap pt-0.5">{new Date(t.date).toLocaleDateString('tr-TR')}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink-800">{t.from} → {t.to}</p>
                        <p className="text-ink-600 break-words">{t.items.slice(0, 5).map(i => `${i.name}: ${formatQty(i.quantity, i.unit)}`).join(', ')}{t.items.length > 5 ? ` ve ${t.items.length - 5} kalem daha` : ''}</p>
                        {t.notes && <p className="text-ink-500 break-words">{t.notes}</p>}
                      </div>
                      <button type="button" disabled={!!busy} onClick={() => undo(t)} className="flex items-center gap-1 px-2 py-1.5 text-xs text-ink-600 hover:bg-ink-50 rounded whitespace-nowrap"><RotateCcw className="w-3.5 h-3.5" /> Geri al</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
