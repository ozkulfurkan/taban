'use client';

// Gelen e-faturadan kaydedilen alışın fatura kalemleri ve "Stoğa al" penceresi.
// Eşleştirme stoğa hammadde / ürün girer; alış toplamı (fatura tutarı) değişmez.
import DepotSelect, { useDepots, withCurrent } from '@/app/components/depot-select';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { hasFullAccess } from '@/lib/access';
import { buysProducts } from '@/lib/company-profile';
import { Loader2, X, Package } from '@/app/components/icons';
import { unitFromCode, type MatchAction } from '@/lib/einvoice/item-match';
import { LineMatchList, initialChoices, matchPayload, useChoices } from '../incoming/line-match';

const fmt = (n: number, d = 2) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 4) });
const fmtQty = (n: number) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 4 });

type Line = { i: number; name: string; code: string | null; qty: number; unitCode: string | null; unitPrice: number; net: number; vatRate: number | null;
  match?: { action: MatchAction; materialId?: string | null; productId?: string | null; factor: number } };

const near = (a: number, b: number) => Math.abs(a - b) < 0.001;

/** Alışın stok kalemleri fatura eşleşmesinden geldiği gibi mi (alış sonradan elle düzenlenmemiş mi) */
export function sameAsMatch(lines: Line[], entries: any[]) {
  const matched = lines.filter(l => l.match && l.match.action !== 'skip');
  return matched.length === entries.length && matched.every(l => entries.some(e =>
    (l.match!.materialId ? e.materialId === l.match!.materialId : e.productId === l.match!.productId) && near(e.kgAmount, l.qty * l.match!.factor)));
}

/** Alış detayındaki tablo: gelen faturanın kalemleri ve hangi stoğa girdikleri */
export function EInvoiceLines({ purchase, purchaseMaterials, onSaved }: { purchase: any; purchaseMaterials: any[]; onSaved: () => void }) {
  const doc = purchase.incomingDocument;
  const [open, setOpen] = useState(false);
  const { data: session } = useSession() || {};
  const canManage = hasFullAccess(session?.user as any);
  const trade = buysProducts((session?.user as any)?.companyType);
  const matchTitle = purchase.stockViaDespatch ? 'Kalemleri eşleştir' : 'Stoğa al';
  if (!doc) return null;
  const lines: Line[] | null = Array.isArray(doc.lines) ? doc.lines : null;
  const matched = !!doc.matchedAt;
  const nameOf = (m: Line['match']) => {
    if (!m || m.action === 'skip') return null;
    const pm = purchaseMaterials.find(x => (m.materialId && x.materialId === m.materialId) || (m.productId && x.productId === m.productId));
    const name = pm?.material?.name ?? pm?.product?.name;
    return name ? { name, unit: pm.material?.unit ?? pm.product?.unit ?? pm.unit ?? '' } : null;
  };

  return (
    <div data-testid="einvoice-lines">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-ink-100">
        {purchase.stockViaDespatch ? (
          <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-medium" data-testid="einvoice-lines-status">Stok irsaliyeyle girdi</span>
        ) : matched ? (
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-medium" data-testid="einvoice-lines-status">Stoğa işlendi</span>
        ) : (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium" data-testid="einvoice-lines-status">Stoğa henüz girmedi</span>
        )}
        {canManage && (
          <button onClick={() => setOpen(true)} data-testid="einvoice-match-open"
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium">
            <Package className="w-4 h-4" /> {matched ? 'Stok kaydını düzenle' : matchTitle}
          </button>
        )}
      </div>
      {lines ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs font-semibold text-ink-500 bg-ink-50 border-b">
                <th className="px-4 py-2 text-center w-8">#</th>
                <th className="px-4 py-2 text-left">Kalem</th>
                <th className="px-4 py-2 text-right">Miktar</th>
                <th className="px-4 py-2 text-right">Birim fiyat</th>
                <th className="px-4 py-2 text-right">Tutar</th>
                {matched && <th className="px-4 py-2 text-left">Stoktaki karşılığı</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {lines.map(l => (
                <tr key={l.i} data-testid="einvoice-line">
                  <td className="px-4 py-2 text-center text-xs text-ink-400">{l.i}</td>
                  <td className="px-4 py-2">
                    <p className="font-medium text-ink-700">{l.name}</p>
                    {l.code && <p className="text-xs font-mono text-ink-400">{l.code}</p>}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtQty(l.qty)} {unitFromCode(l.unitCode) ?? l.unitCode ?? ''}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-ink-600">{fmt(l.unitPrice)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold text-ink-700">{fmt(l.net)} {doc.currency || purchase.currency}</td>
                  {matched && (
                    <td className="px-4 py-2 text-xs">
                      {l.match?.action === 'skip' || !l.match ? <span className="text-ink-400">Stoğa girmez</span>
                        : <span className="text-emerald-800 font-medium">{nameOf(l.match)?.name ?? (l.match.action === 'product' ? 'Ürün' : 'Hammadde')}
                            {l.match.factor !== 1 && <span className="block text-ink-500 font-normal">{fmtQty(l.qty * l.match.factor)} {nameOf(l.match)?.unit}</span>}</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-4 text-sm text-ink-500">Kalemler faturadan okunmadı. Görmek için &quot;{matchTitle}&quot;i açın.</p>
      )}
      {!matched && !purchase.stockViaDespatch && (
        <p className="px-4 py-2 text-xs text-ink-500 bg-ink-50/60 border-t border-ink-100">
          &quot;Stoğa al&quot; ile her kalemin {trade ? 'hangi ürününüz' : 'hangi hammadde ya da ürününüz'} olduğunu seçin; miktarlar stoğunuza eklenir. Nakliye gibi kalemler dışarıda bırakılır. Alış tutarı değişmez.
        </p>
      )}
      {open && <MatchModal title={matchTitle} purchaseId={purchase.id} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onSaved(); }} />}
    </div>
  );
}

function MatchModal({ title, purchaseId, onClose, onSaved }: { title: string; purchaseId: string; onClose: () => void; onSaved: () => void }) {
  const [view, setView] = useState<any>(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useChoices();
  const [updatePrices, setUpdatePrices] = useState(true);
  const [saving, setSaving] = useState(false);
  const depots = withCurrent(useDepots(), view?.warehouse);
  const [depotId, setDepotId] = useState('');

  useEffect(() => {
    fetch(`/api/purchases/${purchaseId}/einvoice-lines`).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d?.error || 'Fatura kalemleri alınamadı'); return; }
      setView(d);
      setDepotId(d.warehouse?.id ?? '');
      setChoices(initialChoices(d.lines));
    }).catch(() => setError('Fatura kalemleri alınamadı'));
  }, [purchaseId, setChoices]);

  const save = async () => {
    setSaving(true); setError('');
    try {
      const r = await fetch(`/api/purchases/${purchaseId}/einvoice-lines`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines: matchPayload(view, choices), updatePrices: updatePrices && !view.isReturn, warehouseId: depotId || null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d?.error || 'Eşleştirme kaydedilemedi'); return; }
      onSaved();
    } finally { setSaving(false); }
  };

  const stockCount = view ? view.lines.filter((l: any) => choices[l.i]?.action !== 'skip').length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" data-testid="einvoice-match"
        className="relative bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <div>
            <h3 className="text-lg font-semibold text-ink-800">{title}</h3>
            {view && <p className="text-xs text-ink-500">{view.documentNo}{view.isReturn ? ' · iade: stoktan düşülür' : ''}</p>}
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-600 p-1" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
          {!view && !error && <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-ink-400" /></div>}
          {view?.stockViaDespatch && (
            <p className="text-sm bg-sky-50 border border-sky-200 text-sky-900 rounded-lg px-3 py-2" data-testid="match-via-despatch">
              Stok bu faturanın irsaliyeleriyle girdi. Eşleştirme kalemleri fiyatlarıyla kaydeder, stoğu değiştirmez.
            </p>
          )}
          {view && !view.stockViaDespatch && <DepotSelect depots={depots} value={depotId} onChange={setDepotId} testId="match-depot" className="max-w-xs" label={view.isReturn ? 'Ürünler hangi depodan çıksın?' : 'Ürünler hangi depoya girsin?'} />}
          {view && <LineMatchList view={view} choices={choices} setChoices={setChoices} sign={view.isReturn ? '−' : '+'} />}
        </div>

        <div className="border-t px-4 sm:px-5 py-3 space-y-2">
          {error && <p className="text-sm text-red-600" data-testid="match-error">{error}</p>}
          {view && !view.isReturn && !(view.trade && !view.materials.length) && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={updatePrices} onChange={e => setUpdatePrices(e.target.checked)} data-testid="match-update-prices" />
              Seçilen hammaddelerin fiyatını fatura fiyatıyla güncelle
            </label>
          )}
          <div className="flex items-center gap-3">
            <span className="text-xs text-ink-500 mr-auto">{view ? `${stockCount} kalem ${view.stockViaDespatch ? 'eşleşti' : 'stoğa'}, ${view.lines.length - stockCount} kalem stok dışı. Alış tutarı değişmez.` : ''}</span>
            <button onClick={onClose} className="px-4 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">Vazgeç</button>
            <button onClick={save} disabled={!view || saving} data-testid="match-save"
              className="flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium disabled:opacity-60">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
