'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { hasFullAccess } from '@/lib/access';
import AppShell from '@/app/components/app-shell';
import { useLanguage } from '@/lib/i18n/language-context';
import { Loader2, Plus } from '@/app/components/icons';
import BackLink from '@/app/components/back-link';
import { CONNECTION_FAILED, recordError } from '@/lib/post-record';
import Link from 'next/link';

export default function NewSupplierPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [form, setForm] = useState({ name: '', taxId: '', taxOffice: '', email: '', phone: '', address: '', city: '', district: '', postalCode: '', currency: 'TRY', notes: '' });
  const [categoryId, setCategoryId] = useState('');
  const [networkCode, setNetworkCode] = useState('');
  // Firma ağı bağlantısı (firma kodu) yalnız firma sahibi / yöneticide
  const { data: session } = useSession() || {};
  const canLink = hasFullAccess(session?.user as any);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  useEffect(() => {
    fetch('/api/supplier-categories').then(r => r.json()).then(d => setCategories(Array.isArray(d) ? d : []));
  }, []);

  const set = (field: string, val: string) => setForm(prev => ({ ...prev, [field]: val }));

  const addCategory = async () => {
    if (!newCatName.trim()) return;
    setSavingCat(true);
    try {
      const res = await fetch('/api/supplier-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      const cat = await res.json();
      if (cat.id) {
        setCategories(prev => [...prev, cat].sort((a, b) => a.name.localeCompare(b.name)));
        setCategoryId(cat.id);
        setNewCatName('');
        setShowAddCat(false);
      }
    } finally { setSavingCat(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      setSaveError('');
      const send = (extra: Record<string, unknown> = {}) => fetch('/api/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, categoryId: categoryId || null, ...extra }),
      });
      let res = await send();
      let data = await res.json();
      // Aynı adlı kayıt varsa sor: onaylanırsa yeni kayıt açılır, vazgeçilirse mevcut kayda gidilir
      if (res.status === 409 && data?.code === 'DUPLICATE_NAME') {
        const createAnyway = window.confirm(
          `${data.error}\n\nYine de yeni bir tedarikçi kaydı açılsın mı?\n(İptal'e basarsanız mevcut kayıt açılır.)`,
        );
        if (!createAnyway) { router.replace(`/suppliers/${data.existing.id}`); return; }
        res = await send({ allowDuplicate: true });
        data = await res.json();
      }
      if (!res.ok || !data?.id) { setSaveError(recordError(res.status, data?.error)); return; }
      // SoleCost firma kodu girildiyse bağlantı isteği gönder (tedarikçi onaylayınca sipariş verilebilir)
      if (canLink && networkCode.trim()) {
        const linkRes = await fetch('/api/network/links', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: networkCode, supplierId: data.id }),
        });
        if (!linkRes.ok) {
          const err = await linkRes.json().catch(() => ({}));
          window.alert(`Tedarikçi kaydedildi ancak bağlantı isteği gönderilemedi: ${err?.error || 'bilinmeyen hata'}. Tedarikçi sayfasından tekrar deneyebilirsiniz.`);
        }
      }
      router.replace(`/suppliers/${data.id}`);
    } catch { setSaveError(CONNECTION_FAILED); }
    finally { setSaving(false); }
  };

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <BackLink variant="icon" href="/suppliers" label="Tedarikçiler" />
          <h1 className="page-title">{t('suppliers', 'newSupplierTitle')}</h1>
        </div>

        {saveError && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2.5 text-sm">{saveError}</div>
        )}
        <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card p-6 space-y-4 border border-ink-200/80">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {canLink && <div className="sm:col-span-2 bg-emerald-50 border border-emerald-100 rounded-lg p-3">
              <label className="block text-xs font-medium text-emerald-800 mb-1">SoleCost firma kodu (isteğe bağlı)</label>
              <input value={networkCode} onChange={e => setNetworkCode(e.target.value)} placeholder="SC-XXXXXX" data-testid="new-supplier-code"
                className="w-full px-3 py-2 border border-emerald-200 rounded-lg text-sm font-mono uppercase focus:ring-2 focus:ring-emerald-500 outline-none bg-white" />
              <p className="text-xs text-emerald-700 mt-1">Tedarikçiniz SoleCost kullanıyorsa kodunu girin; onaylarsa ona buradan doğrudan sipariş verebilirsiniz.</p>
            </div>}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'companyNameLabel')}</label>
              <input required value={form.name} onChange={e => set('name', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">Para Birimi *</label>
              <select value={form.currency} onChange={e => set('currency', e.target.value)}
                className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="TRY">TRY</option>
              </select>
              <p className="text-xs text-ink-400 mt-1">Kaydedildikten sonra değiştirilemez</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'taxId')}</label>
              <input value={form.taxId} onChange={e => set('taxId', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>

            {/* B-12: zorunlu olan yalnız ad ve para birimi; diğerleri isteğe bağlı bölümde */}
            <div className="sm:col-span-2">
              <button type="button" onClick={() => setShowMore(v => !v)} data-testid="party-more" aria-expanded={showMore}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-dashed border-ink-200 text-sm text-ink-600 hover:bg-ink-50">
                <span>Fatura bilgileri ve diğer alanlar <span className="text-ink-400">(isteğe bağlı: kategori, vergi no, telefon, e-posta, adres, not)</span></span>
                <span aria-hidden className="text-ink-400">{showMore ? '▴' : '▾'}</span>
              </button>
            </div>
            {showMore && (<>
            {/* Kategori */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">Kategori</label>
              <div className="flex gap-2">
                <select value={categoryId} onChange={e => setCategoryId(e.target.value)}
                  className="flex-1 px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                  <option value="">— Kategori seçin (isteğe bağlı) —</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button type="button" onClick={() => setShowAddCat(v => !v)}
                  title="Yeni kategori ekle"
                  className="px-3 py-2 border border-ink-200 rounded-lg text-ink-600 hover:bg-ink-50 transition-colors">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {showAddCat && (
                <div className="mt-2 flex gap-2">
                  <input autoFocus value={newCatName} onChange={e => setNewCatName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                    placeholder="Kategori adı"
                    className="flex-1 px-3 py-2 border border-brand-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
                  <button type="button" onClick={addCategory} disabled={savingCat || !newCatName.trim()}
                    className="px-4 py-2 bg-brand-700 text-white rounded-lg text-sm font-medium disabled:opacity-50 flex items-center gap-1">
                    {savingCat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Ekle'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'phone')}</label>
              <input value={form.phone} onChange={e => set('phone', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'email')}</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'address')}</label>
              <textarea value={form.address} onChange={e => set('address', e.target.value)} rows={2} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
            </div>
            {/* e-belge (iade faturası / e-İrsaliye) için alıcı bilgileri */}
            {([['taxOffice', 'Vergi Dairesi'], ['city', 'İl'], ['district', 'İlçe'], ['postalCode', 'Posta Kodu']] as const).map(([f, l]) => (
              <div key={f}>
                <label className="block text-xs font-medium text-ink-600 mb-1">{l}</label>
                <input value={form[f]} onChange={e => set(f, f === 'postalCode' ? e.target.value.replace(/\D/g, '') : e.target.value)} data-testid={`supplier-${f}`}
                  inputMode={f === 'postalCode' ? 'numeric' : undefined} maxLength={f === 'postalCode' ? 5 : 100}
                  className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
              </div>
            ))}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-600 mb-1">{t('suppliers', 'notes')}</label>
              <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none resize-none" />
            </div>
            </>)}
          </div>
          <div className="flex gap-3 pt-2">
            <Link href="/suppliers" className="px-4 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50 transition-colors inline-flex items-center justify-center">{t('common', 'cancel')}</Link>
            <button type="submit" disabled={saving} className="flex-1 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {t('common', 'save')}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
