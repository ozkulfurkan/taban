// e-Belge entegratör arayüzü. Gerçek bağdaştırıcı: n11faturam (Digital Planet SOAP). Testte ve yerelde
// EINVOICE_MOCK=1 ile sahte sağlayıcı kullanılır (dış servise istek gitmez).
import { credentials } from './settings';
import { DigitalPlanetProvider } from './digitalplanet';
import { MockProvider } from './mock';

export type UserCheck = { isUser: boolean; alias?: string | null; title?: string | null };
export type SendResult = { ok: boolean; uuid?: string; documentNo?: string; code?: string; message?: string };

export interface EInvoiceProvider {
  /** Bağlantı / kimlik denemesi */
  ping(): Promise<void>;
  /** VKN/TCKN e-Fatura mükellefi mi */
  checkUser(taxId: string): Promise<UserCheck>;
}

export class EInvoiceError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

export function getProvider(settings: any): EInvoiceProvider {
  if (process.env.EINVOICE_MOCK === '1') return new MockProvider();
  const cred = credentials(settings);
  if (!cred) throw new EInvoiceError('Entegratör bilgileri eksik: Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri', 'NOT_CONFIGURED');
  return new DigitalPlanetProvider(cred);
}
