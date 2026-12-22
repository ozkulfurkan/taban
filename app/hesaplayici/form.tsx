'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import NumberInput from '@/app/components/number-input';
import StickySaveBar from '@/app/components/sticky-save-bar';
import { AnimatedNumber, CostVisual } from '@/app/components/cost-visual';
import { Check, Loader2, Plus, RefreshCw, Trash2 } from '@/app/components/icons';
import { calcResults, unnamedItem } from '@/lib/material-calc';
import { mixLayers } from '@/lib/cost-layers';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { MATERIAL_NAMES_ID, MaterialNamesList, useMaterialNames } from './name-suggestions';
import { VadeFields, VadeResult } from './vade';

type Item = { key: number; name: string; qty: number; currency: string; unitPriceExVat: number; unitPriceInVat: number };
type Form = {
  name: string; notes: string; kurUsd: number; kurEur: number; kdvRate: number;
  laborPerKg: number; laborCur: string; vadeOrani: number; vadeAy: number; items: Item[];
};

let seq = 0;
// Hazır hammadde satırı yok (G-19): yeni hesaplama tek boş satırla başlar; ad yazarken firmanın eski adları önerilir.
const item = (p: Partial<Item> = {}): Item => ({ key: ++seq, name: '', qty: 0, currency: 'TRY', unitPriceExVat: 0, unitPriceInVat: 0, ...p });
const fmt = (n: number, d = 2) => n.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const input = 'w-full border border-ink-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-brand-600 outline-none';
const label = 'block text-xs font-medium text-ink-600 mb-1';

function Currency({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label={name} className={input}>
      <option value="TRY">TL</option><option value="USD">USD</option><option value="EUR">EUR</option>
    </select>
  );
}

/** Hammaddeci maliyet hesabı (yeni ve kayıtlı): yazdıkça kazan dolar, kg maliyeti değişir */
export default function HesaplayiciForm({ id }: { id?: string }) {
  const router = useRouter();
  const names = useMaterialNames();
  const [f, setF] = useState<Form>({ name: '', notes: '', kurUsd: 0, kurEur: 0, kdvRate: 0.2, laborPerKg: 0, laborCur: 'TRY', vadeOrani: 0, vadeAy: 0, items: [item()] });
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [kurBusy, setKurBusy] = useState(false);
  const [error, setError] = useState('');
  const { guard } = useLeaveGuard(dirty && !saving && !deleting);

  // auto: ilk açılışta; kullanıcının bu arada yazdığı kur ezilmez ve hata gösterilmez
  const fetchRates = async (auto: boolean) => {
    setKurBusy(true);
    try {
      const r = await fetch('/api/tcmb-rates');
      const d = await r.json();
      if (!r.ok || !d.usd) throw new Error();
      setF(p => ({ ...p, kurUsd: auto && p.kurUsd ? p.kurUsd : d.usd, kurEur: auto && p.kurEur ? p.kurEur : d.eur }));
      if (!auto) { setDirty(true); setSaved(false); }
    } catch { if (!auto) setError('TCMB kuru alınamadı; kuru elle yazabilirsiniz.'); }
    finally { setKurBusy(false); }
  };

  useEffect(() => {
    if (!id) { void fetchRates(true); return; }
    fetch(`/api/hesaplayici/${id}`).then(r => r.json()).then(d => {
      if (d.error) { router.replace('/hesaplayici'); return; }
      const kdv = d.kdvRate ?? 0.2;
      setF({
        name: d.name || '', notes: d.notes || '', kurUsd: d.kurUsd || 0, kurEur: d.kurEur || 0, kdvRate: kdv,
        laborPerKg: d.laborPerKg || 0, laborCur: d.laborCur || 'TRY', vadeOrani: d.vadeOrani || 0, vadeAy: d.vadeAy || 0,
        items: (d.items || []).map((i: any) => item({ name: i.name, qty: i.qty, currency: i.currency, unitPriceExVat: i.unitPriceExVat, unitPriceInVat: i.unitPriceExVat * (1 + kdv) })),
      });
    }).catch(() => router.replace('/hesaplayici')).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const set = (patch: Partial<Form>) => { setF(p => ({ ...p, ...patch })); setDirty(true); setSaved(false); };
  const setItem = (key: number, patch: Partial<Item>) => set({ items: f.items.map(i => (i.key === key ? { ...i, ...patch } : i)) });
  const r = calcResults(f.items, f.kurUsd, f.kurEur, f.kdvRate, f.laborPerKg, f.laborCur, f.vadeOrani, f.vadeAy);
  const needs = (c: string) => f.laborCur === c && f.laborPerKg > 0 || f.items.some(i => i.currency === c && i.unitPriceExVat > 0);
  const noRate = [needs('USD') && !f.kurUsd && 'USD', needs('EUR') && !f.kurEur && 'EUR'].filter(Boolean);

  const save = async () => {
    setError('');
    if (!f.name.trim()) { setError('Hesaplama adı zorunludur'); return; }
    const n = unnamedItem(f.items);
    if (n) { setError(`${n}. satırda malzeme adı yok. Adsız satır kaydedilmez; adını yazın ya da satırı silin.`); return; }
    setSaving(true);
    try {
      const { items, ...rest } = f;
      const res = await fetch(id ? `/api/hesaplayici/${id}` : '/api/hesaplayici', {
        method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...rest, items: items.map(({ name, qty, currency, unitPriceExVat }) => ({ name, qty, currency, unitPriceExVat })) }),
      });
      const d = await res.json();
      if (!res.ok) { setError(d.error || 'Kayıt hatası'); return; }
      setDirty(false);
      setSaved(true);
      if (!id) router.replace(`/hesaplayici/${d.id}`);
    } catch { setError('Bağlantı hatası'); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/hesaplayici/${id}`, { method: 'DELETE' });
      if (!res.ok) { setError((await res.json().catch(() => ({}))).error || 'Silinemedi'); setDeleting(false); setAskDelete(false); return; }
      router.push('/hesaplayici');
    } catch { setError('Bağlantı hatası'); setDeleting(false); setAskDelete(false); }
  };

  if (loading) return <AppShell><div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div></AppShell>;

  return (
    <AppShell>
      <div className="space-y-5 max-w-6xl mx-auto">
        <div className="flex items-center gap-3">
          <BackLink variant="icon" href="/hesaplayici" label="Hesaplayıcı" />
          <div className="min-w-0 flex-1">
            <h1 className="page-title truncate">{id ? f.name || 'Hesaplama' : 'Yeni Hesaplama'}</h1>
            <p className="text-ink-500 text-sm">Hammadde kg maliyeti</p>
          </div>
          {id && (askDelete ? (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-ink-600">Silinsin mi?</span>
              <button onClick={remove} disabled={deleting} className="px-3 py-1.5 bg-red-600 text-white rounded-lg font-medium disabled:opacity-60">Sil</button>
              <button onClick={() => setAskDelete(false)} className="px-3 py-1.5 border border-ink-200 rounded-lg">Vazgeç</button>
            </div>
          ) : (
            <button onClick={() => setAskDelete(true)} aria-label="Hesaplamayı sil" className="p-2 text-ink-400 hover:text-red-600"><Trash2 className="w-5 h-5" /></button>
          ))}
        </div>
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm" data-testid="calc-error">{error}</div>}
        {saved && <div role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm flex items-center gap-2"><Check className="w-4 h-4" /> Kaydedildi.</div>}
        {noRate.length > 0 && <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-sm" data-testid="calc-rate-warning">{noRate.join(' ve ')} kuru boş; bu dövizdeki tutarlar maliyete girmiyor.</div>}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5 items-start">
          <div className="space-y-5 min-w-0">
            <section className="bg-white rounded-xl shadow-card p-5 border border-ink-200/80">
              <label htmlFor="calc-name" className={label}>Hesaplama adı *</label>
              <input id="calc-name" value={f.name} onChange={e => set({ name: e.target.value })} placeholder="Örn: Beyaz Taban Formülü #1" className={input} />
            </section>

            <section className="bg-white rounded-xl shadow-card border border-ink-200/80">
              <div className="px-5 py-3 border-b border-ink-100">
                <h2 className="font-semibold text-ink-800">Karışım</h2>
                <p className="text-xs text-ink-500">Malzemeyi, kaç kg konduğunu ve kg fiyatını yazın. Fiyatın KDV hariç ya da dahil olanını girmeniz yeterli.</p>
              </div>
              <MaterialNamesList names={names} />
              <div className="divide-y divide-ink-100">
                <AnimatePresence initial={false}>
                  {f.items.map((i, k) => (
                    <motion.div key={i.key} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                      className="px-5 py-3 grid grid-cols-2 sm:grid-cols-[1.6fr_90px_84px_1fr_1fr_32px] gap-2 items-end" data-testid={`calc-item-${k}`}>
                      <label className="col-span-2 sm:col-span-1"><span className={label}>Malzeme{r.totalWeight > 0 && i.qty > 0 && <b className="ml-1.5 text-brand-700" data-testid={`calc-share-${k}`}>%{((i.qty / r.totalWeight) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</b>}</span>
                        <input value={i.name} onChange={e => setItem(i.key, { name: e.target.value })} placeholder="Malzeme adı" list={MATERIAL_NAMES_ID} className={input} /></label>
                      <label><span className={label}>Miktar (kg)</span><NumberInput min="0" value={i.qty} onValueChange={v => setItem(i.key, { qty: v })} placeholder="0" className={input} data-testid={`calc-qty-${k}`} /></label>
                      <div><span className={label}>Döviz</span><Currency value={i.currency} onChange={v => setItem(i.key, { currency: v })} name={`${k + 1}. satır dövizi`} /></div>
                      <label><span className={label}>KDV hariç/kg</span><NumberInput min="0" value={i.unitPriceExVat} onValueChange={v => setItem(i.key, { unitPriceExVat: v, unitPriceInVat: v * (1 + f.kdvRate) })} placeholder="0" className={input} data-testid={`calc-ex-${k}`} /></label>
                      <label><span className={label}>KDV dahil/kg</span><NumberInput min="0" value={i.unitPriceInVat} onValueChange={v => setItem(i.key, { unitPriceInVat: v, unitPriceExVat: v / (1 + f.kdvRate) })} placeholder="0" className={input} data-testid={`calc-inc-${k}`} /></label>
                      <button type="button" aria-label={`${k + 1}. satırı sil`} onClick={() => set({ items: f.items.filter(x => x.key !== i.key) })}
                        className="col-span-2 sm:col-span-1 justify-self-end p-2 text-ink-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              <button type="button" onClick={() => set({ items: [...f.items, item({ currency: f.items[f.items.length - 1]?.currency ?? 'TRY' })] })} data-testid="calc-add"
                className="w-full flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-brand-700 hover:bg-brand-50 border-t border-ink-100 rounded-b-xl"><Plus className="w-4 h-4" /> Malzeme ekle</button>
            </section>

            <section className="bg-white rounded-xl shadow-card p-5 border border-ink-200/80 space-y-4">
              <h2 className="font-semibold text-ink-800">İşçilik, vade ve kur</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="grid grid-cols-[1fr_84px] gap-2">
                  <label><span className={label}>kg başına işçilik</span><NumberInput min="0" value={f.laborPerKg} onValueChange={v => set({ laborPerKg: v })} placeholder="0" className={input} data-testid="calc-labor" /></label>
                  <div><span className={label}>Döviz</span><Currency value={f.laborCur} onChange={v => set({ laborCur: v })} name="İşçilik dövizi" /></div>
                </div>
                <label><span className={label}>KDV oranı</span>
                  <select value={f.kdvRate} onChange={e => { const k = parseFloat(e.target.value); set({ kdvRate: k, items: f.items.map(i => ({ ...i, unitPriceInVat: i.unitPriceExVat * (1 + k) })) }); }} className={input}>
                    <option value={0.08}>%8</option><option value={0.1}>%10</option><option value={0.18}>%18</option><option value={0.2}>%20</option>
                  </select></label>
                <VadeFields oran={f.vadeOrani} ay={f.vadeAy} onOran={v => set({ vadeOrani: v })} onAy={v => set({ vadeAy: v })} />
                <div className="sm:col-span-2 grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                  <label><span className={label}>USD kuru (₺)</span><NumberInput min="0" value={f.kurUsd} onValueChange={v => set({ kurUsd: v })} placeholder="0" className={input} data-testid="calc-usd" /></label>
                  <label><span className={label}>EUR kuru (₺)</span><NumberInput min="0" value={f.kurEur} onValueChange={v => set({ kurEur: v })} placeholder="0" className={input} data-testid="calc-eur" /></label>
                  <button type="button" onClick={() => { setError(''); void fetchRates(false); }} disabled={kurBusy} title="Merkez Bankası kurunu getir"
                    className="flex items-center gap-1.5 px-3 py-2 border border-brand-200 rounded-lg text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50">
                    {kurBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} TCMB</button>
                </div>
                <label className="sm:col-span-2"><span className={label}>Notlar</span><input value={f.notes} onChange={e => set({ notes: e.target.value })} placeholder="İsteğe bağlı" className={input} /></label>
              </div>
            </section>
          </div>

          <aside className="lg:sticky lg:top-4 bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden">
            <div className="p-5"><CostVisual shape="tank" layers={mixLayers(f.items)} format={v => `${fmt(v)} kg`} emptyText="Malzeme ve miktar yazdıkça kazan dolar." /></div>
            <div className="bg-brand-700 text-white p-5 space-y-3">
              <div>
                <p className="text-xs opacity-80">1 kg maliyeti (KDV dahil)</p>
                <p className="text-3xl font-bold"><AnimatedNumber value={r.perKgUSD} decimals={4} suffix=" $" testId="calc-usd-kg" /></p>
                <p className="text-lg font-semibold opacity-90"><AnimatedNumber value={r.perKgTL} suffix=" ₺" testId="calc-tl-kg" /></p>
              </div>
              <VadeResult r={r} ay={f.vadeAy} />
            </div>
            <dl className="p-5 space-y-1.5 text-sm">
              {([['Toplam ağırlık', `${fmt(r.totalWeight)} kg`], ['Malzeme (KDV hariç)', `${fmt(r.matCostExVat)} ₺`], ['KDV', `${fmt(r.kdvAmount)} ₺`], ['İşçilik', `${fmt(r.laborTL)} ₺`]] as const).map(([a, b]) => (
                <div key={a} className="flex justify-between"><dt className="text-ink-500">{a}</dt><dd className="font-medium text-ink-800 tabular-nums">{b}</dd></div>
              ))}
            </dl>
          </aside>
        </div>
        <StickySaveBar summaryLabel="1 kg maliyeti" summaryValue={<>{fmt(r.vadeli ? r.vadeliPerKgUSD : r.perKgUSD, 4)} $ · {fmt(r.vadeli ? r.vadeliPerKgTL : r.perKgTL)} ₺{r.vadeli ? ' (vadeli)' : ''}</>} onSave={save} saving={saving} />
      </div>
      {guard}
    </AppShell>
  );
}
