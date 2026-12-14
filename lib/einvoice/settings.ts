// E-Fatura Ayarları: varsayılanlar, girdi doğrulama ve ekrana dönen biçim. Entegratör bilgileri burada çözülür;
// yalnız ayar ekranına (yönetici) döner, başka yanıtlara ve işlem kaydına girmez.
import { decryptSecret, encryptSecret } from './secret';
import { ALL_TAX_CODES } from './codes';


export const N11FATURAM_URL = 'https://www.n11faturam.com/integrationservicewithoutmtom/IntegrationService.asmx';
export const DEFAULT_WS_USER = 'wsadminuser';
// e-İrsaliye ayrı bir servis adresindedir (aynı kullanıcı ve şifre). "withoutmtom" uçları düz SOAP 1.1 kabul eder.
export const DESPATCH_URL_LIVE = 'https://netdespatchintegrationservicewithoutmtom.n11faturam.com/IntegrationService.asmx';
export const DESPATCH_URL_TEST = 'https://www.n11faturam.com/n11netdespatchintegrationwithoutmtomtest/IntegrationService.asmx';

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
  company: { email: string; phone: string; website: string; mersisNo: string; tradeRegistryNo: string; taxOffice: string; city: string; district: string };
  integrator: { username: string; password: string; corporateCode: string; serviceUrl: string; testMode: boolean; seriesFatura: string; seriesArsiv: string; seriesIrsaliye: string; autoSend: boolean; configured: boolean };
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
      taxOffice: company?.taxOffice ?? '', city: company?.city ?? '', district: company?.district ?? '',
    },
    integrator: {
      username: username ?? DEFAULT_WS_USER, password, corporateCode,
      serviceUrl: s?.serviceUrl || N11FATURAM_URL, testMode: s?.testMode ?? false,
      seriesFatura: s?.seriesFatura ?? 'FTR', seriesArsiv: s?.seriesArsiv ?? 'ARS', seriesIrsaliye: s?.seriesIrsaliye ?? 'IRS',
      autoSend: s?.autoSend ?? false,
      configured: !!(password && corporateCode),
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

  const i = b?.integrator ?? {};
  const corporateCode = str(i.corporateCode, 20).toLocaleUpperCase('en-US');
  if (corporateCode && !/^[A-Z0-9]{10}$/.test(corporateCode)) return { error: 'Firma kodu 10 karakter olmalı (harf ve rakam)' };
  const serviceUrl = str(i.serviceUrl, 300) || N11FATURAM_URL;
  if (!/^https:\/\/[^\s]+$/.test(serviceUrl)) return { error: 'Servis adresi https:// ile başlamalı' };
  const series = (v: unknown, d: string) => (str(v, 3).toLocaleUpperCase('en-US') || d);
  const sf = series(i.seriesFatura, 'FTR'), sa = series(i.seriesArsiv, 'ARS'), si = series(i.seriesIrsaliye, 'IRS');
  if (![sf, sa, si].every(x => /^[A-Z0-9]{3}$/.test(x))) return { error: 'Seri önekleri 3 karakter olmalı (harf ve rakam)' };
  if (new Set([sf, sa]).size < 2) return { error: 'e-Fatura ve e-Arşiv seri önekleri farklı olmalı' };

  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const username = str(i.username, 100) || DEFAULT_WS_USER;
  const password = typeof i.password === 'string' ? i.password.slice(0, 200) : '';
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
      serviceUrl,
      testMode: bool(i.testMode, false),
      autoSend: bool(i.autoSend, false),
      seriesFatura: sf, seriesArsiv: sa, seriesIrsaliye: si,
      usernameEnc: encryptSecret(username),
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
    },
  };
}

/** Gönderim için çözülmüş entegratör bilgileri (yoksa null) */
export function credentials(s: any): { username: string; password: string; corporateCode: string; serviceUrl: string; despatchUrl: string } | null {
  const password = decryptSecret(s?.passwordEnc);
  const corporateCode = decryptSecret(s?.corporateCodeEnc);
  if (!password || !corporateCode) return null;
  return {
    username: decryptSecret(s?.usernameEnc) || DEFAULT_WS_USER, password, corporateCode, serviceUrl: s?.serviceUrl || N11FATURAM_URL,
    despatchUrl: despatchServiceUrl(s),
  };
}

/** e-İrsaliye servis adresi: Test Modu açıksa n11faturam test ortamı, değilse canlı ortam */
export function despatchServiceUrl(s: any): string {
  return s?.testMode ? DESPATCH_URL_TEST : DESPATCH_URL_LIVE;
}
