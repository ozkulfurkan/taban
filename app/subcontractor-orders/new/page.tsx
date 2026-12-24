'use client';

import DecimalInput from '@/app/components/decimal-input';
import { useSession } from 'next-auth/react';
import { companyProfile } from '@/lib/company-profile';
import { fasonUnit } from '@/lib/fason-unit';
import { cleanQuantity, isPairUnit, unitDecimals } from '@/lib/order-units';
import { isSized, sizeWord } from '@/lib/sizes';
import { productSizes } from '@/lib/order-entry';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import SizeTable from '@/app/portal/components/size-table';
import { ChevronLeft, ChevronRight, Loader2, Factory, CheckCircle2, Package } from '@/app/components/icons';
import BackLink from '@/app/components/back-link';
import { saveRecord } from '@/lib/post-record';
import { allKg, fitsPart, partNeed, partUnit } from '@/lib/material-needs';

const STEPS = ['Fasoncu & Ürün', 'Numara Dağılımı', 'Hammadde Gereksinimi', 'Termin & Notlar'];

export default function NewSubcontractorOrderPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const prefillSubId = searchParams.get('subcontractorId') || '';
  const prefillSoleOrderId = searchParams.get('soleOrderId') || '';
  const prefillProductId = searchParams.get('productId') || '';
  const prefillSizeDist = (() => {
    try { return JSON.parse(searchParams.get('sizeDistribution') || '{}'); } catch { return {}; }
  })();
  const startStep = searchParams.get('step') === '1' ? 1 : 0;

  const { data: session } = useSession();
  const companyType = (session?.user as any)?.companyType;
  const [quantity, setQuantity] = useState(searchParams.get('quantity') ?? '');
  const [step, setStep] = useState(startStep);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [subcontractors, setSubcontractors] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  const [form, setForm] = useState({
    subcontractorId: prefillSubId,
    productId: prefillProductId,
    sizeDistribution: prefillSizeDist as Record<string, number>,
    dueDate: '',
    notes: '',
    shippingAddress: '',
  });

  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [materials, setMaterials] = useState<any[]>([]);
  const [partMaterialOverrides, setPartMaterialOverrides] = useState<Record<string, string>>({});

  // Subcontractor stocks keyed by materialId → quantity
  const [subStock, setSubStock] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch('/api/subcontractors').then(r => r.json()).then(d => { if (Array.isArray(d)) setSubcontractors(d); });
    fetch('/api/products').then(r => r.json()).then(d => { if (Array.isArray(d)) setProducts(d); });
    fetch('/api/materials').then(r => r.json()).then(d => { if (Array.isArray(d)) setMaterials(d); });
  }, []);

  useEffect(() => {
    if (form.productId) {
      const p = products.find(p => p.id === form.productId);
      setSelectedProduct(p || null);
    } else {
      setSelectedProduct(null);
    }
    setPartMaterialOverrides({});
  }, [form.productId, products]);

  const unit = fasonUnit(selectedProduct, companyType);
  const sized = !companyProfile(companyType).productOptions || (selectedProduct ? isSized(selectedProduct) : isPairUnit(unit));
  const totalPairs = sized ? Object.values(form.sizeDistribution).reduce((s, v) => s + (Number(v) || 0), 0) : cleanQuantity(Number(quantity), unit) ?? 0;

  // Step 2'ye geçince fasoncu stokunu çek
  useEffect(() => {
    if (step === 2 && form.subcontractorId) {
      fetch(`/api/subcontractors/${form.subcontractorId}/stock`)
        .then(r => r.json())
        .then((stocks: any[]) => {
          if (!Array.isArray(stocks)) return;
          const map: Record<string, number> = {};
          for (const s of stocks) {
            map[s.materialId] = s.quantity;
          }
          setSubStock(map);
        });
    }
  }, [step, form.subcontractorId]);

  // BOM hesabı (client-side) — parça başına seçilen hammadde kullanılır
  const bomReqs = selectedProduct?.parts?.map((part: any) => {
    const defaultMatId = part.material?.id ?? part.materialId;
    const materialId = partMaterialOverrides[part.id] ?? defaultMatId;
    const matName = materialId
      ? (materials.find((m: any) => m.id === materialId)?.name ?? part.material?.name ?? '—')
      : '—';
    const kgRequired = Math.round(partNeed(part, totalPairs) * 1000) / 1000;
    return {
      partId: part.id,
      name: part.name,
      materialId,
      material: matName,
      kgRequired,
      unit: partUnit(part, materials.find((m: any) => m.id === materialId) ?? part.material),
      subcontractorStock: materialId ? (subStock[materialId] ?? null) : null,
    };
  }) ?? [];

  const handleSubmit = async () => {
    setSaving(true);
    setSaveError('');
    const r = await saveRecord('/api/subcontractor-orders', {
      subcontractorId: form.subcontractorId,
      productId: form.productId || null,
      soleOrderId: prefillSoleOrderId || null,
      sizeDistribution: sized ? form.sizeDistribution : {},
      ...(sized ? {} : { quantity: totalPairs }),
      partMaterials: Object.entries(partMaterialOverrides).map(([partId, materialId]) => ({ partId, materialId })),
      dueDate: form.dueDate || null,
      notes: form.notes || null,
      shippingAddress: form.shippingAddress || null,
    });
    if (r.ok) { router.replace(`/subcontractor-orders/${r.id}`); return; }
    setSaveError(r.error);
    setSaving(false);
  };

  const canNext = () => {
    if (step === 0) return !!form.subcontractorId;
    if (step === 1) return totalPairs > 0;
    return true;
  };

  return (
    <AppShell>
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center gap-2">
          <BackLink href="/subcontractor-orders" label="Fason Siparişleri" />
          <div className="flex items-center gap-2">
            <Factory className="w-5 h-5 text-amber-600" />
            <h1 className="page-title">Yeni Fason Sipariş</h1>
          </div>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-0">
          {STEPS.map((s, i) => (i === 1 && !sized ? 'Miktar' : i === 1 && sizeWord(unit) === 'beden' ? 'Beden Dağılımı' : s)).map((s, i) => (
            <div key={i} className="flex items-center">
              <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium ${i === step ? 'bg-amber-100 text-amber-700' : i < step ? 'text-emerald-600' : 'text-ink-400'}`}>
                {i < step ? <CheckCircle2 className="w-3.5 h-3.5" /> : <span className="w-4 h-4 rounded-full border flex items-center justify-center text-[10px]">{i + 1}</span>}
                {s}
              </div>
              {i < STEPS.length - 1 && <div className="w-4 h-px bg-ink-300 mx-1" />}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl shadow-card p-6 space-y-4 border border-ink-200/80">
          {/* Step 0: Fasoncu & Ürün */}
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">Fasoncu *</label>
                <select value={form.subcontractorId} onChange={e => setForm(p => ({ ...p, subcontractorId: e.target.value }))}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500">
                  <option value="">— Fasoncu Seçin —</option>
                  {subcontractors.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">Ürün (opsiyonel)</label>
                <select value={form.productId} onChange={e => setForm(p => ({ ...p, productId: e.target.value }))}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500">
                  <option value="">— Ürün Seçin —</option>
                  {products.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>)}
                </select>
              </div>
            </div>
          )}

          {/* Step 1: Numara Dağılımı */}
          {step === 1 && (
            <div className="space-y-4">
              {sized ? (
                <>
                  <h3 className="font-medium text-ink-700">{sizeWord(unit) === 'numara' ? 'Numara' : 'Beden'} Dağılımı</h3>
                  <SizeTable value={form.sizeDistribution} onChange={v => setForm(p => ({ ...p, sizeDistribution: v }))}
                    sizes={companyProfile(companyType).productOptions && selectedProduct ? productSizes(selectedProduct) : undefined} />
                </>
              ) : (
                <>
                  <h3 className="font-medium text-ink-700">Miktar ({unit})</h3>
                  <DecimalInput integer={!unitDecimals(unit)} min={0} value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="0" data-testid="fason-quantity"
                    className="w-48 px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500" />
                </>
              )}
              <p className="text-sm text-ink-500">Toplam: <span className="font-bold text-ink-700">{totalPairs.toLocaleString('tr-TR')} {unit}</span></p>

              {/* Hammadde Seçimi */}
              {selectedProduct?.parts?.length > 0 && (
                <div className="border-t border-ink-100 pt-4 space-y-3">
                  <h4 className="text-sm font-semibold text-ink-700 flex items-center gap-2">
                    <Package className="w-4 h-4 text-amber-500" />
                    Kullanılacak Hammaddeler
                  </h4>
                  <div className="space-y-2">
                    {selectedProduct.parts.map((part: any) => {
                      const defaultMatId = part.material?.id ?? part.materialId ?? '';
                      const selectedMatId = partMaterialOverrides[part.id] ?? defaultMatId;
                      const sameCategory = part.material?.category;
                      const grouped = sameCategory
                        ? [
                            ...materials.filter((m: any) => m.category === sameCategory && (fitsPart(part, part.material, m) || m.id === selectedMatId)),
                            ...materials.filter((m: any) => m.category !== sameCategory && (fitsPart(part, part.material, m) || m.id === selectedMatId)),
                          ]
                        : materials.filter((m: any) => fitsPart(part, part.material, m) || m.id === selectedMatId);
                      return (
                        <div key={part.id} className="flex items-center gap-3">
                          <span className="text-sm text-ink-500 w-28 flex-shrink-0 truncate" title={part.name}>{part.name}</span>
                          <select
                            value={selectedMatId}
                            onChange={e => setPartMaterialOverrides(p => ({ ...p, [part.id]: e.target.value }))}
                            className="flex-1 px-2 py-1.5 border border-ink-200 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500"
                          >
                            <option value="">— Hammadde Seçin —</option>
                            {grouped.map((m: any) => (
                              <option key={m.id} value={m.id}>
                                {m.name}{m.category ? ` — ${m.category}` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-ink-400">Aynı kategorideki hammaddeler listede üstte gösterilir</p>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Hammadde Gereksinimi */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="font-medium text-ink-700">Hammadde Gereksinimleri</h3>
              {bomReqs.length === 0 ? (
                <p className="text-ink-400 text-sm">Ürün seçilmedi veya BOM tanımlı değil</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-ink-50 border-b text-xs font-semibold text-ink-500">
                      <th className="px-3 py-2 text-left">Parça</th>
                      <th className="px-3 py-2 text-left">Hammadde</th>
                      <th className="px-3 py-2 text-right">Gereken{allKg(bomReqs) ? ' (kg)' : ''}</th>
                      <th className="px-3 py-2 text-right">Fasoncu Stoğu{allKg(bomReqs) ? ' (kg)' : ''}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {bomReqs.map((r: any, i: number) => {
                      const stockOk = r.subcontractorStock !== null && r.subcontractorStock >= r.kgRequired;
                      const stockLow = r.subcontractorStock !== null && r.subcontractorStock > 0 && r.subcontractorStock < r.kgRequired;
                      return (
                        <tr key={i} className="align-top">
                          <td className="px-3 py-2.5 text-ink-700 font-medium">{r.name}</td>
                          <td className="px-3 py-2.5 text-ink-700 font-medium">{r.material}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-amber-600">{r.kgRequired.toFixed(3)}{allKg(bomReqs) ? '' : ` ${r.unit}`}</td>
                          <td className="px-3 py-2.5 text-right">
                            {r.subcontractorStock === null ? (
                              <span className="text-ink-300 text-xs">—</span>
                            ) : (
                              <span className={`font-semibold ${stockOk ? 'text-emerald-600' : stockLow ? 'text-yellow-600' : 'text-red-500'}`}>
                                {r.subcontractorStock.toFixed(3)}{allKg(bomReqs) ? '' : ` ${r.unit}`}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <p className="text-xs text-ink-400">* Gereken: fire payı dahil · Fasoncu stoğu yeşil = yeterli, sarı = kısmen yeterli, kırmızı = yetersiz</p>
            </div>
          )}

          {/* Step 3: Termin & Notlar */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">Termin Tarihi</label>
                <input type="date" value={form.dueDate} onChange={e => setForm(p => ({ ...p, dueDate: e.target.value }))}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">Notlar</label>
                <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={3}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                  placeholder="Özel talimatlar..." />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">Sevk Adresi</label>
                <textarea value={form.shippingAddress} onChange={e => setForm(p => ({ ...p, shippingAddress: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                  placeholder="Ürünlerin gönderileceği adres..." />
              </div>

              {/* Özet */}
              <div className="bg-amber-50 rounded-lg p-4 text-sm space-y-1">
                <p><span className="text-ink-500">Fasoncu:</span> <span className="font-medium">{subcontractors.find(s => s.id === form.subcontractorId)?.name}</span></p>
                <p><span className="text-ink-500">Ürün:</span> <span className="font-medium">{selectedProduct?.name || '—'}</span></p>
                <p><span className="text-ink-500">Toplam:</span> <span className="font-bold text-amber-700">{totalPairs.toLocaleString('tr-TR')} {unit}</span></p>
              </div>
            </div>
          )}
        </div>

        {saveError && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">{saveError}</p>}

        {/* Navigation */}
        <div className="flex justify-between">
          <button onClick={() => setStep(s => s - 1)} disabled={step === 0}
            className="flex items-center gap-1.5 px-4 py-2 bg-ink-200 hover:bg-ink-300 text-ink-700 rounded-lg text-sm font-medium disabled:opacity-40">
            <ChevronLeft className="w-4 h-4" /> Önceki
          </button>
          {step < STEPS.length - 1 ? (
            <button onClick={() => setStep(s => s + 1)} disabled={!canNext()}
              className="flex items-center gap-1.5 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-medium disabled:opacity-40">
              Sonraki <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={saving || totalPairs === 0}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Siparişi Oluştur
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
