// Numune takibi (mobil): durum etiketleri ve renkleri, miktar yazımı, form gövdesi.
// Durum geçiş kuralları web ile ortak (@shared/sample-rules); sunucu aynı kuralı uygular.
import { SAMPLE_STATUS_LABEL, transition, type SampleAction, type SampleStatus } from '@shared/sample-rules';
import { parseAmountInput } from './amount';

export { SAMPLE_STATUS_LABEL, transition, type SampleAction, type SampleStatus };

export type SampleRow = {
  id: string; no: string; status: SampleStatus; requestedAt: string; sentAt: string | null; dueBackAt: string | null; returnedAt: string | null;
  returnExpected: boolean; charged: boolean; feedback: string | null;
  customer: { id: string; name: string } | null; prospectName: string | null; recipient: string;
  items: { productId: string | null; description: string; color: string | null; quantity: number; unit: string; sizes: Record<string, number> | null }[];
  quantity: number; unit: string; overdue: boolean; order: { id: string; orderNo: string } | null;
};
export type SampleCounts = { waiting: number; atCustomer: number; overdue: number; orderedThisMonth: number };

/** Liste sekmeleri: sunucudaki durum grupları */
export const SAMPLE_TABS = [
  { key: 'bekleyen', label: 'Bekleyen' },
  { key: 'musteride', label: 'Müşteride' },
  { key: 'sonuclanan', label: 'Sonuçlanan' },
  { key: 'iade-gecikti', label: 'İadesi geciken' },
  { key: 'all', label: 'Tümü' },
] as const;
export type SampleTab = (typeof SAMPLE_TABS)[number]['key'];

export function sampleTone(status: string): 'neutral' | 'danger' | 'warning' | 'success' | 'primary' {
  if (status === 'REQUESTED' || status === 'PREPARING') return 'warning';
  if (status === 'SENT') return 'primary';
  if (status === 'APPROVED' || status === 'ORDERED') return 'success';
  if (status === 'REJECTED') return 'danger';
  return 'neutral';
}

export const statusLabel = (s: string) => SAMPLE_STATUS_LABEL[s as SampleStatus] ?? s;

/** Miktar: "3 çift", "2,5 kg" */
export const sampleQty = (n: number, unit: string) =>
  `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(Math.round(n * 1000) / 1000)} ${unit || 'çift'}`;

/** Numara dağılımı: "38×2, 39×1" */
export const sizesText = (sizes: Record<string, number> | null | undefined) =>
  sizes ? Object.entries(sizes).map(([k, v]) => `${k}×${v}`).join(', ') : '';

/** Talepten (gönderildiyse gönderimden) bu yana gün; sonuçlanan numunede gösterilmez */
export function waitingDays(s: Pick<SampleRow, 'status' | 'sentAt' | 'requestedAt'>, now = new Date()) {
  if (!['REQUESTED', 'PREPARING', 'SENT'].includes(s.status)) return null;
  const from = new Date(s.sentAt ?? s.requestedAt).getTime();
  return Math.max(0, Math.floor((now.getTime() - from) / 86_400_000));
}

/** Detay ekranındaki düğmeler: sırasıyla, yalnız izin verilen işlemler */
const ACTIONS: { action: SampleAction; label: string }[] = [
  { action: 'prepare', label: 'Hazırlanıyor' },
  { action: 'send', label: 'Gönderildi' },
  { action: 'approve', label: 'Beğenildi' },
  { action: 'reject', label: 'Beğenilmedi' },
  { action: 'return', label: 'Geri geldi' },
  { action: 'cancel', label: 'İptal et' },
  { action: 'reopen', label: 'Yeniden aç' },
];
export function availableSampleActions(s: { status: string; charged: boolean; stockDeducted: boolean; returnedAt?: string | null }) {
  return ACTIONS.filter(a => transition(s, a.action).ok);
}

export type DraftLine = { productId: string | null; description: string; color: string; sizes: Record<string, string>; qty: string };

/** Kalem miktarı: numara dağılımı varsa toplamı, yoksa girilen miktar (kg ondalık) */
export function lineQty(l: DraftLine, material: boolean) {
  if (!material) {
    const s = Object.values(l.sizes).reduce((a, v) => a + (Number(v) || 0), 0);
    if (s > 0) return s;
  }
  return parseAmountInput(l.qty);
}

/** Yeni numune gövdesi (POST /api/samples) */
export function sampleBody(p: {
  customerId: string | null; prospectName: string; prospectPhone: string; material: boolean; lines: DraftLine[];
  deductStock: boolean; charged: boolean; returnExpected: boolean; dueBackAt: string | null; notes: string; sendNow: boolean;
}) {
  return {
    customerId: p.customerId,
    prospectName: p.customerId ? null : p.prospectName.trim(),
    prospectPhone: p.customerId ? null : p.prospectPhone.trim() || null,
    deductStock: p.deductStock, charged: p.customerId ? p.charged : false,
    returnExpected: p.returnExpected, dueBackAt: p.returnExpected ? p.dueBackAt : null,
    notes: p.notes.trim() || null, sendNow: p.sendNow,
    items: p.lines.map(l => {
      const sizes = p.material ? null : Object.fromEntries(Object.entries(l.sizes).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)]));
      const hasSizes = !!sizes && Object.keys(sizes).length > 0;
      return {
        productId: l.productId, description: l.description.trim(), color: p.material ? null : l.color.trim() || null,
        sizes: hasSizes ? sizes : null, quantity: hasSizes ? undefined : parseAmountInput(l.qty),
      };
    }),
  };
}
