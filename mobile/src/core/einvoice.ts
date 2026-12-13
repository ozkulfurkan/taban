// e-Belge (e-Fatura / e-Arşiv) ve gelen e-fatura yardımcıları. Etiketler web ile aynı
// (app/invoices/einvoice-card.tsx). Mobilde gelen faturalar yalnız görüntülenir; kaydetme web'de.

export type EDocStatus = 'QUEUED' | 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'ERROR' | 'CANCELLED' | 'PORTAL_DELETED';
export type EDoc = { id: string; kind: string; documentNo: string; status: EDocStatus | string; message: string | null; sentAt: string | null };
export type Tone = 'neutral' | 'danger' | 'warning' | 'success' | 'primary';

export const EDOC_KIND: Record<string, string> = { EFATURA: 'e-Fatura', EARSIV: 'e-Arşiv', EIRSALIYE: 'e-İrsaliye' };
export const EDOC_STATUS: Record<string, string> = {
  QUEUED: 'Gönderiliyor', DRAFT: 'Taslak', SENT: 'Gönderildi', ACCEPTED: 'Kabul edildi',
  REJECTED: 'Reddedildi', ERROR: 'Hata', CANCELLED: 'İptal edildi', PORTAL_DELETED: 'Portalda silindi',
};
const EDOC_TONE: Record<string, Tone> = {
  QUEUED: 'neutral', DRAFT: 'neutral', SENT: 'primary', ACCEPTED: 'success',
  REJECTED: 'danger', ERROR: 'danger', CANCELLED: 'warning', PORTAL_DELETED: 'neutral',
};
export const edocTone = (s: string): Tone => EDOC_TONE[s] ?? 'neutral';

/** Bu durumlardaki e-belge satışı kilitler: düzenlenemez, yalnız GİB onayıyla silinir (sunucu lib/einvoice/lock.ts) */
export const LOCKING_STATUSES = ['QUEUED', 'DRAFT', 'SENT', 'ACCEPTED'];
export const isLocked = (e: Pick<EDoc, 'status'> | null | undefined) => !!e && LOCKING_STATUSES.includes(e.status);
/** PDF yalnız entegratöre ulaşmış belgede vardır (web ile aynı: gönderiliyor / hata dışında) */
export const hasPdf = (e: Pick<EDoc, 'status'> | null | undefined) => !!e && !['QUEUED', 'ERROR'].includes(e.status);

export const GIB_DELETE_CONFIRM = {
  title: 'Bu faturayı GİB portal üzerinden sildiniz mi?',
  message: 'e-Belgesi gönderilmiş satış ancak belge GİB / entegratör portalında silindiyse silinmelidir.\n\nEvet derseniz satış, stok ve cari hareketleriyle birlikte silinir; e-belge kaydı "Portalda silindi" olarak geçmişte kalır.',
  yes: 'Evet, sildim',
};

/** e-İrsaliyesi gönderilmiş sevk fişini silme onayı (web app/sevkiyat/edespatch-card.tsx ile aynı) */
export const GIB_DESPATCH_DELETE_CONFIRM = {
  title: 'İrsaliyeyi GİB portalında sildiniz mi?',
  message: 'Bu sevk fişinin e-İrsaliyesi gönderildi.\n\nİrsaliyeyi GİB / entegratör portalında sildiniz mi? Evet derseniz fiş silinir; e-İrsaliye kaydı "Portalda silindi" olarak geçmişte kalır.',
  yes: 'Evet, sildim',
};

// ── Gelen e-faturalar ─────────────────────────────────────────────

export type IncomingDoc = {
  id: string; documentNo: string; issueDate: string; senderTaxId: string | null; senderName: string | null;
  currency: string; payable: number; taxTotal: number; profile: string | null; typeCode: string | null;
  status: 'NEW' | 'LINKED' | 'IGNORED'; response: string | null;
  purchase: { id: string; invoiceNo: string | null; supplier: { id: string; name: string } | null } | null;
};
export type IncomingList = { docs: IncomingDoc[]; counts: Partial<Record<IncomingDoc['status'], number>>; configured: boolean; syncedAt: string | null; syncError: string | null };

export type IncomingTab = 'pending' | 'history';
export const INCOMING_TABS: { value: IncomingTab; label: string }[] = [
  { value: 'pending', label: 'Kaydedilmemiş' },
  { value: 'history', label: 'Geçmiş' },
];
export const INCOMING_WEB_NOTE = 'Faturaları alışa kaydetme, tedarikçi oluşturma ve kabul/red işlemleri web\'de yapılır: Alışlar → Gelen e-Faturalar.';

export const inTab = (d: Pick<IncomingDoc, 'status'>, tab: IncomingTab) => (tab === 'pending' ? d.status === 'NEW' : d.status !== 'NEW');

/** Kartta gösterilecek etiketler (sırayla) */
export function incomingBadges(d: Pick<IncomingDoc, 'status' | 'profile' | 'response' | 'typeCode'>): { label: string; tone: Tone }[] {
  const out: { label: string; tone: Tone }[] = [];
  if (d.status === 'LINKED') out.push({ label: 'Alışa kaydedildi', tone: 'success' });
  if (d.status === 'IGNORED') out.push({ label: 'Yok sayıldı', tone: 'neutral' });
  if (d.typeCode === 'IADE') out.push({ label: 'İade', tone: 'warning' });
  if (d.profile === 'TICARIFATURA') {
    if (d.response === 'ACCEPTED') out.push({ label: 'Kabul edildi', tone: 'success' });
    else if (d.response === 'REJECTED') out.push({ label: 'Reddedildi', tone: 'danger' });
    else if (d.status !== 'IGNORED') out.push({ label: 'Yanıt bekliyor', tone: 'warning' });
  }
  return out;
}

/** Ana sayfa rozeti: kaydedilmemiş fatura sayısı */
export const pendingCount = (l: Pick<IncomingList, 'counts'> | null | undefined) => l?.counts?.NEW ?? 0;
