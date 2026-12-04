// Numune takibi: veritabanına dokunmayan kurallar (girdi doğrulama, durum geçişleri, rapor hesabı).
// Taban üreticisinde kalem çift + numara dağılımıyla, hammaddecide kg (ondalık) ile girilir.
import { parseAmount, round2 } from './money';

export const SAMPLE_STATUSES = ['REQUESTED', 'PREPARING', 'SENT', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED'] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

export const SAMPLE_STATUS_LABEL: Record<SampleStatus, string> = {
  REQUESTED: 'Bekliyor',
  PREPARING: 'Hazırlanıyor',
  SENT: 'Müşteride',
  APPROVED: 'Beğenildi',
  REJECTED: 'Beğenilmedi',
  ORDERED: 'Siparişe döndü',
  CANCELLED: 'İptal',
};

/** Liste filtreleri: tek tek durumlar ya da gruplar */
export const SAMPLE_STATUS_GROUPS: Record<string, SampleStatus[]> = {
  bekleyen: ['REQUESTED', 'PREPARING'],
  musteride: ['SENT'],
  sonuclanan: ['APPROVED', 'REJECTED', 'ORDERED'],
};

export type SampleAction = 'prepare' | 'send' | 'approve' | 'reject' | 'return' | 'cancel' | 'order' | 'reopen';

/** Hangi durumdan hangi işlem yapılabilir; sonuç durumu (return durumu değiştirmez) */
const TRANSITIONS: Record<SampleAction, { from: SampleStatus[]; to: SampleStatus | null }> = {
  prepare: { from: ['REQUESTED'], to: 'PREPARING' },
  send: { from: ['REQUESTED', 'PREPARING'], to: 'SENT' },
  approve: { from: ['SENT', 'REJECTED'], to: 'APPROVED' },
  reject: { from: ['SENT', 'APPROVED'], to: 'REJECTED' },
  return: { from: ['SENT', 'APPROVED', 'REJECTED', 'ORDERED'], to: null },
  cancel: { from: ['REQUESTED', 'PREPARING', 'SENT'], to: 'CANCELLED' },
  order: { from: ['REQUESTED', 'PREPARING', 'SENT', 'APPROVED', 'REJECTED'], to: 'ORDERED' },
  reopen: { from: ['CANCELLED'], to: 'REQUESTED' },
};

export function transition(
  s: { status: string; charged: boolean; stockDeducted: boolean; returnedAt?: Date | string | null },
  action: SampleAction,
): { ok: true; to: SampleStatus | null } | { ok: false; error: string } {
  const t = TRANSITIONS[action];
  if (!t) return { ok: false, error: 'Geçersiz işlem' };
  if (!t.from.includes(s.status as SampleStatus)) {
    return { ok: false, error: `"${SAMPLE_STATUS_LABEL[s.status as SampleStatus] ?? s.status}" durumundaki numunede bu işlem yapılamaz` };
  }
  if (action === 'return') {
    if (s.charged) return { ok: false, error: 'Ücretli numune satış faturasıyla gönderildi; geri dönüş için iade faturası kesin' };
    if (s.returnedAt) return { ok: false, error: 'Numune zaten geri geldi olarak işaretli' };
  }
  if (action === 'cancel' && s.charged && s.status === 'SENT') {
    return { ok: false, error: 'Ücretli numunenin satış faturası var; önce faturayı iptal edin ya da iade faturası kesin' };
  }
  return { ok: true, to: t.to };
}

/** Kalem ve alıcı bilgisi düzenlenebilir mi (gönderildikten sonra yalnız kargo, not, geri bildirim değişir) */
export const editableItems = (status: string) => status === 'REQUESTED' || status === 'PREPARING';

export type SampleItemInput = {
  productId: string | null; description: string; color: string | null;
  sizes: Record<string, number> | null; quantity: number; unit: string; unitPrice: number | null; unitCost: number | null;
};

const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseAmount(v);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Kalemleri doğrular. Taban üreticisinde numara dağılımı verilirse miktar onun toplamıdır (tam sayı çift);
 * hammaddecide miktar kg'dır ve ondalık olabilir (en fazla 3 hane).
 */
export function validateSampleItems(raw: unknown, material: boolean): { ok: true; items: SampleItemInput[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'En az bir numune kalemi girin' };
  if (raw.length > 50) return { ok: false, error: 'Bir numunede en fazla 50 kalem olabilir' };
  const items: SampleItemInput[] = [];
  for (const [n, r] of raw.map((x, i) => [i + 1, x as any] as const)) {
    // Ürün seçildiyse açıklama boş olabilir (sunucu ürün adını yazar)
    const description = str(r?.description) ?? str(r?.name) ?? '';
    if (!description && !str(r?.productId, 64)) return { ok: false, error: `${n}. kalem: ürün seçin ya da açıklama yazın` };
    let sizes: Record<string, number> | null = null;
    if (!material && r?.sizes && typeof r.sizes === 'object' && !Array.isArray(r.sizes)) {
      const out: Record<string, number> = {};
      for (const [size, v] of Object.entries(r.sizes as Record<string, unknown>)) {
        const q = num(v);
        if (q === null || q === 0) continue;
        if (Number.isNaN(q) || !Number.isInteger(q) || q < 0) return { ok: false, error: `${n}. kalem ${size} numara: adet tam sayı olmalı` };
        out[String(size).slice(0, 10)] = q;
      }
      if (Object.keys(out).length) sizes = out;
    }
    // Numara dağılımı varsa miktar onun toplamıdır; yoksa girilen miktar (çift ya da kg)
    let quantity = sizes ? Object.values(sizes).reduce((s, q) => s + q, 0) : (num(r?.quantity) ?? NaN);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, error: `${n}. kalem: ${material ? 'kg girin' : 'adet (çift) girin'}` };
    }
    if (material) quantity = Math.round(quantity * 1000) / 1000;
    else if (!Number.isInteger(quantity)) return { ok: false, error: `${n}. kalem: çift sayısı tam sayı olmalı` };
    if (quantity > 1e6) return { ok: false, error: `${n}. kalem: miktar çok büyük` };
    const unitPrice = num(r?.unitPrice);
    const unitCost = num(r?.unitCost);
    if (Number.isNaN(unitPrice) || (unitPrice !== null && unitPrice < 0)) return { ok: false, error: `${n}. kalem: fiyat geçersiz` };
    if (Number.isNaN(unitCost) || (unitCost !== null && unitCost < 0)) return { ok: false, error: `${n}. kalem: maliyet geçersiz` };
    items.push({
      productId: str(r?.productId, 64),
      description,
      color: material ? null : str(r?.color, 60),
      sizes,
      quantity,
      unit: material ? 'kg' : (str(r?.unit, 20) ?? 'çift'),
      unitPrice: unitPrice === null ? null : round2(unitPrice),
      unitCost: unitCost === null ? null : round2(unitCost),
    });
  }
  return { ok: true, items };
}

/** Alıcı: kayıtlı müşteri ya da aday (en az ad) */
export function validateRecipient(body: any): { ok: true; customerId: string | null; prospectName: string | null; prospectPhone: string | null; prospectCity: string | null } | { ok: false; error: string } {
  const customerId = str(body?.customerId, 64);
  const prospectName = str(body?.prospectName, 120);
  if (!customerId && !prospectName) return { ok: false, error: 'Müşteri seçin ya da aday firma adını yazın' };
  return {
    ok: true,
    customerId,
    prospectName: customerId ? null : prospectName,
    prospectPhone: customerId ? null : str(body?.prospectPhone, 40),
    prospectCity: customerId ? null : str(body?.prospectCity, 60),
  };
}

const DAY = 86_400_000;
export const daysBetween = (a: Date | string, b: Date | string) => Math.max(0, Math.floor((new Date(b).getTime() - new Date(a).getTime()) / DAY));

/** İade tarihi geçmiş, geri gelmemiş numune */
export function isReturnOverdue(s: { returnExpected: boolean; dueBackAt: Date | string | null; returnedAt: Date | string | null; status: string }, now = new Date()) {
  return s.returnExpected && !s.returnedAt && !!s.dueBackAt && new Date(s.dueBackAt) < now && s.status !== 'CANCELLED';
}

export type ReportSample = {
  id: string; status: string; sentAt: Date | string | null; requestedAt: Date | string; customerId: string | null;
  customerName: string; converted: boolean; firstOrderAt: Date | string | null;
  items: Array<{ productId: string | null; description: string; quantity: number; unit: string; unitCost: number | null }>;
};

export type ReportRow = {
  key: string; label: string; sent: number; quantity: number; unit: string; cost: number;
  converted: number; rate: number; avgDaysToOrder: number | null; waiting: number;
};

/**
 * Rapor satırları: müşteri, ürün ya da ay bazında gönderilen numune, miktar, maliyet, siparişe dönüş oranı.
 * Oran gönderilmiş (iptal ve bekleyen hariç) numuneler üzerinden hesaplanır.
 */
export function sampleReport(samples: ReportSample[], groupBy: 'customer' | 'product' | 'month'): ReportRow[] {
  const rows = new Map<string, ReportRow & { _days: number[] }>();
  const row = (key: string, label: string, unit: string) => {
    let r = rows.get(key);
    if (!r) { r = { key, label, sent: 0, quantity: 0, unit, cost: 0, converted: 0, rate: 0, avgDaysToOrder: null, waiting: 0, _days: [] }; rows.set(key, r); }
    return r;
  };
  for (const s of samples) {
    if (s.status === 'CANCELLED') continue;
    const sent = !!s.sentAt;
    const days = sent && s.converted && s.firstOrderAt ? daysBetween(s.sentAt!, s.firstOrderAt) : null;
    const targets: Array<{ key: string; label: string; unit: string; qty: number; cost: number }> = [];
    if (groupBy === 'product') {
      // Aynı numunede aynı ürün iki kez geçse de numune bir kez sayılır
      const seen = new Map<string, { key: string; label: string; unit: string; qty: number; cost: number }>();
      for (const it of s.items) {
        const key = it.productId ?? `d:${it.description}`;
        const t = seen.get(key) ?? { key, label: it.description, unit: it.unit, qty: 0, cost: 0 };
        t.qty += it.quantity; t.cost += (it.unitCost ?? 0) * it.quantity;
        seen.set(key, t);
      }
      targets.push(...Array.from(seen.values()));
    } else {
      const qty = s.items.reduce((a, it) => a + it.quantity, 0);
      const cost = s.items.reduce((a, it) => a + (it.unitCost ?? 0) * it.quantity, 0);
      const unit = s.items[0]?.unit ?? '';
      if (groupBy === 'customer') targets.push({ key: s.customerId ?? `p:${s.customerName}`, label: s.customerName, unit, qty, cost });
      else {
        const d = new Date(s.sentAt ?? s.requestedAt);
        const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit' }).format(d);
        targets.push({ key, label: key, unit, qty, cost });
      }
    }
    for (const t of targets) {
      const r = row(t.key, t.label, t.unit);
      if (!sent) { r.waiting += 1; continue; }
      r.sent += 1;
      r.quantity += t.qty;
      r.cost += t.cost;
      if (s.converted) { r.converted += 1; if (days !== null) r._days.push(days); }
    }
  }
  return Array.from(rows.values())
    .map(({ _days, ...r }) => ({
      ...r,
      quantity: Math.round(r.quantity * 1000) / 1000,
      cost: round2(r.cost),
      rate: r.sent ? Math.round((r.converted / r.sent) * 1000) / 10 : 0,
      avgDaysToOrder: _days.length ? Math.round(_days.reduce((a, b) => a + b, 0) / _days.length) : null,
    }))
    .sort((a, b) => (groupBy === 'month' ? b.key.localeCompare(a.key) : b.sent - a.sent || b.waiting - a.waiting || a.label.localeCompare(b.label, 'tr')));
}
