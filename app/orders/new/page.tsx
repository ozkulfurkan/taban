'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import SizeTable from '@/app/portal/components/size-table';
import { Loader2, Save, AlertTriangle } from '@/app/components/icons';
import BackLink from '@/app/components/back-link';
import { cleanQuantity, formatQty, isPairUnit, orderUnit, unitDecimals } from '@/lib/order-units';
import { fmtKg, partNeedKg } from '@/lib/material-needs';

export default function NewOrderPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);

  const [form, setForm] = useState({
    customerId: '',
    productId: '',
    productCode: '',
    requestedDeliveryDate: '',
    notes: '',
  });
  const [sizeDistribution, setSizeDistribution] = useState<Record<string, number>>({});
  const [partMaterials, setPartMaterials] = useState<Record<string, string>>({});
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [qtyText, setQtyText] = useState('');

  useEffect(() => {
    fetch('/api/customers').then(r => r.json()).then(d => setCustomers(Array.isArray(d) ? d : (d.customers ?? [])));
    fetch('/api/products').then(r => r.json()).then(d => setProducts(Array.isArray(d) ? d : []));
    fetch('/api/materials').then(r => r.json()).then(d => setMaterials(Array.isArray(d) ? d : []));
  }, []);

  const handleProductChange = (productId: string) => {
    setForm(f => ({ ...f, productId }));
    if (!productId) { setSelectedProduct(null); setPartMaterials({}); return; }
    const p = products.find((p: any) => p.id === productId);
    setSelectedProduct(p ?? null);
    if (p) {
      setForm(f => ({ ...f, productCode: p.code || p.name }));
      const defaults: Record<string, string> = {};
      for (const part of (p.parts ?? [])) {
        if (part.materialId) defaults[part.id] = part.materialId;
      }
      setPartMaterials(defaults);
      setSizeDistribution({});
    }
  };

  // Ürün birimi: çift → numara dağılımı; kg / metre / adet → miktar (sunucu aynı kuralı uygular)
  const pair = !selectedProduct || isPairUnit(selectedProduct.unit);
  const unit = orderUnit(selectedProduct?.unit);
  const quantity = pair ? null : cleanQuantity(qtyText, unit);
  const totalQty = pair ? Object.values(sizeDistribution).reduce((s, v) => s + (Number(v) || 0), 0) : (quantity ?? 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customerId) { setErrorMsg('Müşteri seçin'); return; }
    if (!form.productId) { setErrorMsg('Ürün seçin'); return; }
    if (totalQty === 0) { setErrorMsg(pair ? 'En az 1 adet girin' : `Geçerli bir miktar girin (${unit})`); return; }

    const partVariantsData = Object.entries(partMaterials)
      .filter(([, matId]) => matId)
      .map(([partId, materialId]) => ({ partId, materialId }));

    setSaving(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pair ? {
          customerId: form.customerId,
          productId: form.productId || null,
          productCode: form.productCode || null,
          sizeDistribution,
          requestedDeliveryDate: form.requestedDeliveryDate || null,
          notes: form.notes || null,
          partVariantsData: partVariantsData.length > 0 ? partVariantsData : null,
        } : {
          // kg / metre gibi birimler: kalem olarak gider, birim ve toplam sunucuda üründen belirlenir
          customerId: form.customerId,
          orderItems: [{ productId: form.productId, quantity }],
          requestedDeliveryDate: form.requestedDeliveryDate || null,
          notes: form.notes || null,
        }),
      });
      const data = await res.json();
      if (data.id) {
        router.replace('/orders');
      } else {
        setErrorMsg(data.error || 'Hata oluştu');
      }
    } finally {
      setSaving(false);
    }
  };

  const parts: any[] = selectedProduct?.parts ?? [];
  // G-27 A-6: kaydet pasifken neyin eksik olduğu yazılır
  const missing = [!form.customerId && 'müşteri', !form.productId && 'ürün', totalQty === 0 && (pair ? 'numara adetleri' : 'miktar')].filter(Boolean) as string[];

  return (
    <AppShell>
      <form onSubmit={handleSubmit} className="space-y-4 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <BackLink variant="icon" href="/orders" label="Siparişler" />
            <h1 className="page-title">Yeni Sipariş</h1>
          </div>
          <div className="flex items-center gap-3">
            {missing.length > 0 && <span className="text-sm text-ink-500" data-testid="order-missing">Eksik: {missing.join(', ')}</span>}
            <button type="submit" disabled={saving || missing.length > 0}
              className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-semibold text-sm transition-colors">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Kaydediliyor...' : 'Siparişi Oluştur'}
            </button>
          </div>
        </div>

        {/* Top row: Müşteri | Ürün | Termin */}
        <div className="bg-white rounded-xl p-4 shadow-card border border-ink-200/80">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">Müşteri *</label>
              <select required value={form.customerId} onChange={e => setForm(f => ({ ...f, customerId: e.target.value }))}
                className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                <option value="">— Seçin —</option>
                {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">Ürün *</label>
              <select required value={form.productId} onChange={e => handleProductChange(e.target.value)}
                className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                <option value="">— Katalogdan Seç —</option>
                {products.map((p: any) => <option key={p.id} value={p.id}>{p.code ? `${p.code} — ` : ''}{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">İstenen Termin</label>
              <input type="date" value={form.requestedDeliveryDate} onChange={e => setForm(f => ({ ...f, requestedDeliveryDate: e.target.value }))}
                className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
          </div>
        </div>

        {/* Main 2-column: Left=Hammadde, Right=Numara */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Left — Hammadde Seçimi */}
          <div className="bg-white rounded-xl p-4 shadow-card space-y-4 border border-ink-200/80">
            <h2 className="font-semibold text-ink-700 text-sm">Hammadde Seçimi</h2>
            {parts.length === 0 ? (
              <p className="text-sm text-ink-400">Ürün seçildikten sonra hammadde seçimi görünür.</p>
            ) : (
              <div className="space-y-3">
                {parts.map((part: any) => {
                  const selectedMatId = partMaterials[part.id] ?? '';
                  const selectedMat = materials.find((m: any) => m.id === selectedMatId);
                  const stock = selectedMat?.stock ?? part.material?.stock ?? null;
                  const need = selectedMatId && totalQty > 0 ? Math.round(partNeedKg(part, totalQty) * 1000) / 1000 : null;
                  return (
                    <div key={part.id} className="space-y-1.5">
                      <span className="text-xs font-semibold text-ink-600 uppercase tracking-wide">{part.name}</span>
                      <div className="flex items-center gap-2">
                        <select
                          value={selectedMatId}
                          onChange={e => setPartMaterials(prev => ({ ...prev, [part.id]: e.target.value }))}
                          className="flex-1 min-w-0 px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white"
                        >
                          <option value="">— Seç —</option>
                          {materials.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                        <div title="Stok" className={`w-28 flex-shrink-0 px-2.5 py-2 border rounded-lg text-xs text-right font-medium ${
                          stock === null ? 'bg-ink-50 border-ink-200 text-ink-400' :
                          stock <= 0 || (need != null && need > stock) ? 'bg-red-50 border-red-200 text-red-600' :
                          'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}>
                          {stock !== null ? `${stock.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg` : '—'}
                        </div>
                      </div>
                      {/* Bu sipariş için gereken hammadde (gram × fire × miktar) */}
                      {need != null && (
                        <p className="text-xs text-ink-600" data-testid="new-order-material-need">
                          Gerekli: <b>{fmtKg(need)}</b>
                          {stock !== null && need > stock && <span className="text-red-600"> · Eksik: {fmtKg(Math.round((need - stock) * 1000) / 1000)}</span>}
                          {stock !== null && <span className="text-ink-400"> · Stok: {fmtKg(stock)}</span>}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-ink-500 mb-1">Notlar</label>
              <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={3}
                placeholder="Opsiyonel sipariş notu..."
                className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
            </div>
          </div>

          {/* Right — Numara Dağılımı (çift) ya da Miktar (kg, metre, adet...) */}
          {pair ? (
            <div className="bg-white rounded-xl p-4 shadow-card space-y-3 border border-ink-200/80">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-ink-700 text-sm">Numara Dağılımı *</h2>
                {totalQty > 0 && (
                  <span className="text-sm font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg">{totalQty} çift</span>
                )}
              </div>
              <SizeTable value={sizeDistribution} onChange={setSizeDistribution} sizes={selectedProduct?.sizes} />
            </div>
          ) : (
            <div className="bg-white rounded-xl p-4 shadow-card space-y-3 border border-ink-200/80">
              <h2 className="font-semibold text-ink-700 text-sm">Miktar ({unit}) *</h2>
              <input value={qtyText} onChange={e => setQtyText(e.target.value)} inputMode="decimal" placeholder={unitDecimals(unit) ? 'örn. 1250,5' : 'örn. 500'}
                data-testid="order-quantity"
                className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-lg focus:ring-2 focus:ring-brand-600 outline-none" />
              <p className="text-xs text-ink-500">
                {quantity ? formatQty(quantity, unit) : unitDecimals(unit) ? 'En fazla 3 ondalık girilebilir.' : 'Tam sayı girin.'}
              </p>
            </div>
          )}
        </div>
      </form>
      {errorMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setErrorMsg('')} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Hata</h3>
                <p className="text-sm text-ink-600">{errorMsg}</p>
              </div>
            </div>
            <button onClick={() => setErrorMsg('')}
              className="w-full py-2 bg-ink-700 hover:bg-ink-800 text-white rounded-lg text-sm font-medium">
              Tamam
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
