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

export type Integrator = 'n11faturam' | 'uyumsoft';
export const INTEGRATORS: { id: Integrator; name: string }[] = [
  { id: 'n11faturam', name: 'n11faturam (Digital Planet)' },
  { id: 'uyumsoft', name: 'Uyumsoft' },
];
export const integratorOf = (s: any): Integrator => (s?.provider === 'uyumsoft' ? 'uyumsoft' : 'n11faturam');

/** Entegratörün varsayılan servis adresleri */
export function defaultUrls(p: Integrator) {
  return p === 'uyumsoft'
    ? { serviceUrl: UYUMSOFT_INVOICE_URL, invoiceTestUrl: UYUMSOFT_INVOICE_URL_TEST, despatchUrl: UYUMSOFT_DESPATCH_URL, despatchTestUrl: UYUMSOFT_DESPATCH_URL_TEST }
    : { serviceUrl: N11FATURAM_URL, invoiceTestUrl: INVOICE_URL_TEST, despatchUrl: DESPATCH_URL_LIVE, despatchTestUrl: DESPATCH_URL_TEST };
}
