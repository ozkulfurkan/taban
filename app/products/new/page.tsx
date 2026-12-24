'use client';

import DepotSelect, { useDepots } from '@/app/components/depot-select';
import ProductOptions from '@/app/components/product-options';
import SizeListInput from '@/app/components/size-list-input';
import { isSized } from '@/lib/sizes';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import { Loader2 } from '@/app/components/icons';
import { fromPriceInput, blockDot, normalizePriceInput } from '@/lib/price-input';
import DecimalInput from '@/app/components/decimal-input';
import BackLink from '@/app/components/back-link';
import { saveRecord } from '@/lib/post-record';
import Link from 'next/link';
import UnitSelect from '@/app/components/unit-select';
import { companyProfile } from '@/lib/company-profile';

const CURRENCIES = ['USD', 'EUR', 'TRY'];

export default function NewProductPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const profile = companyProfile((session?.user as any)?.companyType);

  const depots = useDepots();
  const [depotId, setDepotId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [categories, setCategories] = useState<any[]>([]);
  const [form, setForm] = useState({
    name: '', code: '', gtip: '', description: '',
    unit: profile.defaultUnit,
    unitPrice: '', currency: 'TRY', stock: '', notes: '',
    categoryId: '',
  });

  useEffect(() => {
    fetch('/api/product-categories').then(r => r.json()).then(d => setCategories(Array.isArray(d) ? d : []));
  }, []);

  // Oturum sonradan yüklenince seçili gelen birim firma tipine göre ayarlanır; kullanıcının seçimi ezilmez
  const [unitTouched, setUnitTouched] = useState(false);
  useEffect(() => {
    if (!unitTouched) setForm(f => ({ ...f, unit: profile.defaultUnit }));
  }, [profile.defaultUnit, unitTouched]);

  const [sized, setSized] = useState<boolean | null>(null);
  const [trackStock, setTrackStock] = useState(true);
  const [pack, setPack] = useState({ unit: '', size: '' });
  const [sizes, setSizes] = useState<string[]>([]);

  const set = (field: string, val: string) => setForm(prev => ({ ...prev, [field]: val }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setSaveError('');
    const r = await saveRecord('/api/products', {
      ...form,
      unitPrice: fromPriceInput(form.unitPrice),
      categoryId: form.categoryId || null,
      // Seçilmediyse boş gider: çift bedenli, diğer birimler bedensiz sayılır
      warehouseId: depotId || null,
      ...(profile.productOptions ? { sized, trackStock, packUnit: pack.unit || null, packSize: pack.size || null, sizes: isSized({ unit: form.unit, sized }) ? sizes : [], ...(trackStock ? {} : { stock: '0' }) } : {}),
    });
    if (r.ok) { router.replace(`/products/${r.id}?edit=true&created=1`); return; }
    setSaveError(r.error);
    setSaving(false);
  };

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <BackLink variant="icon" href="/products" label="Ürünler" />
          <h1 className="page-title">Yeni Ürün</h1>
        </div>

        {saveError && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">{saveError}</div>}
        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card p-6 space-y-4 border border-ink-200/80">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">Ürün Adı *</label>
              <input required value={form.name} onChange={e => set('name', e.target.value)} placeholder={`ör. ${profile.examples.name}`} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Ürün Kodu</label>
              <input value={form.code} onChange={e => set('code', e.target.value)} placeholder={`ör. ${profile.examples.code}`} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">GTİP</label>
              <input value={form.gtip} onChange={e => set('gtip', e.target.value)} placeholder={`${profile.shore ? 'ör. 6406.20.10.00.00' : '12 haneli kod'} (ihraç kayıtlı fatura için)`} inputMode="numeric" className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" data-testid="product-gtip" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Kategori</label>
              <select value={form.categoryId} onChange={e => set('categoryId', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                <option value="">— Kategori Seç —</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Birim</label>
              <UnitSelect value={form.unit} units={profile.units} testid="product-unit" onChange={u => { setUnitTouched(true); set('unit', u); }}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Birim Fiyat</label>
              <input type="text" inputMode="decimal" value={form.unitPrice} onChange={e => set('unitPrice', normalizePriceInput(e.target.value))} onKeyDown={blockDot} placeholder="0,00" className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Para Birimi</label>
              <select value={form.currency} onChange={e => set('currency', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {trackStock && <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Mevcut Stok {profile.type === 'SOLE_MANUFACTURER' ? '' : `(${form.unit})`}</label>
              <DecimalInput step="any" min="0" value={form.stock} onChange={e => set('stock', e.target.value)} placeholder="0" className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>}
            {trackStock && parseFloat(form.stock) > 0 && <DepotSelect depots={depots} value={depotId} onChange={setDepotId} label="Mevcut stok hangi depoda?" testId="product-depot" />}
            {profile.productOptions && (
              <div className="sm:col-span-2 space-y-3 rounded-lg border border-ink-200 p-3">
                <ProductOptions unit={form.unit} sized={sized} trackStock={trackStock} onSized={setSized} onTrackStock={setTrackStock} pack={pack} onPack={setPack} />
                {isSized({ unit: form.unit, sized }) && (
                  <div>
                    <p className="text-xs font-medium text-ink-600 mb-1">Bedenler</p>
                    <SizeListInput value={sizes} onChange={setSizes} general />
                  </div>
                )}
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">Açıklama</label>
              <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={2} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">Notlar</label>
              <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Link href="/products" className="px-4 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50 transition-colors inline-flex items-center justify-center">İptal</Link>
            <button type="submit" disabled={saving} className="flex-1 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Kaydet
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
