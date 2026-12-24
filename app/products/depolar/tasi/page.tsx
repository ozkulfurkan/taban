'use client';

// Depolar arası taşıma: çıkış ve varış deposu, ürünler ve miktarlar. Toplam stok değişmez.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import DecimalInput from '@/app/components/decimal-input';
import SearchPicker from '@/app/components/search-picker';
import { PRIMARY_BTN, SECONDARY_BTN } from '@/app/components/detail-header';
import { ArrowRight, Loader2, X } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';
import { isDecimalUnit } from '@/lib/units';

type Stock = { kind: 'product' | 'material'; id: string; name: string; code: string | null; unit: string; quantity: number };
type Depot = { id: string; name: string; archived: boolean };
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const input = 'mt-1 w-full px-3 min-h-[42px] border border-ink-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-600';

export default function TransferPage() {
  const router = useRouter();
  const start = useSearchParams()?.get('nereden') || 'ana';
  const [depots, setDepots] = useState<Depot[] | null>(null);
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState('');
  const [stock, setStock] = useState<Stock[] | null>(null);
  const [rows, setRows] = useState<Array<{ item: Stock; qty: string }>>([]);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/warehouses?ozet=1').then(r => r.json()).then(d => setDepots(Array.isArray(d) ? d : [])).catch(() => { setDepots([]); setError('Depolar yüklenemedi, sayfayı yenileyin'); });
  }, []);
  useEffect(() => {
    let live = true;
    setStock(null);
    fetch(`/api/warehouses/${from}`).then(r => r.json()).then(d => { if (live) setStock((d?.stock ?? []).filter((s: Stock) => s.quantity > 0)); }).catch(() => { if (live) setStock([]); });
    return () => { live = false; };
  }, [from]);

  const targets = (depots ?? []).filter(d => d.id !== from && !d.archived);
  const target = to && to !== from ? to : targets.length === 1 ? targets[0].id : '';
  const options = useMemo(() => (stock ?? []).filter(s => !rows.some(r => r.item.id === s.id))
    .map(s => ({ id: s.id, label: [s.code, s.name].filter(Boolean).join(' · '), sub: `Bu depoda ${formatQty(s.quantity, s.unit)}${s.kind === 'material' ? ' · hammadde' : ''}` })), [stock, rows]);

  const changeFrom = (id: string) => {
    if (rows.length && !window.confirm('Çıkış deposunu değiştirirseniz seçtiğiniz ürünler silinir. Devam edilsin mi?')) return;
    setFrom(id); setRows([]);
  };
  const setQty = (id: string, qty: string) => setRows(rs => rs.map(r => (r.item.id === id ? { ...r, qty } : r)));
  const over = rows.find(r => Number(r.qty) > r.item.quantity + 1e-6);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const empty = rows.find(r => !(Number(r.qty) > 0));
    const problem = !target ? 'Ürünlerin gideceği depoyu seçin' : !rows.length ? 'Taşınacak ürünü ekleyin' : empty ? `${empty.item.name}: miktar yazın` : over ? `${over.item.name}: bu depoda ${formatQty(over.item.quantity, over.item.unit)} var` : '';
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const r = await fetch('/api/depo-tasima', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromId: from, toId: target, date, notes, items: rows.map(x => ({ [x.item.kind === 'product' ? 'productId' : 'materialId']: x.item.id, quantity: Number(x.qty) })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { router.replace('/products/depolar'); return; }
      setError(d.error || 'Taşıma kaydedilemedi');
    } catch { setError('Bağlantı kurulamadı, tekrar deneyin'); }
    setBusy(false);
  };

  return (
    <AppShell>
      <form onSubmit={save} className="space-y-4 max-w-3xl">
        <BackLink href="/products/depolar" label="Depolar" />
        <h1 className="page-title">Depolar arası taşı</h1>
        {!depots ? <div className="flex justify-center py-12"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div> : depots.length < 2 ? (
          <p className="bg-white rounded-xl border border-ink-200/80 p-6 text-sm text-ink-600">Taşıma için önce Depolar sayfasından ikinci bir depo açın.</p>
        ) : (
          <>
            <div className="bg-white rounded-xl shadow-card border border-ink-200/80 p-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-ink-700">Hangi depodan?
                <select value={from} onChange={e => changeFrom(e.target.value)} className={input} data-testid="transfer-from">
                  {depots.filter(d => !d.archived || d.id === from).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-ink-700">Hangi depoya?
                <select value={target} onChange={e => { setTo(e.target.value); setError(''); }} className={input} data-testid="transfer-to">
                  <option value="">Depo seçin…</option>
                  {targets.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-ink-700">Tarih
                <input type="date" value={date} max={today()} onChange={e => setDate(e.target.value)} className={input} />
              </label>
              <label className="text-sm font-medium text-ink-700">Not
                <input value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder="İsteğe bağlı" className={input} />
              </label>
            </div>

            <div className="bg-white rounded-xl shadow-card border border-ink-200/80 p-4 space-y-3">
              <h2 className="text-sm font-semibold text-ink-800">Hangi ürünler taşınacak?</h2>
              {!stock ? <Loader2 className="w-5 h-5 animate-spin text-brand-700" /> : !stock.length ? <p className="text-sm text-ink-500">Bu depoda taşınacak ürün yok.</p> : (
                <SearchPicker key={rows.length} items={options} value="" onChange={id => { const item = stock.find(s => s.id === id); if (item) { setRows(r => [...r, { item, qty: '' }]); setError(''); } }}
                  placeholder="Ürün adı ya da kodu yazın" tid="transfer-item" empty="Bu depoda böyle bir ürün yok" />
              )}
              {rows.length > 0 && (
                <ul className="divide-y divide-ink-100" data-testid="transfer-rows">
                  {rows.map(({ item, qty }) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2 py-2.5">
                      <span className="min-w-[10rem] flex-1 text-sm">
                        <span className="font-medium text-ink-800 break-words">{item.name}</span>
                        <span className={`block text-xs ${Number(qty) > item.quantity + 1e-6 ? 'text-red-700 font-semibold' : 'text-ink-500'}`}>Bu depoda {formatQty(item.quantity, item.unit)} var</span>
                      </span>
                      <DecimalInput min={0} integer={!isDecimalUnit(item.unit)} value={qty} onChange={e => setQty(item.id, e.target.value)} aria-label={`${item.name} miktarı`} placeholder="Miktar"
                        className="w-28 px-3 min-h-[40px] border border-ink-200 rounded-lg text-sm text-right outline-none focus:ring-2 focus:ring-brand-600" />
                      <span className="text-sm text-ink-500 w-12">{item.unit}</span>
                      <button type="button" onClick={() => setQty(item.id, String(item.quantity))} className="px-2 min-h-[40px] text-xs font-semibold text-brand-700 hover:underline">Hepsi</button>
                      <button type="button" onClick={() => setRows(rs => rs.filter(r => r.item.id !== item.id))} aria-label={`${item.name} çıkar`} className="p-2 text-ink-400 hover:text-ink-700"><X className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`${PRIMARY_BTN} disabled:opacity-60`} data-testid="transfer-save">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />} Taşı</button>
              <button type="button" onClick={() => router.push('/products/depolar')} className={SECONDARY_BTN}>Vazgeç</button>
            </div>
          </>
        )}
      </form>
    </AppShell>
  );
}
