// Entegratörler ve varsayılan servis adresleri. İstemci bileşenleri de kullanır (sunucu bağımlılığı yok).

export const N11FATURAM_URL = 'https://www.n11faturam.com/integrationservicewithoutmtom/IntegrationService.asmx';
export const DEFAULT_WS_USER = 'wsadminuser';
// e-İrsaliye ayrı bir servis adresindedir (aynı kullanıcı ve şifre). "withoutmtom" uçları düz SOAP 1.1 kabul eder.
export const DESPATCH_URL_LIVE = 'https://netdespatchintegrationservicewithoutmtom.n11faturam.com/IntegrationService.asmx';
export const DESPATCH_URL_TEST = 'https://www.n11faturam.com/n11netdespatchintegrationwithoutmtomtest/IntegrationService.asmx';
// e-Fatura / e-Arşiv test ortamı (n11faturam, Digital Planet)
export const INVOICE_URL_TEST = 'https://n11integrationwithoutmtomtest.digitalplanet.com.tr/IntegrationService.asmx';

// Uyumsoft: e-Fatura / e-Arşiv "Integration", e-İrsaliye "DespatchIntegration" servisi (WS-Security kullanıcı adı + şifre)
export const UYUMSOFT_INVOICE_URL = 'https://edonusumapi.uyum.com.tr/Services/Integration';
export const UYUMSOFT_DESPATCH_URL = 'https://edonusumapi.uyum.com.tr/Services/DespatchIntegration';
export const UYUMSOFT_INVOICE_URL_TEST = 'https://efaturaws-test.uyum.com.tr/Services/Integration';
export const UYUMSOFT_DESPATCH_URL_TEST = 'https://efaturaws-test.uyum.com.tr/Services/DespatchIntegration';

// Nilvera ve NES: REST; e-Fatura, e-Arşiv ve e-İrsaliye aynı kök adresin altındadır (/einvoice, /earchive, /edespatch)
export const NILVERA_URL = 'https://api.nilvera.com';
export const NILVERA_URL_TEST = 'https://apitest.nilvera.com';
export const NES_URL = 'https://api.nes.com.tr';
export const NES_URL_TEST = 'https://apitest.nes.com.tr';
// İzibiz: giriş ve e-Arşiv adresleri e-Fatura adresinden türetilir (izibiz.ts → izibizUrls)
export const IZIBIZ_INVOICE_URL = 'https://efaturaws.izibiz.com.tr/EInvoiceWS';
export const IZIBIZ_DESPATCH_URL = 'https://eirsaliyews.izibiz.com.tr/EIrsaliyeWS/EIrsaliye';
export const IZIBIZ_INVOICE_URL_TEST = 'https://efaturatest.izibiz.com.tr/EInvoiceWS';
export const IZIBIZ_DESPATCH_URL_TEST = 'https://efaturatest.izibiz.com.tr/EIrsaliyeWS/EIrsaliye';
// QNB eSolutions: e-Fatura ve e-İrsaliye aynı servistedir; e-Arşiv adresi türetilir (qnb.ts → qnbArchiveUrl)
export const QNB_URL = 'https://connector.qnbesolutions.com.tr/connector/ws/connectorService';
export const QNB_URL_TEST = 'https://erpefaturatest1.qnbesolutions.com.tr/efatura/ws/connectorService';
export const EDM_INVOICE_URL = 'https://portal2.edmbilisim.com.tr/EFaturaEDM/EFaturaEDM.svc';
export const EDM_DESPATCH_URL = 'https://portal2.edmbilisim.com.tr/EFaturaEDM/EIrsaliyeEDM.svc';
export const EDM_INVOICE_URL_TEST = 'https://test.edmbilisim.com.tr/EFaturaEDM21ea/EFaturaEDM.svc';
export const EDM_DESPATCH_URL_TEST = 'https://test.edmbilisim.com.tr/EFaturaEDM21ea/EIrsaliyeEDM.svc';

export type Integrator = 'n11faturam' | 'uyumsoft' | 'nilvera' | 'nes' | 'izibiz' | 'qnb' | 'edm';
export type IntegratorUrls = { serviceUrl: string; invoiceTestUrl: string; despatchUrl: string; despatchTestUrl: string };
export type IntegratorDef = {
  id: Integrator;
  name: string;
  /** Metinlerde geçen kısa ad */
  short: string;
  /** user: kullanıcı adı + şifre; apiKey: yalnız API anahtarı (şifre alanında şifreli saklanır) */
  auth: 'user' | 'apiKey';
  /** Üçüncü alan (firma kodu, ERP kodu); yoksa gösterilmez ve saklanmaz */
  code?: { label: string; help: string; required: boolean };
  /** Kullanıcı adı boşsa kullanılacak değer */
  defaultUser?: string;
  /** Entegratörün web servisinde bulunmayan işlemler; ayar ekranında yazılır */
  note?: string;
  urls: IntegratorUrls;
};

const same = (live: string, test: string): IntegratorUrls => ({ serviceUrl: live, invoiceTestUrl: test, despatchUrl: live, despatchTestUrl: test });

export const INTEGRATORS: IntegratorDef[] = [
  {
    id: 'n11faturam', name: 'n11faturam (Digital Planet)', short: 'n11faturam', auth: 'user', defaultUser: DEFAULT_WS_USER,
    code: { label: 'Firma Kodu', help: 'Entegratörünüzün size verdiği firma kodu; verildiği gibi yazın.', required: true },
    urls: { serviceUrl: N11FATURAM_URL, invoiceTestUrl: INVOICE_URL_TEST, despatchUrl: DESPATCH_URL_LIVE, despatchTestUrl: DESPATCH_URL_TEST },
  },
  {
    id: 'uyumsoft', name: 'Uyumsoft', short: 'Uyumsoft', auth: 'user',
    urls: { serviceUrl: UYUMSOFT_INVOICE_URL, invoiceTestUrl: UYUMSOFT_INVOICE_URL_TEST, despatchUrl: UYUMSOFT_DESPATCH_URL, despatchTestUrl: UYUMSOFT_DESPATCH_URL_TEST },
  },
  { id: 'nilvera', name: 'Nilvera', short: 'Nilvera', auth: 'apiKey', urls: same(NILVERA_URL, NILVERA_URL_TEST) },
  {
    id: 'nes', name: 'NES Bilgi', short: 'NES', auth: 'apiKey', urls: same(NES_URL, NES_URL_TEST),
    note: 'Gelen e-İrsaliyeye kabul / red yanıtı NES portalından verilir.',
  },
  {
    id: 'izibiz', name: 'İzibiz', short: 'İzibiz', auth: 'user',
    urls: { serviceUrl: IZIBIZ_INVOICE_URL, invoiceTestUrl: IZIBIZ_INVOICE_URL_TEST, despatchUrl: IZIBIZ_DESPATCH_URL, despatchTestUrl: IZIBIZ_DESPATCH_URL_TEST },
  },
  {
    id: 'qnb', name: 'QNB eSolutions', short: 'QNB eSolutions', auth: 'user', urls: same(QNB_URL, QNB_URL_TEST),
    code: { label: 'ERP Kodu', help: 'QNB eSolutions proje ekibinin verdiği kod. Size kod verilmediyse boş bırakın.', required: false },
    note: 'QNB eSolutions son belge numarasını bildirmez: daha önce başka programdan belge kestiyseniz son numarayı aşağıdan elle girin. Gelen e-İrsaliyeye yanıt QNB portalından verilir.',
  },
  {
    id: 'edm', name: 'EDM Bilişim', short: 'EDM', auth: 'user',
    urls: { serviceUrl: EDM_INVOICE_URL, invoiceTestUrl: EDM_INVOICE_URL_TEST, despatchUrl: EDM_DESPATCH_URL, despatchTestUrl: EDM_DESPATCH_URL_TEST },
    note: 'Gelen e-Fatura ve e-İrsaliyeye kabul / red yanıtı EDM portalından verilir.',
  },
];

export const isIntegrator = (v: unknown): v is Integrator => INTEGRATORS.some((x) => x.id === v);
export const integratorOf = (s: any): Integrator => (isIntegrator(s?.provider) ? s.provider : 'n11faturam');
export const integratorDef = (p: Integrator): IntegratorDef => INTEGRATORS.find((x) => x.id === p) ?? INTEGRATORS[0];

/** Entegratörün varsayılan servis adresleri */
export const defaultUrls = (p: Integrator): IntegratorUrls => integratorDef(p).urls;

/** Gönderim için gereken bilgiler tam mı (ekran ve sunucu aynı kuralı kullanır) */
export function credentialsComplete(p: Integrator, c: { username?: string | null; password?: string | null; corporateCode?: string | null }) {
  const d = integratorDef(p);
  return !!c.password && (d.auth === 'apiKey' || !!(c.username || d.defaultUser)) && (!d.code?.required || !!c.corporateCode);
}
