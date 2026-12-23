'use client';

import { companyProfile } from '@/lib/company-profile';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { AnimatePresence, motion } from 'framer-motion';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import Modal from '@/app/components/modal';
import NumberInput from '@/app/components/number-input';
import StickySaveBar from '@/app/components/sticky-save-bar';
import { AnimatedNumber, CostVisual } from '@/app/components/cost-visual';
import { AlertTriangle, Check, Loader2, Plus, Trash2 } from '@/app/components/icons';
import { convertCurrency } from '@/lib/currency-convert';
import { MATERIAL_UNITS, isWeightMaterial, materialUnit } from '@/lib/material-units';
import { isQuantityPart, usesQuantity } from '@/lib/material-needs';
import { unitLabel } from '@/lib/units';
import UnitSelect from '@/app/components/unit-select';
import { soleLayers } from '@/lib/cost-layers';
import { COST_CURRENCIES, calcProductCost, marginFromPrice, priceFromMargin } from '@/lib/product-cost';
import { useLeaveGuard } from '@/lib/use-leave-guard';

type Mat = { id: string; name: string; pricePerKg: number; currency: string; unit?: string | null };
type Part = { key: number; materialId: string; name: string; grams: number; waste: number; /** Doluysa hammaddenin kendi biriminde miktar */ qty: number | null };
type Extra = { key: number; name: string; amount: number; currency: string };
type Form = { name: string; unit: string; currency: string; parts: Part[]; labor: number; laborCurrency: string; cift: number; koli: number; koliCurrency: string; extras: Extra[] };

let seq = 0;
const part = (p: Partial<Part> = {}): Part => ({ key: ++seq, materialId: '', name: '', grams: 0, waste: 0, qty: null, ...p });
const extra = (e: Partial<Extra> = {}): Extra => ({ key: ++seq, name: '', amount: 0, currency: 'TRY', ...e });
const fmt = (n: number, d = 2) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: d });
const input = 'w-full border border-ink-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-brand-600 outline-none';
const label = 'block text-xs font-medium text-ink-600 mb-1';
const MARGINS = [10, 20, 30, 40];

function Currency({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label={name} className={input}>
      {COST_CURRENCIES.map(c => <option key={c}>{c}</option>)}
    </select>
  );
}

// Canlı maliyet hesabı. Yazdıkça görsel dolar, birim maliyeti ve satış fiyatı değişir; tek kayıtla ürün kartına yazılır.
export default function MaliyetFormPage() {
  const { id } = useParams() as { id: string };
  const isNew = id === 'yeni';
  const router = useRouter();
  const user = useSession().data?.user as any;
  const profile = companyProfile(user?.companyType);
  const canWrite = !!user && user.role !== 'VIEWER';

  const [form, setForm] = useState<Form>({ name: '', unit: '', currency: 'TRY', parts: [part()], labor: 0, laborCurrency: 'TRY', cift: 0, koli: 0, koliCurrency: 'TRY', extras: [] });
  // Fiyat: kullanıcı marjı seçtiyse maliyetle birlikte değişir; fiyatı elle yazdıysa sabit kalır, marj değişir
  const [mode, setMode] = useState<'margin' | 'price'>('margin');
  const [margin, setMargin] = useState(20);
  const [price, setPrice] = useState(0);
  const [materials, setMaterials] = useState<Mat[]>([]);
  const [rates, setRates] = useState({ usdToTry: 1, eurToTry: 1 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [newMatFor, setNewMatFor] = useState<number | null>(null);
  const { guard } = useLeaveGuard(dirty && !saving);

  useEffect(() => { const p = companyProfile(user?.companyType); if (user && !p.recipe) router.replace(p.calculator ? '/hesaplayici' : '/products'); }, [user, router]);
  useEffect(() => {
    const get = (u: string) => fetch(u).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Bilgiler alınamadı'); return d; });
    Promise.all([get('/api/materials'), get('/api/company'), isNew ? null : get(`/api/products/${id}`)]).then(([mats, comp, p]) => {
      setMaterials(mats);
      setRates({ usdToTry: comp.usdToTry || 1, eurToTry: comp.eurToTry || 1 });
      if (!p) return;
      setForm({
        name: p.name, unit: p.unit, currency: p.currency, labor: p.laborCostPerPair || 0, laborCurrency: p.laborCurrency || 'USD',
        cift: p.ciftPerKoli || 0, koli: p.koliFiyati || 0, koliCurrency: p.koliCurrency || 'USD',
        parts: p.parts.length ? p.parts.map((x: any) => part({ materialId: x.materialId || '', name: x.name, grams: x.gramsPerPiece, waste: x.wasteRate, qty: x.quantity ?? null })) : [part()],
        extras: p.extraCosts.map((e: any) => extra({ name: e.name, amount: e.amount, currency: e.currency })),
      });
      if (p.unitPrice > 0) { setMode('price'); setPrice(p.unitPrice); }
    }).catch(e => setError(e?.message || 'Bilgiler alınamadı')).finally(() => setLoading(false));
  }, [id, isNew]);

  const set = (patch: Partial<Form>) => { setForm(f => ({ ...f, ...patch })); setDirty(true); setSaved(false); };
  const setPart = (key: number, patch: Partial<Part>) => set({ parts: form.parts.map(p => (p.key === key ? { ...p, ...patch } : p)) });
  const setExtra = (key: number, patch: Partial<Extra>) => set({ extras: form.extras.map(e => (e.key === key ? { ...e, ...patch } : e)) });
  const matById = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  const cost = calcProductCost({
    currency: form.currency,
    parts: form.parts.map(p => { const m = matById.get(p.materialId); return { name: p.name || m?.name || '', gramsPerPiece: p.grams, wasteRate: p.waste, quantity: p.qty, price: m?.pricePerKg ?? 0, priceCurrency: m?.currency ?? form.currency }; }),
    labor: form.labor, laborCurrency: form.laborCurrency, ciftPerKoli: form.cift, koliFiyati: form.koli, koliCurrency: form.koliCurrency,
    extras: form.extras,
  }, rates);
  const salePrice = mode === 'margin' ? priceFromMargin(cost.total, margin) : price;
  const saleMargin = cost.total > 0 ? (mode === 'margin' ? margin : marginFromPrice(cost.total, price)) : null;
  const profit = salePrice > 0 && cost.total > 0 ? salePrice - cost.total : null;
  const cur = form.currency;
  // Taban üreticisinde hesap çift içindir; diğerlerinde ürünün birimi yazar
  const unit = form.unit || profile.defaultUnit;
  const per = profile.recipeQuantity ? unitLabel(unit) : 'çift';
  const costTitle = `${per.charAt(0).toLocaleUpperCase('tr-TR')}${per.slice(1)} maliyeti`;

  const selectMaterial = (p: Part, m: Mat | undefined, id: string) => {
    // Gram ↔ miktar değişiyorsa eski sayı anlamını yitirir (200 gr, 200 metre değildir)
    const reset = m && usesQuantity(m) !== (p.qty !== null) ? { grams: 0, qty: usesQuantity(m) ? 0 : null } : {};
    setPart(p.key, { materialId: id, ...reset });
  };

  const changeCurrency = (c: string) => {
    // Elle yazılmış satış fiyatı yeni para birimine çevrilir
    if (mode === 'price' && price > 0) {
      const v = convertCurrency(price, form.currency, c, rates);
      if (Number.isFinite(v)) setPrice(Math.round(v * 100) / 100);
    }
    set({ currency: c });
  };

  const save = async () => {
    setError('');
    if (!form.name.trim()) { setError('Ürün adını girin.'); return; }
    setSaving(true);
    try {
      const res = await fetch(isNew ? '/api/product-costs' : `/api/product-costs/${id}`, {
        method: isNew ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name, ...(isNew ? { unit } : {}), currency: cur, unitPrice: salePrice,
          laborCostPerPair: form.labor, laborCurrency: form.laborCurrency, ciftPerKoli: form.cift, koliFiyati: form.koli, koliCurrency: form.koliCurrency,
          // Hiç doldurulmamış satırlar gönderilmez
          parts: form.parts.filter(p => p.materialId || p.name.trim() || p.grams > 0 || (p.qty ?? 0) > 0)
            .map(p => ({ materialId: p.materialId || null, name: p.name.trim() || matById.get(p.materialId)?.name || '', gramsPerPiece: p.grams, wasteRate: p.waste, quantity: p.qty })),
          extraCosts: form.extras.filter(e => e.name.trim() || e.amount > 0).map(({ name, amount, currency }) => ({ name, amount, currency })),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Kaydedilemedi');
      setDirty(false);
      setSaved(true);
      if (isNew) router.replace(`/maliyet/${d.id}`);
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); }
    finally { setSaving(false); }
  };

  if (loading) return <AppShell><div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div></AppShell>;

  return (
    <AppShell>
      <div className="space-y-5 max-w-6xl mx-auto">
        <div className="flex items-center gap-3">
          <BackLink variant="icon" href="/maliyet" label="Maliyet Hesaplama" />
          <div className="min-w-0">
            <h1 className="page-title truncate">{isNew ? 'Yeni maliyet hesabı' : form.name || 'Maliyet'}</h1>
            <p className="text-ink-500 text-sm">1 {per} için. {isNew ? 'Kaydedince ürün kartı oluşur.' : <Link href={`/products/${id}`} className="underline">Ürün kartını aç</Link>}</p>
          </div>
        </div>
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm" data-testid="cost-error">{error}</div>}
        {saved && <div role="status" className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm flex items-center gap-2" data-testid="cost-saved"><Check className="w-4 h-4" /> Ürün kartına kaydedildi.</div>}
        {cost.missingRates.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-sm flex items-start gap-2" data-testid="cost-rate-warning">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{cost.missingRates.join(' ve ')} kuru girilmemiş; tutarlar çevrilmeden toplanıyor. <Link href="/settings" className="underline font-medium">Ayarlar&apos;dan kuru girin</Link>.</span>
          </div>
        )}

        <fieldset disabled={!canWrite} className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          <div className="space-y-5 min-w-0">
            <section className={`bg-white rounded-xl shadow-card p-5 border border-ink-200/80 grid gap-3 ${profile.recipeQuantity && isNew ? 'grid-cols-2 sm:grid-cols-[1fr_140px_96px]' : 'grid-cols-[1fr_96px]'}`}>
              <div className={profile.recipeQuantity && isNew ? 'col-span-2 sm:col-span-1' : ''}><label className={label} htmlFor="cost-name">Ürün adı *</label>
                <input id="cost-name" value={form.name} onChange={e => set({ name: e.target.value })} placeholder={`ör. ${profile.examples.name}`} className={input} data-testid="cost-name" /></div>
              {profile.recipeQuantity && isNew && <div><span className={label}>Ürün birimi</span><UnitSelect value={unit} units={profile.units} onChange={u => set({ unit: u })} className={input} testid="cost-unit" /></div>}
              <div><span className={label}>Para birimi</span><Currency value={cur} onChange={changeCurrency} name="Para birimi" /></div>
            </section>

            <section className="bg-white rounded-xl shadow-card border border-ink-200/80">
              <div className="px-5 py-3 border-b border-ink-100">
                <h2 className="font-semibold text-ink-800">Hammadde</h2>
                <p className="text-xs text-ink-500">{profile.recipeQuantity ? 'Her malzemenin 1 birim ürün için net miktarını yazın; kg ile alınanlar gram olarak girilir.' : 'Her parça için hammaddeyi seçip net gramını yazın.'}</p>
              </div>
              <div className="divide-y divide-ink-100">
                <AnimatePresence initial={false}>
                  {form.parts.map((p, i) => {
                    const m = matById.get(p.materialId);
                    return (
                      <motion.div key={p.key} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                        className="px-5 py-3 space-y-2" data-testid={`cost-part-${i}`}>
                        <div className="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_90px_80px] gap-2">
                          <div className="col-span-2 sm:col-span-1"><span className={label}>Hammadde</span>
                            <select value={p.materialId} aria-label={`${i + 1}. parça hammaddesi`} data-testid={`cost-material-${i}`} className={input}
                              onChange={e => (e.target.value === '+' ? setNewMatFor(p.key) : selectMaterial(p, matById.get(e.target.value), e.target.value))}>
                              <option value="">Seçin</option>
                              {materials.filter(x => profile.recipeQuantity || isWeightMaterial(x) || x.id === p.materialId).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                              <option value="+">+ Yeni hammadde</option>
                            </select></div>
                          <label className="col-span-2 sm:col-span-1"><span className={label}>{profile.recipeQuantity ? 'Kullanım yeri' : 'Parça adı'}</span>
                            <input value={p.name} onChange={e => setPart(p.key, { name: e.target.value })} placeholder={m?.name ?? 'ör. Topuk'} className={input} /></label>
                          <label><span className={label}>{isQuantityPart({ quantity: p.qty }) ? `Net ${unitLabel(materialUnit(m))}` : 'Net gram'}</span><NumberInput min="0" decimals={p.qty !== null ? 4 : undefined} value={p.qty ?? p.grams} onValueChange={v => setPart(p.key, p.qty !== null ? { qty: v } : { grams: v })} placeholder="0" className={input} data-testid={`cost-grams-${i}`} /></label>
                          <label><span className={label}>Fire %</span><NumberInput min="0" value={p.waste} onValueChange={v => setPart(p.key, { waste: v })} placeholder="0" className={input} data-testid={`cost-waste-${i}`} /></label>
                        </div>
                        <div className="flex items-center justify-between text-xs text-ink-500">
                          <span>{m ? `${fmt(m.pricePerKg, 4)} ${m.currency}/${unitLabel(materialUnit(m))}` : p.grams > 0 || (p.qty ?? 0) > 0 ? <span className="text-amber-700">Hammadde seçilmedi, maliyete girmiyor</span> : ' '}</span>
                          <span className="flex items-center gap-2">
                            <b className="text-ink-800 tabular-nums" data-testid={`cost-part-cost-${i}`}>{fmt(cost.parts[i].cost, 4)} {cur}</b>
                            <button type="button" aria-label={`${i + 1}. parçayı sil`} onClick={() => set({ parts: form.parts.filter(x => x.key !== p.key) })} className="p-1.5 text-ink-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
              <button type="button" onClick={() => set({ parts: [...form.parts, part()] })} data-testid="cost-add-part"
                className="w-full flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-brand-700 hover:bg-brand-50 border-t border-ink-100 rounded-b-xl"><Plus className="w-4 h-4" /> {profile.terms.part} ekle</button>
            </section>

            <section className="bg-white rounded-xl shadow-card p-5 border border-ink-200/80 space-y-4">
              <h2 className="font-semibold text-ink-800">İşçilik ve diğer</h2>
              <div className="grid grid-cols-[1fr_96px] gap-3">
                <label><span className={label}>İşçilik ({per} başına)</span><NumberInput min="0" value={form.labor} onValueChange={v => set({ labor: v })} placeholder="0" className={input} data-testid="cost-labor" /></label>
                <div><span className={label}>Döviz</span><Currency value={form.laborCurrency} onChange={v => set({ laborCurrency: v })} name="İşçilik dövizi" /></div>
              </div>
              <div className="grid grid-cols-[1fr_1fr_96px] gap-3">
                <label><span className={label}>Koli fiyatı</span><NumberInput min="0" value={form.koli} onValueChange={v => set({ koli: v })} placeholder="0" className={input} data-testid="cost-koli" /></label>
                <label><span className={label}>Koli içi {per}</span><NumberInput min="0" value={form.cift} onValueChange={v => set({ cift: v })} placeholder="0" className={input} data-testid="cost-cift" /></label>
                <div><span className={label}>Döviz</span><Currency value={form.koliCurrency} onChange={v => set({ koliCurrency: v })} name="Koli dövizi" /></div>
              </div>
              {form.koli > 0 && !(form.cift > 0) && <p className="text-xs text-amber-700">Koli içi {per} sayısını da yazın; yoksa koli maliyete girmez.</p>}
              {form.extras.map((e, i) => (
                <div key={e.key} className="grid grid-cols-[1fr_90px_80px_32px] gap-2 items-center">
                  <input value={e.name} onChange={x => setExtra(e.key, { name: x.target.value })} placeholder="ör. Boya, nakliye" aria-label={`${i + 1}. ek maliyet adı`} className={input} data-testid={`cost-extra-name-${i}`} />
                  <NumberInput min="0" value={e.amount} onValueChange={v => setExtra(e.key, { amount: v })} placeholder="0" aria-label={`${i + 1}. ek maliyet tutarı`} className={input} data-testid={`cost-extra-${i}`} />
                  <Currency value={e.currency} onChange={v => setExtra(e.key, { currency: v })} name={`${i + 1}. ek maliyet dövizi`} />
                  <button type="button" aria-label={`${i + 1}. ek maliyeti sil`} onClick={() => set({ extras: form.extras.filter(x => x.key !== e.key) })} className="p-1.5 text-ink-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => set({ extras: [...form.extras, extra({ currency: cur })] })} data-testid="cost-add-extra" className="flex items-center gap-1.5 text-sm font-medium text-brand-700"><Plus className="w-4 h-4" /> Ek maliyet (boya, nakliye…)</button>
            </section>
          </div>

          <aside className="lg:sticky lg:top-4 bg-white rounded-xl shadow-card border border-ink-200/80 overflow-hidden">
            <div className="p-5 space-y-3">
              <CostVisual shape={profile.recipeQuantity ? 'box' : 'sole'} layers={soleLayers({ ...cost, parts: cost.parts })} format={v => `${fmt(v, 4)} ${cur}`} emptyText={profile.recipeQuantity ? 'Malzeme ve miktarı yazdıkça koli dolar.' : 'Hammadde ve gramı yazdıkça taban dolar.'} />
              {cost.grams > 0 && form.parts.every(p => p.qty === null) && <p className="text-xs text-ink-500">1 {per} için {fmt(cost.grams)} gr hammadde (fire dahil)</p>}
            </div>
            <div className="bg-brand-700 text-white p-5">
              <p className="text-xs opacity-80">{costTitle}</p>
              <p className="text-3xl font-bold"><AnimatedNumber value={cost.total} suffix={` ${cur}`} testId="cost-total" /></p>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <div className="flex justify-between text-xs font-medium text-ink-600"><label htmlFor="cost-margin">Kâr marjı (satış üzerinden)</label><b data-testid="cost-margin-text">{saleMargin === null ? '—' : `%${saleMargin.toLocaleString('tr-TR')}`}</b></div>
                <input id="cost-margin" type="range" min={0} max={70} step={1} value={Math.max(0, Math.min(70, saleMargin ?? margin))} className="w-full accent-brand-700"
                  onChange={e => { setMode('margin'); setMargin(Number(e.target.value)); setDirty(true); setSaved(false); }} />
                <div className="flex gap-1.5">
                  {MARGINS.map(m => (
                    <button key={m} type="button" data-testid={`cost-margin-${m}`} aria-pressed={saleMargin === m} onClick={() => { setMode('margin'); setMargin(m); setDirty(true); setSaved(false); }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border ${saleMargin === m ? 'bg-brand-700 text-white border-brand-700' : 'border-ink-200 text-ink-600 hover:bg-ink-50'}`}>%{m}</button>
                  ))}
                </div>
              </div>
              <label className="block"><span className={label}>Satış fiyatı ({cur})</span>
                <NumberInput min="0" decimals={4} value={salePrice} onValueChange={v => { setMode('price'); setPrice(v); setDirty(true); setSaved(false); }} placeholder="0" className={`${input} text-lg font-semibold`} data-testid="cost-price" /></label>
              {profit !== null && <p className={`text-sm font-medium ${profit < 0 ? 'text-red-600' : 'text-emerald-700'}`} data-testid="cost-profit">{profit < 0 ? 'Zarar' : 'Kâr'}: {per} başına {fmt(Math.abs(profit))} {cur}</p>}
            </div>
          </aside>
        </fieldset>
        {canWrite && <StickySaveBar summaryLabel={`${costTitle} → satış`} summaryValue={<>{fmt(cost.total)} → {fmt(salePrice)} {cur}</>} onSave={save} saving={saving} saveLabel={isNew ? 'Ürün olarak kaydet' : 'Kaydet'} />}
      </div>
      {guard}
      <NewMaterial units={profile.recipeQuantity} defaultCurrency={profile.costCurrency} open={newMatFor !== null} onClose={() => setNewMatFor(null)} onCreated={m => { setMaterials(l => [m, ...l]); const row = form.parts.find(p => p.key === newMatFor); if (row) selectMaterial(row, m, m.id); setNewMatFor(null); }} />
    </AppShell>
  );
}

function NewMaterial({ units, defaultCurrency, open, onClose, onCreated }: { units: boolean; defaultCurrency: string; open: boolean; onClose: () => void; onCreated: (m: Mat) => void }) {
  const [f, setF] = useState({ name: '', price: 0, currency: 'USD', unit: 'kg' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setF({ name: '', price: 0, currency: defaultCurrency, unit: 'kg' }); setError(''); } }, [open, defaultCurrency]);
  const save = async () => {
    if (!f.name.trim() || !(f.price > 0)) { setError(`Ad ve ${unitLabel(f.unit)} fiyatını girin.`); return; }
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/materials', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name.trim(), pricePerKg: f.price, currency: f.currency, unit: f.unit }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Kaydedilemedi');
      onCreated(d);
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setBusy(false); }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title="Yeni hammadde">
      <div className="space-y-3">
        <label className="block"><span className={label}>Hammadde adı</span><input autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} className={input} data-testid="cost-mat-name" /></label>
        {units && <div><span className={label}>Birim</span><UnitSelect value={f.unit} units={MATERIAL_UNITS} onChange={u => setF({ ...f, unit: u })} className={input} testid="cost-mat-unit" /></div>}
        <div className="grid grid-cols-[1fr_96px] gap-3">
          <label><span className={label}>{f.unit === 'kg' ? 'Kg fiyatı' : `${unitLabel(f.unit)} fiyatı`}</span><NumberInput min="0" value={f.price} onValueChange={v => setF({ ...f, price: v })} className={input} data-testid="cost-mat-price" /></label>
          <div><span className={label}>Döviz</span><Currency value={f.currency} onChange={v => setF({ ...f, currency: v })} name="Hammadde dövizi" /></div>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="button" onClick={save} disabled={busy} data-testid="cost-mat-save" className="w-full py-2.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold disabled:opacity-60">Hammaddeyi ekle</button>
      </div>
    </Modal>
  );
}
