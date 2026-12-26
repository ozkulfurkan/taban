'use client';

import { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { companyProfile } from '@/lib/company-profile';
import AppShell from '@/app/components/app-shell';
import { useLanguage } from '@/lib/i18n/language-context';
import { Settings, Save, Loader2, Globe, DollarSign, User, Building2, CreditCard, Plus, Trash2, Image, RefreshCw, QrCode, ChevronDown, ChevronUp } from '@/app/components/icons';
import { motion } from 'framer-motion';
import DecimalInput from '@/app/components/decimal-input';
import { CompanyCodeCard } from '@/app/components/network';
import { ChangePasswordCard } from '@/app/components/change-password-card';
import { DailySummaryCard } from '@/app/components/daily-summary-card';
import { ModulesCard } from '@/app/components/modules-card';
import CompanyTypePicker from '@/app/components/company-type-picker';

interface BankEntry {
  bankName: string;
  iban: string;
  accountName: string;
}

export default function SettingsPage() {
  const { data: session, update } = useSession() || {};
  const { t, language, setLanguage, currency, setCurrency } = useLanguage();
  const user = session?.user as any;
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(user?.name ?? '');
  const [lang, setLang] = useState(language);
  const [cur, setCur] = useState(currency);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [companySaving, setCompanySaving] = useState(false);
  const [companySuccess, setCompanySuccess] = useState(false);

  // Company fields
  const [companyName, setCompanyName] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyTaxId, setCompanyTaxId] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [usdToTry, setUsdToTry] = useState('1');
  const [eurToTry, setEurToTry] = useState('1');
  const [tcmbLoading, setTcmbLoading] = useState(false);
  const [vatRate, setVatRate] = useState('20');
  const [logoUrl, setLogoUrl] = useState('');
  const [banks, setBanks] = useState<BankEntry[]>([]);
  const [companyType, setCompanyType] = useState<string>('SOLE_MANUFACTURER');
  const [materialDeduction, setMaterialDeduction] = useState('SALE');
  const [companyLoading, setCompanyLoading] = useState(true);
  const [membership, setMembership] = useState<{ status: string; trialEndsAt: string | null } | null>(null);

  const canEditCompany = user?.role === 'ADMIN' || user?.role === 'COMPANY_OWNER';

  useEffect(() => {
    fetch('/api/company')
      .then((r) => r.json())
      .then((d) => {
        if (d && !d.error) {
          setCompanyName(d.name ?? '');
          setCompanyAddress(d.address ?? '');
          setCompanyTaxId(d.taxId ?? '');
          setCompanyPhone(d.phone ?? '');
          setUsdToTry(String(d.usdToTry ?? 1));
          setEurToTry(String(d.eurToTry ?? 1));
          setVatRate(String(d.vatRate ?? 20));
          setLogoUrl(d.logoUrl ?? '');
          setCompanyType(d.companyType ?? 'SOLE_MANUFACTURER');
          setMaterialDeduction(d.materialDeduction ?? 'SALE');
          setMembership({ status: d.subscriptionStatus ?? 'TRIAL', trialEndsAt: d.trialEndsAt ?? null });
          try {
            setBanks(d.bankInfo ? JSON.parse(d.bankInfo) : []);
          } catch {
            setBanks([]);
          }
        }
      })
      .catch(console.error)
      .finally(() => setCompanyLoading(false));
  }, []);

  const handleSaveProfile = async () => {
    setSaving(true);
    setSuccess(false);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, language: lang, currency: cur }),
      });
      if (res.ok) {
        setLanguage(lang as any);
        setCurrency(cur);
        await update?.({ language: lang, currency: cur });
        setSuccess(true);
        setTimeout(() => setSuccess(false), 3000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCompany = async () => {
    setCompanySaving(true);
    setCompanySuccess(false);
    try {
      const res = await fetch('/api/company', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: companyName,
          address: companyAddress,
          taxId: companyTaxId,
          phone: companyPhone,
          usdToTry,
          eurToTry,
          vatRate,
          logoUrl,
          bankInfo: JSON.stringify(banks),
          companyType,
          materialDeduction,
        }),
      });
      if (res.ok) {
        await update?.(); // firma tipi menüyü değiştirir
        setCompanySuccess(true);
        setTimeout(() => setCompanySuccess(false), 3000);
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d?.error || 'Firma bilgileri kaydedilemedi');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setCompanySaving(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setLogoUrl(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  // Barcode settings
  const [labelWidth, setLabelWidth] = useState('100');
  const [labelHeight, setLabelHeight] = useState('60');
  const [labelPadding, setLabelPadding] = useState('3');
  const [companyFontSize, setCompanyFontSize] = useState('7');
  const [productFontSize, setProductFontSize] = useState('9');
  const [productCodeFontSize, setProductCodeFontSize] = useState('7');
  const [detailsFontSize, setDetailsFontSize] = useState('6');
  const [barcodeFontSize, setBarcodeFontSize] = useState('6');
  const [dateFontSize, setDateFontSize] = useState('6');
  const [barcodeHeight, setBarcodeHeight] = useState('35');
  const [defaultQtyPerPack, setDefaultQtyPerPack] = useState('1');
  const [defaultQtyUnit, setDefaultQtyUnit] = useState('adet');
  const [barcodeSaving, setBarcodeSaving] = useState(false);
  const [barcodeSuccess, setBarcodeSuccess] = useState(false);
  const [showTemplateSettings, setShowTemplateSettings] = useState(false);

  useEffect(() => {
    fetch('/api/settings/barcode')
      .then(r => r.json())
      .then(d => {
        if (d && !d.error) {
          setLabelWidth(String(d.labelWidth ?? 100));
          setLabelHeight(String(d.labelHeight ?? 60));
          setLabelPadding(String(d.labelPadding ?? 3));
          setCompanyFontSize(String(d.companyFontSize ?? 7));
          setProductFontSize(String(d.productFontSize ?? 9));
          setProductCodeFontSize(String(d.productCodeFontSize ?? 7));
          setDetailsFontSize(String(d.detailsFontSize ?? 6));
          setBarcodeFontSize(String(d.barcodeFontSize ?? 6));
          setDateFontSize(String(d.dateFontSize ?? 6));
          setBarcodeHeight(String(d.barcodeHeight ?? 35));
          setDefaultQtyPerPack(d.defaultQtyPerPack ?? '1');
          setDefaultQtyUnit(d.defaultQtyUnit ?? 'adet');
        }
      })
      .catch(console.error);
  }, []);

  const handleSaveBarcode = async () => {
    setBarcodeSaving(true);
    setBarcodeSuccess(false);
    try {
      const res = await fetch('/api/settings/barcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labelWidth: parseInt(labelWidth) || 100,
          labelHeight: parseInt(labelHeight) || 60,
          labelPadding: parseInt(labelPadding) || 3,
          companyFontSize: parseInt(companyFontSize) || 7,
          productFontSize: parseInt(productFontSize) || 9,
          productCodeFontSize: parseInt(productCodeFontSize) || 7,
          detailsFontSize: parseInt(detailsFontSize) || 6,
          barcodeFontSize: parseInt(barcodeFontSize) || 6,
          dateFontSize: parseInt(dateFontSize) || 6,
          barcodeHeight: parseInt(barcodeHeight) || 35,
          defaultQtyPerPack: defaultQtyPerPack || '1',
          defaultQtyUnit: defaultQtyUnit || 'adet',
        }),
      });
      if (res.ok) {
        setBarcodeSuccess(true);
        setTimeout(() => setBarcodeSuccess(false), 3000);
      }
    } catch (e) { console.error(e); }
    finally { setBarcodeSaving(false); }
  };

  const addBank = () => setBanks([...banks, { bankName: '', iban: '', accountName: '' }]);
  const removeBank = (i: number) => setBanks(banks.filter((_, idx) => idx !== i));
  const updateBank = (i: number, field: keyof BankEntry, val: string) =>
    setBanks(banks.map((b, idx) => (idx === i ? { ...b, [field]: val } : b)));

  return (
    <AppShell>
      <div className="space-y-6 max-w-2xl">
        <div className="flex items-center gap-3">
          <Settings className="w-6 h-6 text-brand-700" />
          <h1 className="page-title">{t('settings', 'title')}</h1>
        </div>

        {/* Profile */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-xl shadow-card p-6 space-y-5 border border-ink-200/80">
          <div className="flex items-center gap-3 pb-4 border-b">
            <User className="w-5 h-5 text-brand-700" />
            <h2 className="font-semibold text-ink-700">{t('settings', 'profile')}</h2>
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1">{t('common', 'name')}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-700 mb-1">{t('auth', 'email')}</label>
            <input value={user?.email ?? ''} disabled className="w-full px-3 py-2.5 border border-ink-200 rounded-lg bg-ink-50 text-ink-500" />
          </div>
          {membership ? <MembershipInfo status={membership.status} trialEndsAt={membership.trialEndsAt} /> : null}

          <div className="flex items-center gap-3 pb-2 pt-2 border-b">
            <Globe className="w-5 h-5 text-brand-700" />
            <h2 className="font-semibold text-ink-700">{t('settings', 'preferences')}</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1">{t('common', 'language')}</label>
              <select value={lang} onChange={(e) => setLang(e.target.value as 'tr' | 'en')} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none">
                <option value="tr">Türkçe</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1">{t('common', 'currency')}</label>
              <select value={cur} onChange={(e) => setCur(e.target.value)} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none">
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="TRY">TRY (₺)</option>
              </select>
            </div>
          </div>

          {success && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm text-center">
              ✓ {t('settings', 'updateSuccess')}
            </motion.div>
          )}

          <button onClick={handleSaveProfile} disabled={saving} className="w-full py-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-brand-700/20">
            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {t('common', 'save')}
          </button>
        </motion.div>

        <ChangePasswordCard />

        {user?.companyId ? <CompanyCodeCard /> : null}

        {canEditCompany ? <DailySummaryCard /> : null}
        {canEditCompany ? <ModulesCard /> : null}

        {/* Company Info */}
        {!companyLoading && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-white rounded-xl shadow-card p-6 space-y-5 border border-ink-200/80">
            <div className="flex items-center gap-3 pb-4 border-b">
              <Building2 className="w-5 h-5 text-brand-700" />
              <h2 className="font-semibold text-ink-700">{t('settings', 'companyInfo')}</h2>
              {!canEditCompany && <span className="text-xs text-ink-400 ml-auto">(Sadece yöneticiler düzenleyebilir)</span>}
            </div>

            {/* Logo */}
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-2">{t('settings', 'logo')}</label>
              <div className="flex items-center gap-4">
                {logoUrl ? (
                  <img src={logoUrl} alt="Logo" className="h-16 w-auto max-w-[160px] object-contain rounded border border-ink-200 p-1" />
                ) : (
                  <div className="h-16 w-24 bg-ink-100 rounded border border-ink-200 flex items-center justify-center">
                    <Image className="w-6 h-6 text-ink-400" />
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => logoInputRef.current?.click()}
                    disabled={!canEditCompany}
                    className="px-3 py-1.5 text-sm border border-brand-300 text-brand-700 rounded-lg hover:bg-brand-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t('settings', 'uploadLogo')}
                  </button>
                  {logoUrl && (
                    <button onClick={() => setLogoUrl('')} disabled={!canEditCompany} className="px-3 py-1.5 text-sm border border-red-300 text-red-500 rounded-lg hover:bg-red-50 disabled:opacity-50">
                      {t('settings', 'removeLogo')}
                    </button>
                  )}
                </div>
                <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1">{t('auth', 'companyName')}</label>
                <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} disabled={!canEditCompany} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'companyPhone')}</label>
                <input value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} disabled={!canEditCompany} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'companyAddress')}</label>
                <textarea value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} disabled={!canEditCompany} rows={2} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none resize-none disabled:bg-ink-50 disabled:text-ink-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'companyTaxId')}</label>
                <input value={companyTaxId} onChange={(e) => setCompanyTaxId(e.target.value)} disabled={!canEditCompany} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
              </div>
            </div>

            {/* Exchange Rates */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-brand-700" />
                  <h3 className="font-medium text-ink-700">{t('settings', 'exchangeRates')}</h3>
                </div>
                {canEditCompany && (
                  <button
                    type="button"
                    disabled={tcmbLoading}
                    onClick={async () => {
                      setTcmbLoading(true);
                      try {
                        const d = await fetch('/api/exchange-rates').then(r => r.json());
                        if (d.usd) setUsdToTry(String(d.usd));
                        if (d.eur) setEurToTry(String(d.eur));
                      } finally { setTcmbLoading(false); }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-50 hover:bg-brand-100 text-brand-800 rounded-lg text-xs font-medium transition-colors disabled:opacity-60"
                  >
                    {tcmbLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                    TCMB&apos;den Al
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'usdToTry')}</label>
                  <DecimalInput step="0.01" value={usdToTry} onChange={(e) => setUsdToTry(e.target.value)} disabled={!canEditCompany} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'eurToTry')}</label>
                  <DecimalInput step="0.01" value={eurToTry} onChange={(e) => setEurToTry(e.target.value)} disabled={!canEditCompany} className="w-full px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
                </div>
              </div>
            </div>

            {/* VAT */}
            <div>
              <label className="block text-sm font-medium text-ink-700 mb-1">{t('settings', 'vatRate')}</label>
              <div className="flex items-center gap-2">
                <DecimalInput step="0.1" min="0" max="100" value={vatRate} onChange={(e) => setVatRate(e.target.value)} disabled={!canEditCompany} className="w-32 px-3 py-2.5 border border-ink-200 rounded-lg focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-ink-50 disabled:text-ink-500" />
                <span className="text-ink-500">%</span>
              </div>
            </div>

            {/* Company Type */}
            <div>
              <p id="company-type-label" className="block text-sm font-medium text-ink-700 mb-2">Firma Tipi</p>
              <CompanyTypePicker labelledBy="company-type-label" value={companyType} onChange={setCompanyType} disabled={!canEditCompany} language={language} />
              <p className="text-xs text-ink-500 mt-2">Tipi değiştirmek kayıtlarınızı silmez; menüyü, ekranları ve yeni ürünlerin varsayılanlarını değiştirir.</p>
            </div>

            {companyProfile(companyType).recipe && (
              <fieldset data-testid="material-deduction">
                <legend className="block text-sm font-medium text-ink-700 mb-2">Reçetedeki hammadde ne zaman düşsün?</legend>
                <div className="space-y-2">
                  {([['SALE', 'Satışta', 'Satış kaydedilince ürünün reçetesindeki hammadde stoktan düşer.'],
                    ['PRODUCTION', 'Üretim girişinde', 'Ürün sayfasında "Üretim gir" deyince düşer; satışta yalnız ürün stoğu azalır.']] as const).map(([v, label, desc]) => (
                    <label key={v} className="flex items-start gap-2.5 p-3 border border-ink-200 rounded-lg cursor-pointer has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                      <input type="radio" name="material-deduction" value={v} checked={materialDeduction === v} onChange={() => setMaterialDeduction(v)} disabled={!canEditCompany} className="mt-0.5" />
                      <span className="text-sm"><b className="font-medium text-ink-800">{label}</b><span className="block text-xs text-ink-500">{desc}</span></span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-ink-500 mt-2">Değişiklik bundan sonraki kayıtlara uygulanır. Üretimde düşmeyi seçmeden önce eldeki ürünlerin hammadde stoğunu kontrol edin; daha önce üretilenler satılırken hammadde yeniden düşmez.</p>
              </fieldset>
            )}

            {/* Bank Info */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-brand-700" />
                  <h3 className="font-medium text-ink-700">{t('settings', 'bankInfo')}</h3>
                </div>
                {canEditCompany && (
                  <button onClick={addBank} className="flex items-center gap-1 text-sm text-brand-700 hover:bg-brand-50 px-2 py-1 rounded-lg">
                    <Plus className="w-4 h-4" /> {t('settings', 'addBank')}
                  </button>
                )}
              </div>
              <div className="space-y-3">
                {banks.map((bank, i) => (
                  <div key={i} className="p-3 bg-ink-50 rounded-lg space-y-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-ink-500">#{i + 1}</span>
                      {canEditCompany && (
                        <button onClick={() => removeBank(i)} className="text-red-400 hover:text-red-600 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <input
                        placeholder={t('settings', 'bankName')}
                        value={bank.bankName}
                        onChange={(e) => updateBank(i, 'bankName', e.target.value)}
                        disabled={!canEditCompany}
                        className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-white disabled:text-ink-500"
                      />
                      <input
                        placeholder={t('settings', 'accountName')}
                        value={bank.accountName}
                        onChange={(e) => updateBank(i, 'accountName', e.target.value)}
                        disabled={!canEditCompany}
                        className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-white disabled:text-ink-500"
                      />
                      <input
                        placeholder={t('settings', 'iban')}
                        value={bank.iban}
                        onChange={(e) => updateBank(i, 'iban', e.target.value)}
                        disabled={!canEditCompany}
                        className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none disabled:bg-white disabled:text-ink-500 font-mono"
                      />
                    </div>
                  </div>
                ))}
                {banks.length === 0 && <p className="text-sm text-ink-400 text-center py-2">Banka bilgisi eklenmemiş</p>}
              </div>
            </div>

            {companySuccess && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm text-center">
                ✓ {t('settings', 'updateSuccess')}
              </motion.div>
            )}

            {canEditCompany && (
              <button onClick={handleSaveCompany} disabled={companySaving} className="w-full py-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-brand-700/20">
                {companySaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                {t('common', 'save')}
              </button>
            )}
          </motion.div>
        )}

        {/* Yazdırma Ayarları (sevk fişi / irsaliye) */}
        {canEditCompany && (
          <a href="/settings/yazdirma" data-testid="print-settings-link" className="flex items-center justify-between gap-3 bg-white rounded-xl shadow-card p-6 border border-ink-200/80 hover:bg-ink-50">
            <div>
              <h2 className="text-lg font-semibold text-ink-800">Yazdırma Ayarları</h2>
              <p className="text-xs text-ink-500">Sevk fişi kâğıt ölçüsü: A4, A5, nokta vuruşlu sürekli form ya da matbu form; fiyat gösterimi ve kopya sayısı</p>
            </div>
            <span className="text-brand-700 text-sm font-medium">Aç →</span>
          </a>
        )}

        {/* E-Fatura Ayarları */}
        {canEditCompany && (
          <a href="/settings/efatura" data-testid="einvoice-settings-link" className="flex items-center justify-between gap-3 bg-white rounded-xl shadow-card p-6 border border-ink-200/80 hover:bg-ink-50">
            <div>
              <h2 className="text-lg font-semibold text-ink-800">E-Fatura Ayarları</h2>
              <p className="text-xs text-ink-500">e-Fatura, e-Arşiv ve e-İrsaliye: fatura altı metni, e-posta, araç plakaları ve şoförler, firma bilgileri, entegratör bilgileri (n11faturam, Uyumsoft, Nilvera, NES, İzibiz, QNB eSolutions, EDM)</p>
            </div>
            <span className="text-brand-700 text-sm font-medium">Aç →</span>
          </a>
        )}

        {/* Barkod Ayarları */}
        {canEditCompany && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="bg-white rounded-xl shadow-card p-6 space-y-5 border border-ink-200/80">
            <div className="flex items-center gap-3 pb-4 border-b">
              <QrCode className="w-5 h-5 text-brand-700" />
              <div>
                <h2 className="text-lg font-semibold text-ink-800">Barkod Ayarları</h2>
                <p className="text-xs text-ink-500">Yazdırılacak etiketin boyutu ve şablonu</p>
              </div>
            </div>

            {/* Etiket boyutları */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Genişlik (mm)', val: labelWidth, set: setLabelWidth },
                { label: 'Yükseklik (mm)', val: labelHeight, set: setLabelHeight },
                { label: 'Kenar Boşluğu (mm)', val: labelPadding, set: setLabelPadding },
              ].map(({ label, val, set }) => (
                <div key={label}>
                  <label className="block text-xs font-medium text-ink-600 mb-1">{label}</label>
                  <DecimalInput min="0" max="300" value={val} onChange={e => set(e.target.value)}
                    className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
                </div>
              ))}
            </div>

            {/* Şablon ayarları toggle */}
            <button
              onClick={() => setShowTemplateSettings(s => !s)}
              className="w-full flex items-center justify-between px-4 py-2.5 bg-ink-50 hover:bg-ink-100 rounded-lg border border-ink-200 text-sm font-medium text-ink-700 transition-colors"
            >
              <span>Barkod Şablon Ayarları</span>
              {showTemplateSettings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showTemplateSettings && (
              <div className="space-y-4 pl-1">
                {/* Varsayılan paket bilgileri */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-600 mb-1">Varsayılan Paket Miktarı</label>
                    <input type="text" inputMode="decimal" value={defaultQtyPerPack}
                      onChange={e => setDefaultQtyPerPack(e.target.value)}
                      className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
                  </div>
                  {/* Diğer firma tiplerinde etikete ürünün kendi birimi yazılır */}
                  {companyProfile((session?.user as any)?.companyType).shore && <div>
                    <label className="block text-xs font-medium text-ink-600 mb-1">Varsayılan Birim</label>
                    <select value={defaultQtyUnit} onChange={e => setDefaultQtyUnit(e.target.value)}
                      className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white">
                      <option value="adet">adet</option>
                      <option value="çift">çift</option>
                      <option value="kg">kg</option>
                    </select>
                  </div>}
                </div>

                {/* Font boyutları */}
                <p className="text-xs text-ink-400">Yazı boyutları pt cinsindendir. Barkod çubuğu yüksekliği piksel cinsinden.</p>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Firma Adı (pt)', val: companyFontSize, set: setCompanyFontSize },
                    { label: 'Ürün Adı (pt)', val: productFontSize, set: setProductFontSize },
                    { label: 'Ürün Kodu (pt)', val: productCodeFontSize, set: setProductCodeFontSize },
                    { label: 'Detay Satırı (pt)', val: detailsFontSize, set: setDetailsFontSize },
                    { label: 'Barkod No (pt)', val: barcodeFontSize, set: setBarcodeFontSize },
                    { label: 'Tarih (pt)', val: dateFontSize, set: setDateFontSize },
                    { label: 'Barkod Yüksekliği (px)', val: barcodeHeight, set: setBarcodeHeight },
                  ].map(({ label, val, set }) => (
                    <div key={label}>
                      <label className="block text-xs font-medium text-ink-600 mb-1">{label}</label>
                      <DecimalInput min="1" max="72" value={val} onChange={e => set(e.target.value)}
                        className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {barcodeSuccess && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm text-center">
                ✓ Barkod ayarları kaydedildi
              </motion.div>
            )}
            <button onClick={handleSaveBarcode} disabled={barcodeSaving} className="w-full py-3 bg-brand-700 hover:bg-brand-800 text-white rounded-xl font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60">
              {barcodeSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              Kaydet
            </button>
          </motion.div>
        )}
      </div>
    </AppShell>
  );
}

// Üyelik: ücretsiz kullanımın bitiş tarihi ve kalan gün (Pro üyelikte yalnızca durum)
function MembershipInfo({ status, trialEndsAt }: { status: string; trialEndsAt: string | null }) {
  if (status === 'PRO') {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" data-testid="membership">
        <span className="font-semibold">Üyelik:</span> Pro
      </div>
    );
  }
  if (!trialEndsAt) return null;
  const end = new Date(trialEndsAt);
  const days = Math.ceil((end.getTime() - Date.now()) / 86_400_000);
  const date = end.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
  const ended = days <= 0;
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${ended ? 'border-red-200 bg-red-50 text-red-800' : 'border-brand-200 bg-brand-50 text-brand-800'}`} data-testid="membership">
      <div className="font-semibold">Ücretsiz kullanım bitiş tarihi: {date}</div>
      <div className="mt-0.5 text-ink-600">
        {ended ? 'Ücretsiz kullanım süreniz doldu.' : `${days.toLocaleString('tr-TR')} gün kaldı. Sonrasında aylık 500 ₺.`}
      </div>
    </div>
  );
}
