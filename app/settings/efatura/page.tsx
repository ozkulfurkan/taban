'use client';

// Ayarlar → E-Fatura Ayarları: 4 sekme (E-Fatura, E-İrsaliye, Firma Bilgileri, Entegratör Bilgileri).
// Entegratör bilgileri (n11faturam ya da Uyumsoft) veritabanında şifreli saklanır; bu ekrana yalnız firma yöneticisine çözülmüş gelir.
import { Suspense, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import { CheckCircle, Eye, EyeOff, FileCheck, Loader2, Plus, Save, Trash2, X } from '@/app/components/icons';
import { isPlate, isTckn, normalizePlate } from '@/lib/einvoice/validators';
import { ALL_TAX_CODES } from '@/lib/einvoice/codes';
import { suggestPostalCode } from '@/lib/einvoice/postal';
import { INTEGRATORS, defaultUrls, integratorDef, type Integrator } from '@/lib/einvoice/integrators';

type Driver = { name: string; tckn: string };
type S = {
  invoiceFooterText: string; notifyEmails: string[]; invoiceEmailSubject: string; invoiceEmailBody: string;
  incomingEnabled: boolean; showSaleNote: boolean; showBankInfo: boolean; showBalance: boolean; warnNoDespatch: boolean; showProductCode: boolean;
  exemptionNotes: Record<string, string>;
  despatchEmailSubject: string; despatchEmailBody: string; vehiclePlates: string[]; drivers: Driver[];
  company: { email: string; phone: string; website: string; mersisNo: string; tradeRegistryNo: string; taxOffice: string; city: string; district: string; postalCode: string };
  integrator: { provider: Integrator; username: string; password: string; corporateCode: string; serviceUrl: string; invoiceTestUrl: string; despatchUrl: string; despatchTestUrl: string; testMode: boolean; seriesFatura: string; seriesArsiv: string; seriesIrsaliye: string; autoSend: boolean; configured: boolean };
};

const TABS = [
  ['fatura', 'E-Fatura Ayarları'],
  ['irsaliye', 'E-İrsaliye Ayarları'],
  ['firma', 'Firma Bilgileri'],
  ['entegrator', 'Entegratör Bilgileri'],
] as const;
type Tab = (typeof TABS)[number][0];

const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white';

/** Etiket solda, alan ortada, açıklama sağda (dar ekranda alt alta) */
function Row({ label, htmlFor, help, children }: { label: string; htmlFor?: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[12rem_minmax(0,26rem)_1fr] gap-x-6 gap-y-1.5 py-3 items-start">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink-600 lg:text-right lg:pt-2">{label}</label>
      <div>{children}</div>
      {help ? <p className="text-xs text-ink-500 lg:pt-2 leading-relaxed">{help}</p> : <span />}
    </div>
  );
}

/** Aktif / Pasif anahtarı */
function Toggle({ value, onChange, testId, label }: { value: boolean; onChange: (v: boolean) => void; testId: string; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-ink-200 overflow-hidden text-sm font-medium" data-testid={testId}>
      <button type="button" aria-pressed={value} onClick={() => onChange(true)} className={`px-5 py-2 ${value ? 'bg-emerald-600 text-white' : 'bg-white text-ink-400 hover:bg-ink-50'}`}>Aktif</button>
      <button type="button" aria-pressed={!value} onClick={() => onChange(false)} className={`px-5 py-2 ${!value ? 'bg-ink-200 text-ink-800' : 'bg-white text-ink-400 hover:bg-ink-50'}`}>Pasif</button>
    </div>
  );
}

/** Etiket kutusu: Enter ya da virgülle (e-postada boşlukla da) eklenir, × ile silinir */
function TagInput({ values, onChange, placeholder, normalize, validate, testId, id, split = /[,;\s]+/ }: {
  values: string[]; onChange: (v: string[]) => void; placeholder: string; testId: string; id: string;
  normalize?: (s: string) => string; validate?: (s: string) => string | null; split?: RegExp;
}) {
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const add = (raw: string) => {
    const parts = raw.split(split).map(p => (normalize ? normalize(p) : p.trim())).filter(Boolean);
    if (!parts.length) return;
    const bad = validate ? parts.map(validate).find(Boolean) : null;
    if (bad) { setErr(bad); return; }
    onChange(Array.from(new Set([...values, ...parts])));
    setDraft(''); setErr('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); }
    else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 p-2 border border-ink-200 rounded-lg bg-white min-h-[2.75rem] max-h-40 overflow-y-auto focus-within:ring-2 focus-within:ring-brand-600" data-testid={testId}>
        {values.map(v => (
          <span key={v} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-emerald-500 text-white text-sm">
            {v}
            <button type="button" aria-label={`${v} sil`} onClick={() => onChange(values.filter(x => x !== v))} className="p-0.5 rounded-full hover:bg-emerald-600"><X className="w-3.5 h-3.5" /></button>
          </span>
        ))}
        <input id={id} value={draft} onChange={e => { setDraft(e.target.value); setErr(''); }} onKeyDown={onKey} onBlur={() => draft && add(draft)}
          placeholder={placeholder} className="flex-1 min-w-[8rem] px-1 py-1 text-sm outline-none bg-transparent" data-testid={`${testId}-input`} />
      </div>
      {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
    </div>
  );
}

function EInvoiceSettingsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const tab: Tab = (TABS.find(([k]) => k === params.get('tab'))?.[0]) ?? 'fatura';
  const [s, setS] = useState<S | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [editUser, setEditUser] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    fetch('/api/settings/einvoice', { cache: 'no-store' })
      .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Ayarlar yüklenemedi'); setS(d); setEditUser(!integratorDef(d.integrator?.provider).defaultUser); })
      .catch(e => setLoadErr(e.message));
  }, []);

  const set = (patch: Partial<S>) => setS(x => (x ? { ...x, ...patch } : x));
  const setCompany = (patch: Partial<S['company']>) => setS(x => (x ? { ...x, company: { ...x.company, ...patch } } : x));
  const setInt = (patch: Partial<S['integrator']>) => setS(x => (x ? { ...x, integrator: { ...x.integrator, ...patch } } : x));
  const def = integratorDef(s?.integrator.provider ?? 'n11faturam');
  // Entegratör değişince varsayılan adresler yenisininkiyle değişir (elle yazılmış adres korunur), kullanıcı adı ve
  // şifre o entegratöre ait olduğundan temizlenir
  const changeProvider = (provider: Integrator) => {
    if (!s || s.integrator.provider === provider) return;
    const cur = s.integrator, oldDef = defaultUrls(cur.provider), next = integratorDef(provider), newDef = next.urls;
    const urls = Object.fromEntries((Object.keys(newDef) as (keyof typeof newDef)[]).map(k => [k, !cur[k] || cur[k] === oldDef[k] ? newDef[k] : cur[k]]));
    setEditUser(!next.defaultUser);
    setInt({ ...urls, provider, username: next.defaultUser ?? '', password: '', corporateCode: '' });
  };
  const goTab = (k: Tab) => router.replace(`/settings/efatura?tab=${k}`, { scroll: false });

  const save = async (): Promise<boolean> => {
    if (!s) return false;
    const badDriver = s.drivers.find(d => (d.name.trim() || d.tckn.trim()) && (!d.name.trim() || !isTckn(d.tckn.trim())));
    if (badDriver) { setMsg({ ok: false, text: `${badDriver.name || 'Şoför'}: ad ve geçerli 11 haneli TC Kimlik No gerekli` }); goTab('irsaliye'); return false; }
    setBusy(true); setMsg(null);
    const r = await fetch('/api/settings/einvoice', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: d.error || 'Kaydedilemedi' }); return false; }
    setS(d); setMsg({ ok: true, text: 'Kaydedildi' });
    return true;
  };
  const test = async () => {
    if (!(await save())) return;
    setTesting(true);
    const r = await fetch('/api/settings/einvoice/test', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    setTesting(false);
    setMsg(r.ok ? { ok: true, text: d.message || 'Bağlantı başarılı' } : { ok: false, text: d.error || 'Bağlantı kurulamadı' });
  };

  if (loadErr) return <div className="bg-white rounded-xl border border-ink-200/80 shadow-card p-6 text-sm text-red-700" data-testid="einvoice-load-error">{loadErr}</div>;
  if (!s) return <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div>;

  const drivers = s.drivers;
  const dupTckn = new Set(drivers.map(d => d.tckn).filter((t, i, a) => t && a.indexOf(t) !== i));

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <BackLink href="/settings" label="Ayarlar" />
        <h1 className="page-title flex items-center gap-2"><FileCheck className="w-6 h-6 text-brand-700" /> E-Fatura Ayarları</h1>
        <p className="text-sm text-ink-500">e-Fatura, e-Arşiv ve e-İrsaliye gönderimi ({def.short}).</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={busy} data-testid="einvoice-save"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-700 text-white text-sm font-medium disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Kaydet
        </button>
        {msg && <span className={`inline-flex items-center gap-1.5 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`} data-testid="einvoice-msg" role="status">{msg.ok && <CheckCircle className="w-4 h-4" />}{msg.text}</span>}
      </div>

      <div className="bg-white rounded-xl border border-ink-200/80 shadow-card overflow-hidden">
        <div role="tablist" className="flex overflow-x-auto bg-brand-700/90 text-white">
          {TABS.map(([k, l]) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => goTab(k)} data-testid={`einvoice-tab-${k}`}
              className={`px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold uppercase tracking-wide whitespace-nowrap ${tab === k ? 'bg-white text-brand-700' : 'hover:bg-white/10'}`}>{l}</button>
          ))}
        </div>

        <div className="p-4 sm:p-6 divide-y divide-ink-100" role="tabpanel">
          {tab === 'fatura' && (<>
            <Row label="Fatura Altı Sabit Metin" htmlFor="ef-footer" help={<>Her faturanızın altında &quot;Açıklama&quot; alanında çıkmasını istediğiniz sabit metin. Örneğin &quot;İrsaliye yerine geçer&quot;, &quot;Ödemeniz için teşekkür ederiz&quot;.</>}>
              <textarea id="ef-footer" rows={4} value={s.invoiceFooterText} onChange={e => set({ invoiceFooterText: e.target.value })} className={`${input} resize-y`} data-testid="ef-footer" />
            </Row>
            <Row label="Bilgilendirme E-Posta" htmlFor="ef-notify" help="Gönderilen her e-faturanın bir kopyası bilgi amaçlı bu adreslere gider. Birden fazla adres yazabilirsiniz (Enter ya da virgül ile ekleyin).">
              <TagInput id="ef-notify" values={s.notifyEmails} onChange={v => set({ notifyEmails: v })} placeholder="Yeni ekle" testId="ef-notify"
                normalize={v => v.trim().toLowerCase()} validate={v => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : `Geçersiz e-posta: ${v}`)} />
            </Row>
            <Row label="E-posta Başlık" htmlFor="ef-subj" help="Faturayı müşterinize e-posta ile gönderirken bu başlık ve metin kullanılır.">
              <input id="ef-subj" value={s.invoiceEmailSubject} onChange={e => set({ invoiceEmailSubject: e.target.value })} className={input} data-testid="ef-subject" />
            </Row>
            <Row label="E-posta Metin" htmlFor="ef-body">
              <textarea id="ef-body" rows={4} value={s.invoiceEmailBody} onChange={e => set({ invoiceEmailBody: e.target.value })} className={`${input} resize-y`} data-testid="ef-body" />
            </Row>
            <Row label="Gelen E-Faturalar" help="Size gelen e-faturalar bu firma hesabına alınır. Aynı entegratör hesabını birden fazla firmada kullanıyorsanız yalnız birinde açık bırakın.">
              <Toggle label="Gelen E-Faturalar" value={s.incomingEnabled} onChange={v => set({ incomingEnabled: v })} testId="ef-incoming" />
            </Row>
            <Row label="Satış açıklamasını göster" help="Satış ekranında açıklama alanına girdiğiniz metni e-faturada gösterir.">
              <Toggle label="Satış açıklamasını göster" value={s.showSaleNote} onChange={v => set({ showSaleNote: v })} testId="ef-sale-note" />
            </Row>
            <Row label="Banka bilgilerini göster" help={<>Banka hesap bilgilerinizi e-faturada gösterir. Banka bilgileri <a href="/settings" className="text-brand-700 hover:underline">Ayarlar → Firma Bilgileri</a>&apos;nden girilir.</>}>
              <Toggle label="Banka bilgilerini göster" value={s.showBankInfo} onChange={v => set({ showBankInfo: v })} testId="ef-bank" />
            </Row>
            <Row label="Güncel bakiye göster" help="Faturanın açıklama alanında, bakiyesi olan müşterileriniz için güncel bakiye durumunu gösterir.">
              <Toggle label="Güncel bakiye göster" value={s.showBalance} onChange={v => set({ showBalance: v })} testId="ef-balance" />
            </Row>
            <Row label="İrsaliye uyarısı" help="e-İrsaliyesi kesilmemiş bir satışın e-Faturası gönderilirken uyarır: önce e-İrsaliye kesebilir, faturayı &quot;İrsaliye yerine geçer&quot; ibaresiyle ya da irsaliyesiz gönderebilirsiniz. İrsaliye kullanmıyorsanız kapatın.">
              <Toggle label="İrsaliye uyarısı" value={s.warnNoDespatch} onChange={v => set({ warnNoDespatch: v })} testId="ef-warn-despatch" />
            </Row>
            <Row label="Ürün kodunu göster" help="Fatura üzerinde ürün adının hemen önüne ürün kodunu da yazar.">
              <Toggle label="Ürün kodunu göster" value={s.showProductCode} onChange={v => set({ showProductCode: v })} testId="ef-code" />
            </Row>
            <Row label="Yasal açıklama metinleri" help="İstisna, ihraç kayıtlı ve tevkifatlı faturalarda kod seçilince açıklamaya bu metin yazılır. Kodu seçip firmanıza özel metni girin; boş bırakırsanız varsayılan metin kullanılır. Metni muhasebecinizle teyit edin.">
              <LegalNotes notes={s.exemptionNotes ?? {}} onChange={v => set({ exemptionNotes: v })} />
            </Row>
          </>)}

          {tab === 'irsaliye' && (<>
            <Row label="E-posta Başlık" htmlFor="ei-subj" help="İrsaliyeyi müşterinize e-posta ile gönderirken bu başlık ve metin kullanılır.">
              <input id="ei-subj" value={s.despatchEmailSubject} onChange={e => set({ despatchEmailSubject: e.target.value })} className={input} data-testid="ei-subject" />
            </Row>
            <Row label="E-posta Metin" htmlFor="ei-body">
              <textarea id="ei-body" rows={4} value={s.despatchEmailBody} onChange={e => set({ despatchEmailBody: e.target.value })} className={`${input} resize-y`} data-testid="ei-body" />
            </Row>
            <Row label="Araç Plakaları" htmlFor="ei-plates" help="Sevk fişi ve e-irsaliye hazırlarken seçeceğiniz plakalar.">
              <TagInput id="ei-plates" values={s.vehiclePlates} onChange={v => set({ vehiclePlates: v })} placeholder="34ABC123" testId="ei-plates" split={/[,;]+/}
                normalize={normalizePlate} validate={v => (isPlate(v) ? null : `Geçersiz plaka: ${v}`)} />
            </Row>
            <Row label="Şoför & TCKN" help="Sevk fişi ve e-irsaliye hazırlarken seçeceğiniz şoför bilgileri.">
              <div className="border border-ink-200 rounded-lg overflow-hidden" data-testid="ei-drivers">
                <div className="grid grid-cols-[1fr_9rem_2.75rem] bg-ink-50 text-xs font-medium text-ink-500">
                  <span className="px-3 py-2">İsim Soyisim</span><span className="px-3 py-2">TCKN</span><span />
                </div>
                {drivers.map((d, i) => {
                  const bad = d.tckn.length > 0 && !isTckn(d.tckn);
                  const upd = (p: Partial<Driver>) => set({ drivers: drivers.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                  return (
                    <div key={i} className="grid grid-cols-[1fr_9rem_2.75rem] gap-2 px-2 py-2 border-t border-ink-100 items-start">
                      <input aria-label={`Şoför ${i + 1} ad soyad`} value={d.name} onChange={e => upd({ name: e.target.value })} className={input} data-testid={`ei-driver-name-${i}`} />
                      <div>
                        <input aria-label={`Şoför ${i + 1} TCKN`} inputMode="numeric" maxLength={11} value={d.tckn} onChange={e => upd({ tckn: e.target.value.replace(/\D/g, '') })}
                          className={`${input} ${bad || dupTckn.has(d.tckn) ? 'border-red-400' : ''}`} data-testid={`ei-driver-tckn-${i}`} />
                        {bad && <p className="text-[11px] text-red-600 mt-0.5">Geçersiz TCKN</p>}
                        {!bad && dupTckn.has(d.tckn) && <p className="text-[11px] text-amber-700 mt-0.5">Bu şoför iki kez yazılmış</p>}
                      </div>
                      <button type="button" aria-label={`Şoför ${i + 1} sil`} onClick={() => set({ drivers: drivers.filter((_, j) => j !== i) })}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-red-600 text-white hover:bg-red-700"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  );
                })}
                <button type="button" onClick={() => set({ drivers: [...drivers, { name: '', tckn: '' }] })} data-testid="ei-driver-add"
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 border-t border-ink-100 text-sm text-brand-700 hover:bg-ink-50"><Plus className="w-4 h-4" /> Şoför ekle</button>
              </div>
            </Row>
          </>)}

          {tab === 'firma' && (<>
            <div className="rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 mb-2">
              <strong>Dikkat!</strong> Bu bilgiler SoleCost&apos;un fatura ve irsaliye çıktılarında ve e-belgedeki gönderici bilgisinde kullanılır. entegratördeki e-fatura şablonunuzun görünümü için entegratörünüzle görüşün.
            </div>
            <Row label="Firma E-Posta Adresi" htmlFor="ec-email" help="Fatura çıktısında görünecek e-posta adresi.">
              <input id="ec-email" type="email" value={s.company.email} onChange={e => setCompany({ email: e.target.value })} className={input} data-testid="ec-email" />
            </Row>
            <Row label="Firma Telefonu" htmlFor="ec-phone" help="Faturanızda görünmesini istediğiniz telefon numarası.">
              <input id="ec-phone" value={s.company.phone} onChange={e => setCompany({ phone: e.target.value })} className={input} data-testid="ec-phone" />
            </Row>
            <Row label="Web Sitesi" htmlFor="ec-web" help="(isteğe bağlı) Firmanızın web sitesi adresi.">
              <input id="ec-web" value={s.company.website} onChange={e => setCompany({ website: e.target.value })} className={input} data-testid="ec-web" />
            </Row>
            <Row label="Vergi Dairesi" htmlFor="ec-taxoffice" help="e-Fatura gönderimi için zorunlu.">
              <input id="ec-taxoffice" value={s.company.taxOffice} onChange={e => setCompany({ taxOffice: e.target.value })} className={input} data-testid="ec-taxoffice" />
            </Row>
            <Row label="İl / İlçe" htmlFor="ec-city" help="Firma adresinin il ve ilçesi; e-Fatura gönderimi için zorunlu. Açık adres Ayarlar → Firma Bilgileri'nden girilir.">
              <div className="grid grid-cols-2 gap-2">
                <input id="ec-city" placeholder="İl" value={s.company.city} onChange={e => setCompany({ city: e.target.value })} className={input} data-testid="ec-city" />
                <input aria-label="İlçe" placeholder="İlçe" value={s.company.district} onChange={e => setCompany({ district: e.target.value })} className={input} data-testid="ec-district" />
              </div>
            </Row>
            <Row label="Posta Kodu" htmlFor="ec-postal" help="Firma adresinin posta kodu; e-İrsaliye gönderici adresinde kullanılır.">
              <input id="ec-postal" inputMode="numeric" maxLength={5} placeholder={suggestPostalCode(s.company.city) || 'ör. 34000'} value={s.company.postalCode} onChange={e => setCompany({ postalCode: e.target.value.replace(/\D/g, '') })} className={input} data-testid="ec-postal" />
            </Row>
            <Row label="Mersis No" htmlFor="ec-mersis" help="(isteğe bağlı) Varsa 16 haneli Mersis numaranız.">
              <input id="ec-mersis" inputMode="numeric" maxLength={16} value={s.company.mersisNo} onChange={e => setCompany({ mersisNo: e.target.value.replace(/\D/g, '') })} className={input} data-testid="ec-mersis" />
            </Row>
            <Row label="Ticari Sicil No" htmlFor="ec-sicil" help="(isteğe bağlı) Faturanızda ticaret sicil numaranızın görünmesini istiyorsanız yazın.">
              <input id="ec-sicil" value={s.company.tradeRegistryNo} onChange={e => setCompany({ tradeRegistryNo: e.target.value })} className={input} data-testid="ec-sicil" />
            </Row>
          </>)}

          {tab === 'entegrator' && (<>
            <Row label="Entegratör" htmlFor="en-provider" help="e-Belgelerinizi gönderen özel entegratör. Değiştirince o entegratörün kullanıcı bilgilerini girin.">
              <select id="en-provider" value={s.integrator.provider} onChange={e => changeProvider(e.target.value as Integrator)} className={input} data-testid="en-provider">
                {INTEGRATORS.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Row>
            {def.auth === 'user' && (
              <Row label="Kullanıcı Adı" htmlFor="en-user" help={!editUser ? <button type="button" onClick={() => setEditUser(true)} className="text-brand-700 hover:underline" data-testid="en-user-edit">Değiştir</button> : 'Entegratörünüzün size verdiği web servis kullanıcı adı.'}>
                <input id="en-user" value={s.integrator.username} readOnly={!editUser} onChange={e => setInt({ username: e.target.value })}
                  className={`${input} ${!editUser ? '!bg-ink-100 text-ink-500 cursor-not-allowed' : ''}`} data-testid="en-user" />
              </Row>
            )}
            <Row label={def.auth === 'apiKey' ? 'API Anahtarı' : 'Şifre'} htmlFor="en-pass" help={def.auth === 'apiKey' ? `${def.short} portalında oluşturduğunuz API anahtarı. Test Modu için test portalından ayrı anahtar alınır.` : 'Entegratörünüzün size verdiği web servis şifresi.'}>
              <div className="relative">
                <input id="en-pass" type={showPass ? 'text' : 'password'} autoComplete="new-password" value={s.integrator.password} onChange={e => setInt({ password: e.target.value })} className={`${input} pr-10`} data-testid="en-pass" />
                <button type="button" onClick={() => setShowPass(v => !v)} aria-label={`${def.auth === 'apiKey' ? 'Anahtarı' : 'Şifreyi'} ${showPass ? 'gizle' : 'göster'}`} data-testid="en-pass-toggle"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-ink-500 hover:text-ink-800">{showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
              </div>
            </Row>
            {def.code && (
              <Row label={def.code.label} htmlFor="en-code" help={def.code.help}>
                <input id="en-code" autoComplete="off" spellCheck={false} value={s.integrator.corporateCode} onChange={e => setInt({ corporateCode: e.target.value })} className={`${input} font-mono`} data-testid="en-code" />
              </Row>
            )}
            <Row label="" help={`Bilgiler veritabanında şifreli saklanır; yalnız firma yöneticileri bu ekranda görür. Kontör ${def.short} üzerinden satın alınır.`}>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void test()} disabled={testing || busy} data-testid="en-test"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-ink-200 text-sm font-medium text-ink-700 hover:bg-ink-50 disabled:opacity-60">
                  {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Kaydet ve bağlantıyı dene
                </button>
                {s.integrator.configured && <span className="text-xs text-emerald-700" data-testid="en-configured">Entegratör bilgileri girildi</span>}
              </div>
            </Row>
            {def.note && <p className="py-3 text-xs text-ink-500" data-testid="en-note">{def.note}</p>}
            <Row label="Satış kaydedilince e-Fatura penceresi açılsın" help="Açıkken yeni satış ya da iade kaydedilince satış detayında e-Fatura penceresi açılır; fatura tipi ve senaryo orada seçilir. Kapalıyken pencere satış detayındaki e-Belge düğmesinden açılır.">
              <Toggle label="Satış kaydedilince e-Fatura penceresi açılsın" value={s.integrator.autoSend} onChange={v => setInt({ autoSend: v })} testId="en-auto-send" />
            </Row>
            <Row label="Belge Numaraları" help="Sıradaki numara, entegratörde (entegratör portalı dahil) kesilen son belgeden devam eder. Entegratöre ulaşılamazsa son numarayı elle girebilirsiniz.">
              <DocNumbers />
            </Row>
            <div className="py-3">
              <button type="button" onClick={() => setAdvanced(v => !v)} className="text-sm text-ink-500 hover:text-ink-800" data-testid="en-advanced">{advanced ? '▾' : '▸'} Gelişmiş</button>
            </div>
            {advanced && (<>
              {([
                ['serviceUrl', 'e-Fatura servis adresi', 'e-Fatura / e-Arşiv canlı ortam adresi.', 'en-url'],
                ['invoiceTestUrl', 'e-Fatura test adresi', 'Test Modu açıkken e-Fatura / e-Arşiv bu adrese gönderilir.', 'en-url-invoice-test'],
                ['despatchUrl', 'e-İrsaliye servis adresi', 'e-İrsaliye canlı ortam adresi.', 'en-url-despatch'],
                ['despatchTestUrl', 'e-İrsaliye test adresi', 'Test Modu açıkken e-İrsaliye bu adrese gönderilir.', 'en-url-despatch-test'],
              ] as const).map(([k, label, help, id]) => (
                <Row key={k} label={label} htmlFor={id} help={`${help} Boş bırakılırsa ${def.short} varsayılanı kullanılır.`}>
                  <input id={id} value={s.integrator[k]} onChange={e => setInt({ [k]: e.target.value })} spellCheck={false} className={`${input} font-mono text-xs`} data-testid={id} />
                </Row>
              ))}
              <Row label="Test Modu" help="Açıkken e-Fatura, e-Arşiv ve e-İrsaliye yukarıdaki test adreslerine gönderilir (GİB'e gitmez).">
                <Toggle label="Test Modu" value={s.integrator.testMode} onChange={v => setInt({ testMode: v })} testId="en-test-mode" />
              </Row>
              <Row label="Seri Önekleri" help="GİB belge numarasının ilk 3 harfi (ör. ARS2026000000001). e-Fatura ve e-Arşiv öneki farklı olmalı.">
                <div className="grid grid-cols-3 gap-2">
                  {([['seriesFatura', 'e-Fatura'], ['seriesArsiv', 'e-Arşiv'], ['seriesIrsaliye', 'e-İrsaliye']] as const).map(([k, l]) => (
                    <label key={k} className="text-xs text-ink-500">{l}
                      <input maxLength={3} value={s.integrator[k]} onChange={e => setInt({ [k]: e.target.value.toLocaleUpperCase('en-US').replace(/[^A-Z0-9]/g, '') } as any)} className={`${input} font-mono mt-1`} data-testid={`en-${k}`} />
                    </label>
                  ))}
                </div>
              </Row>
            </>)}
          </>)}
        </div>
      </div>
    </div>
  );
}

export default function EInvoiceSettingsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-brand-700" /></div>}>
        <EInvoiceSettingsInner />
      </Suspense>
    </AppShell>
  );
}

function LegalNotes({ notes, onChange }: { notes: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  const [code, setCode] = useState('701');
  const c = ALL_TAX_CODES.find(x => x.code === code);
  const groups = Array.from(new Set(ALL_TAX_CODES.map(x => x.group)));
  const box = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white';
  return (
    <div className="space-y-2" data-testid="ef-legal-notes">
      <select value={code} onChange={e => setCode(e.target.value)} className={box} data-testid="ef-legal-code">
        {groups.map(g => (
          <optgroup key={g} label={g}>
            {ALL_TAX_CODES.filter(x => x.group === g).map(x => <option key={x.code} value={x.code}>{x.code} · {x.name}{notes[x.code] ? ' (özel metin)' : ''}</option>)}
          </optgroup>
        ))}
      </select>
      <textarea rows={3} maxLength={1000} value={notes[code] ?? c?.note ?? ''} data-testid="ef-legal-text"
        onChange={e => {
          const next = { ...notes };
          if (!e.target.value.trim() || e.target.value === c?.note) delete next[code]; else next[code] = e.target.value;
          onChange(next);
        }} className={`${box} resize-y`} />
      {notes[code] && (
        <button type="button" onClick={() => { const next = { ...notes }; delete next[code]; onChange(next); }} className="text-xs text-brand-700 hover:underline">Varsayılan metne dön</button>
      )}
    </div>
  );
}

type NumRow = { kind: string; label: string; prefix: string; local: string | null; remote: string | null; manual: string | null; remoteError: string | null; next: string };

/** Belge numaraları (G-36): entegratördeki son numara ve sıradaki numara; gerekirse elle son numara */
function DocNumbers() {
  const [rows, setRows] = useState<NumRow[] | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  const load = async () => {
    setLoading(true); setErr('');
    const r = await fetch('/api/settings/einvoice/numbers', { cache: 'no-store' }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setLoading(false);
    if (!r?.ok) { setErr(d.error || 'Numaralar alınamadı'); return; }
    setRows(d.rows);
  };
  useEffect(() => { load(); }, []);

  const saveManual = async (kind: string) => {
    setSaving(kind);
    const r = await fetch('/api/settings/einvoice/numbers', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, last: edit[kind] ?? '' }),
    });
    const d = await r.json().catch(() => ({}));
    setSaving(null);
    setRowMsg(m => ({ ...m, [kind]: r.ok ? { ok: true, text: d.manual ? 'Kaydedildi' : 'Elle girilen numara kaldırıldı' } : { ok: false, text: d.error || 'Kaydedilemedi' } }));
    if (r.ok) { setEdit(e => { const n = { ...e }; delete n[kind]; return n; }); load(); }
  };

  if (err) return <p className="text-sm text-red-700" data-testid="en-numbers-error">{err}</p>;
  if (!rows) return <p className="text-sm text-ink-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Entegratörden son numaralar alınıyor…</p>;
  return (
    <div className="space-y-2" data-testid="en-numbers">
      {rows.map(r => (
        <div key={r.kind} className="rounded-lg border border-ink-200 p-3 text-sm" data-testid={`en-numbers-${r.kind}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-ink-800">{r.label}</span>
            <span className="text-xs text-ink-500">Sıradaki: <span className="font-mono text-ink-900" data-testid={`en-next-${r.kind}`}>{r.next}</span></span>
          </div>
          <div className="mt-1 text-xs text-ink-500 space-y-0.5">
            {r.remoteError
              ? <p className="text-amber-700" data-testid={`en-remote-error-${r.kind}`}>Entegratör: {r.remoteError}</p>
              : <p>Entegratördeki son: <span className="font-mono" data-testid={`en-remote-${r.kind}`}>{r.remote ?? `${r.prefix} serisinde belge yok`}</span></p>}
            {r.local && <p>Bu sistemden son: <span className="font-mono">{r.local}</span></p>}
            {r.manual && <p>Elle girilen son: <span className="font-mono">{r.manual}</span></p>}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <input value={edit[r.kind] ?? ''} onChange={e => setEdit(x => ({ ...x, [r.kind]: e.target.value }))}
              placeholder={`Son numara (ör. ${r.prefix}000000139)`} inputMode="text" maxLength={16}
              className="min-w-0 flex-1 px-3 py-1.5 border border-ink-200 rounded-lg text-xs font-mono bg-white" data-testid={`en-manual-${r.kind}`} />
            <button type="button" onClick={() => saveManual(r.kind)} disabled={saving === r.kind || (!edit[r.kind] && !r.manual)}
              className="px-3 py-1.5 rounded-lg border border-ink-200 text-xs text-ink-700 hover:bg-ink-50 disabled:opacity-50" data-testid={`en-manual-save-${r.kind}`}>
              {saving === r.kind ? 'Kaydediliyor…' : edit[r.kind] ? 'Elle kaydet' : 'Elle gireni kaldır'}
            </button>
          </div>
          {rowMsg[r.kind] && <p data-testid={`en-manual-msg-${r.kind}`} className={`mt-1 text-xs ${rowMsg[r.kind].ok ? 'text-emerald-700' : 'text-red-700'}`}>{rowMsg[r.kind].text}</p>}
        </div>
      ))}
      <button type="button" onClick={load} disabled={loading} className="text-xs text-brand-700 hover:underline disabled:opacity-50" data-testid="en-numbers-refresh">
        {loading ? 'Yenileniyor…' : 'Entegratörden yenile'}
      </button>
    </div>
  );
}
