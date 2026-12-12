// Sahte entegratör (EINVOICE_MOCK=1): testler ve demo için. Kural: 10 haneli VKN'nin son hanesi çiftse mükellef.
import type { EInvoiceProvider, UserCheck } from './provider';

export class MockProvider implements EInvoiceProvider {
  async ping() {}
  async checkUser(taxId: string): Promise<UserCheck> {
    const isUser = /^\d{10}$/.test(taxId) && Number(taxId[9]) % 2 === 0;
    return { isUser, alias: isUser ? `urn:mail:defaultpk@${taxId}.test` : null };
  }
}
