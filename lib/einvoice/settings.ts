// E-Fatura Ayarları: varsayılanlar, girdi doğrulama ve ekrana dönen biçim. Entegratör bilgileri burada çözülür;
// yalnız ayar ekranına (yönetici) döner, başka yanıtlara ve işlem kaydına girmez.
import { decryptSecret, encryptSecret } from './secret';
import { ALL_TAX_CODES } from './codes';
import { isPostalCode } from './postal';


export { N11FATURAM_URL, DEFAULT_WS_USER, DESPATCH_URL_LIVE, DESPATCH_URL_TEST, INVOICE_URL_TEST, UYUMSOFT_INVOICE_URL, UYUMSOFT_DESPATCH_URL,
  UYUMSOFT_INVOICE_URL_TEST, UYUMSOFT_DESPATCH_URL_TEST, INTEGRATORS, integratorOf, integratorDef, defaultUrls, type Integrator } from './integrators';
import { INTEGRATORS, credentialsComplete, defaultUrls, integratorDef, integratorOf, isIntegrator, type Integrator } from './integrators';

export const DEFAULTS = {
  invoiceEmailSubject: 'Elektronik faturanız',
  invoiceEmailBody: 'Merhaba,\nSatış işleminize ait elektronik faturanız ektedir.\n\nSaygılarımızla',
  despatchEmailSubject: 'Elektronik irsaliyeniz',
  despatchEmailBody: 'Merhaba,\nSevk işleminize ait elektronik irsaliyeniz ektedir.\n\nSaygılarımızla',
};

export type Driver = { name: string; tckn: string };

export type EInvoiceSettingsView = {
  invoiceFooterText: string;
  notifyEmails: string[];
  invoiceEmailSubject: string;
  invoiceEmailBody: string;
  incomingEnabled: boolean;
  showSaleNote: boolean;
  showBankInfo: boolean;
  showBalance: boolean;
  warnNoDespatch: boolean;
  showProductCode: boolean;
  /** Kod → firmanın yasal açıklama metni (G-33) */
  exemptionNotes: Record<string, string>;
  despatchEmailSubject: string;
  despatchEmailBody: string;
  vehiclePlates: string[];
  drivers: Driver[];
  company: { email: string; phone: string; website: string; mersisNo: string; tradeRegistryNo: string; taxOffice: string; city: string; district: string; postalCode: string };
  integrator: { provider: Integrator; username: string; password: string; corporateCode: string; serviceUrl: string; invoiceTestUrl: string; despatchUrl: string; despatchTestUrl: string; testMode: boolean; seriesFatura: string; seriesArsiv: string; seriesIrsaliye: string; autoSend: boolean; configured: boolean };
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export { normalizePlate, isPlate, isTckn } from './validators';
import { normalizePlate, isPlate, isTckn } from './validators';

/** Yalnız bilinen kodlar ve dolu metinler saklanır */
function cleanExemptionNotes(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v || typeof v !== 'object') return out;
  const known = new Set(ALL_TAX_CODES.map(c => c.code));
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
    const text = str(t, 1000);
    if (known.has(k) && text) out[k] = text;
  }
  return out;
}

export function toView(s: any, company: any): EInvoiceSettingsView {
  const username = decryptSecret(s?.usernameEnc);
  const password = decryptSecret(s?.passwordEnc) ?? '';
  const corporateCode = decryptSecret(s?.corporateCodeEnc) ?? '';
  const provider = integratorOf(s);
  const def = defaultUrls(provider);
  const it = integratorDef(provider);
  return {
    invoiceFooterText: s?.invoiceFooterText ?? '',
    notifyEmails: s?.notifyEmails ?? [],
    invoiceEmailSubject: s?.invoiceEmailSubject ?? DEFAULTS.invoiceEmailSubject,
    invoiceEmailBody: s?.invoiceEmailBody ?? DEFAULTS.invoiceEmailBody,
    incomingEnabled: s?.incomingEnabled ?? true,
    showSaleNote: s?.showSaleNote ?? true,
    showBankInfo: s?.showBankInfo ?? true,
    showBalance: s?.showBalance ?? false,
    warnNoDespatch: s?.warnNoDespatch ?? true,
    showProductCode: s?.showProductCode ?? true,
    exemptionNotes: s?.exemptionNotes && typeof s.exemptionNotes === 'object' ? s.exemptionNotes : {},
    despatchEmailSubject: s?.despatchEmailSubject ?? DEFAULTS.despatchEmailSubject,
    despatchEmailBody: s?.despatchEmailBody ?? DEFAULTS.despatchEmailBody,
    vehiclePlates: s?.vehiclePlates ?? [],
    drivers: Array.isArray(s?.drivers) ? s.drivers : [],
    company: {
      email: company?.email ?? '', phone: company?.phone ?? '', website: company?.website ?? '',
      mersisNo: company?.mersisNo ?? '', tradeRegistryNo: company?.tradeRegistryNo ?? '',
      taxOffice: company?.taxOffice ?? '', city: company?.city ?? '', district: company?.district ?? '', postalCode: company?.postalCode ?? '',
    },
    integrator: {
      provider,
      username: username ?? it.defaultUser ?? '', password, corporateCode,
      serviceUrl: s?.serviceUrl || def.serviceUrl, invoiceTestUrl: s?.invoiceTestUrl || def.invoiceTestUrl,
      despatchUrl: s?.despatchUrl || def.despatchUrl, despatchTestUrl: s?.despatchTestUrl || def.despatchTestUrl,
      testMode: s?.testMode ?? false,
      seriesFatura: s?.seriesFatura ?? 'FTR', seriesArsiv: s?.seriesArsiv ?? 'ARS', seriesIrsaliye: s?.seriesIrsaliye ?? 'IRS',
      autoSend: s?.autoSend ?? false,
      configured: credentialsComplete(provider, { username, password, corporateCode }),
    },
  };
}

/** Ekrandan gelen ayarları doğrular; hata varsa { error }, yoksa veritabanı verisi döner. */
export function parseInput(b: any): { error: string } | { settings: Record<string, any>; company: Record<string, any> } {
  const emails = Array.from(new Set((Array.isArray(b?.notifyEmails) ? b.notifyEmails : []).map((e: unknown) => str(e, 200).toLowerCase()).filter(Boolean))) as string[];
  const badEmail = emails.find(e => !EMAIL.test(e));
  if (badEmail) return { error: `Geçersiz e-posta: ${badEmail}` };
  if (emails.length > 20) return { error: 'En çok 20 bilgilendirme e-postası eklenebilir' };

  const plates = Array.from(new Set((Array.isArray(b?.vehiclePlates) ? b.vehiclePlates : []).map((p: unknown) => normalizePlate(str(p, 20))).filter(Boolean))) as string[];
  const badPlate = plates.find(p => !isPlate(p));
  if (badPlate) return { error: `Geçersiz plaka: ${badPlate}` };

  const drivers: Driver[] = [];
  const seen = new Set<string>();
  for (const d of Array.isArray(b?.drivers) ? b.drivers : []) {
    const name = str(d?.name, 100).toLocaleUpperCase('tr-TR');
    const tckn = str(d?.tckn, 11).replace(/\D/g, '');
    if (!name && !tckn) continue;
    if (!name) return { error: 'Şoför adı boş olamaz' };
    if (!isTckn(tckn)) return { error: `${name}: TC Kimlik No geçersiz` };
    if (seen.has(tckn)) continue; // aynı şoför iki kez yazılmaz
    seen.add(tckn);
    drivers.push({ name, tckn });
  }

  const c = b?.company ?? {};
  const companyEmail = str(c.email, 200);
  if (companyEmail && !EMAIL.test(companyEmail)) return { error: 'Firma e-posta adresi geçersiz' };
  const mersis = str(c.mersisNo, 40).replace(/\s/g, '');
  if (mersis && !/^\d{16}$/.test(mersis)) return { error: 'Mersis No 16 haneli olmalı' };

  const postal = str(c.postalCode, 10).replace(/\s/g, '');
  if (postal && !isPostalCode(postal)) return { error: 'Posta kodu 5 haneli olmalı (ör. 34000)' };

  const i = b?.integrator ?? {};
  const provider: Integrator = isIntegrator(i.provider) ? i.provider : 'n11faturam';
  const it = integratorDef(provider);
  const def = it.urls;
  // Entegratörden entegratöre biçim değişir: firma kodu girildiği gibi saklanır (yalnız baştaki/sondaki boşluk atılır).
  const corporateCode = it.code ? str(i.corporateCode, 200) : '';
  // Servis adresleri: boş ya da varsayılanla aynıysa null saklanır (varsayılan değişirse kendiliğinden güncellenir)
  const urls: Record<string, string | null> = {};
  // Başka entegratörün varsayılan adresi de saklanmaz (entegratör değiştirilince eski adres kalmasın)
  const allDefaults = new Set(INTEGRATORS.flatMap((x) => Object.values(x.urls)));
  for (const [k, dflt, label] of [
    ['serviceUrl', def.serviceUrl, 'e-Fatura servis adresi'],
    ['invoiceTestUrl', def.invoiceTestUrl, 'e-Fatura test adresi'],
    ['despatchUrl', def.despatchUrl, 'e-İrsaliye servis adresi'],
    ['despatchTestUrl', def.despatchTestUrl, 'e-İrsaliye test adresi'],
  ] as const) {
    const v = str(i[k], 300);
    if (v && !/^https:\/\/[^\s]+$/.test(v)) return { error: `${label} https:// ile başlamalı` };
    urls[k] = v && v !== dflt && !allDefaults.has(v) ? v : null;
  }
  const series = (v: unknown, d: string) => (str(v, 3).toLocaleUpperCase('en-US') || d);
  const sf = series(i.seriesFatura, 'FTR'), sa = series(i.seriesArsiv, 'ARS'), si = series(i.seriesIrsaliye, 'IRS');
  if (![sf, sa, si].every(x => /^[A-Z0-9]{3}$/.test(x))) return { error: 'Seri önekleri 3 karakter olmalı (harf ve rakam)' };
  if (new Set([sf, sa]).size < 2) return { error: 'e-Fatura ve e-Arşiv seri önekleri farklı olmalı' };

  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const username = it.auth === 'apiKey' ? '' : str(i.username, 200) || it.defaultUser || '';
  if (it.auth === 'user' && i.password && !username) return { error: `${it.short} için web servis kullanıcı adı gerekli` };
  // API anahtarı kopyalanırken baştaki / sondaki boşluk gelebilir; şifre girildiği gibi saklanır
  const password = typeof i.password === 'string' ? (it.auth === 'apiKey' ? i.password.trim().slice(0, 4000) : i.password.slice(0, 500)) : '';
  return {
    settings: {
      invoiceFooterText: str(b?.invoiceFooterText, 1000) || null,
      notifyEmails: emails,
      invoiceEmailSubject: str(b?.invoiceEmailSubject, 200) || null,
      invoiceEmailBody: str(b?.invoiceEmailBody, 3000) || null,
      incomingEnabled: bool(b?.incomingEnabled, true),
      showSaleNote: bool(b?.showSaleNote, true),
      showBankInfo: bool(b?.showBankInfo, true),
      showBalance: bool(b?.showBalance, false),
      warnNoDespatch: bool(b?.warnNoDespatch, true),
      showProductCode: bool(b?.showProductCode, true),
      exemptionNotes: cleanExemptionNotes(b?.exemptionNotes),
      despatchEmailSubject: str(b?.despatchEmailSubject, 200) || null,
      despatchEmailBody: str(b?.despatchEmailBody, 3000) || null,
      vehiclePlates: plates,
      drivers,
      ...urls,
      testMode: bool(i.testMode, false),
      autoSend: bool(i.autoSend, false),
      seriesFatura: sf, seriesArsiv: sa, seriesIrsaliye: si,
      provider,
      usernameEnc: username ? encryptSecret(username) : null,
      passwordEnc: password ? encryptSecret(password) : null,
      corporateCodeEnc: corporateCode ? encryptSecret(corporateCode) : null,
    },
    company: {
      email: companyEmail || null,
      phone: str(c.phone, 40) || null,
      website: str(c.website, 200) || null,
      mersisNo: mersis || null,
      tradeRegistryNo: str(c.tradeRegistryNo, 40) || null,
      taxOffice: str(c.taxOffice, 100) || null,
      city: str(c.city, 60) || null,
      district: str(c.district, 60) || null,
      postalCode: str(c.postalCode, 10).replace(/\s/g, '') || null,
    },
  };
}

/** Gönderim için çözülmüş entegratör bilgileri (yoksa null) */
export type Credentials = { provider: Integrator; username: string; password: string; corporateCode: string; serviceUrl: string; despatchUrl: string };

/** Gönderim için çözülmüş entegratör bilgileri; entegratörün istediği bilgi eksikse null (integrators.ts) */
export function credentials(s: any): Credentials | null {
  const provider = integratorOf(s);
  const it = integratorDef(provider);
  const password = decryptSecret(s?.passwordEnc);
  const username = decryptSecret(s?.usernameEnc) || it.defaultUser || '';
  const corporateCode = (it.code && decryptSecret(s?.corporateCodeEnc)) || '';
  if (!password || !credentialsComplete(provider, { username, password, corporateCode })) return null;
  return { provider, username, password, corporateCode, serviceUrl: invoiceServiceUrl(s), despatchUrl: despatchServiceUrl(s) };
}

/** e-Fatura / e-Arşiv servis adresi: Test Modu açıksa test adresi, değilse canlı adres (ayarlarda değiştirilebilir) */
export function invoiceServiceUrl(s: any): string {
  const d = defaultUrls(integratorOf(s));
  return s?.testMode ? (s?.invoiceTestUrl || d.invoiceTestUrl) : (s?.serviceUrl || d.serviceUrl);
}

/** e-İrsaliye servis adresi: Test Modu açıksa test adresi, değilse canlı adres (ayarlarda değiştirilebilir) */
export function despatchServiceUrl(s: any): string {
  const d = defaultUrls(integratorOf(s));
  return s?.testMode ? (s?.despatchTestUrl || d.despatchTestUrl) : (s?.despatchUrl || d.despatchUrl);
}
