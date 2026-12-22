import { convertAmount, type Rates } from '@shared/fx';
import { round2 } from '@shared/money';

// Mobil çek portföyü kuralları. Sunucu (/api/cek/bulk) aynı durum kurallarını uygular;
// burada yalnızca uygun olmayan işlemi baştan göstermemek için kullanılır.

export type Cek = {
  id: string;
  borclu: string;
  /** Çekin asıl sahibi (keşideci); borçlu çeki getiren cari olabilir */
  cekSahibi?: string | null;
  /** Faturalı çek: makbuz kesilmesi takip edilir */
  faturali?: boolean;
  makbuzKesildi?: boolean;
  makbuzAt?: string | null;
  /** Kur takipli çek: döviz ve alındığı günkü kur */
  kurTakip?: boolean;
  kurDoviz?: string | null;
  kurAlisKuru?: number | null;
  bankasi?: string | null;
  seriNo?: string | null;
  tutar: number;
  currency: string;
  vadesi: string;
  islemTarihi?: string;
  durum: string;
  islem?: string | null;
  aciklama?: string | null;
  customerAmount?: number | null;
  customer?: { id: string; name: string } | null;
  supplier?: { id: string; name: string } | null;
  bankAccount?: { id: string; name: string; currency: string } | null;
};

export type BulkAction = 'bank' | 'supplier' | 'collect';

export const DURUM_LABEL: Record<string, string> = {
  PORTFOY: 'Portföyde',
  BANKAYA_VERILDI: 'Bankada',
  TEDARIKCI_VERILDI: 'Tedarikçide',
  ODENDI: 'Ödendi',
  KARSILIKSIZ: 'Karşılıksız',
  KARSILIKS: 'Karşılıksız',
  IPTAL: 'İptal',
  IADE: 'İade edildi',
};

/** Seçili çeklere uygulanabilecek işlemler (sunucudaki ALLOWED_FROM ile aynı) */
export function availableActions(cekler: Pick<Cek, 'durum'>[]): Record<BulkAction, boolean> {
  const any = cekler.length > 0;
  const allPortfoy = any && cekler.every(c => c.durum === 'PORTFOY');
  const collectable = any && cekler.every(c => c.durum === 'PORTFOY' || c.durum === 'BANKAYA_VERILDI');
  return { bank: allPortfoy, supplier: allPortfoy, collect: collectable };
}

/** Tahsilde kullanılacak hesabın dövizi: seçili çeklerin hepsi aynı dövizde olmalı */
export function singleCurrency(cekler: Pick<Cek, 'currency'>[]): string | null {
  const set = new Set(cekler.map(c => c.currency || 'TRY'));
  return set.size === 1 ? Array.from(set)[0] : null;
}

/** Tedarikçiye verirken çeklerin tedarikçi dövizindeki önerilen karşılığı (TCMB kuru) */
export function suggestedSupplierAmounts(cekler: Pick<Cek, 'id' | 'tutar' | 'currency'>[], supplierCurrency: string, rates: Rates) {
  const out: Record<string, number | null> = {};
  for (const c of cekler) {
    out[c.id] = (c.currency || 'TRY') === supplierCurrency
      ? round2(c.tutar)
      : (() => { const v = convertAmount(c.tutar, c.currency || 'TRY', supplierCurrency, rates); return v == null ? null : round2(v); })();
  }
  return out;
}

/** /api/cek/bulk gövdesi */
export function bulkBody(action: BulkAction, ids: string[], opts: {
  accountId?: string | null; supplierId?: string | null; date?: string; note?: string; amounts?: Record<string, number>;
}) {
  const base = { action, ids, date: opts.date, note: opts.note?.trim() || undefined };
  if (action === 'supplier') {
    return { ...base, supplierId: opts.supplierId, items: ids.map(id => ({ id, amount: opts.amounts?.[id] })) };
  }
  return { ...base, accountId: opts.accountId };
}

/** Cari ekranı Ödemeler sekmesi: para ödemeleri ve müşteriden alınan çekler, yeniden eskiye tek liste */
export type PartyPaymentInput = { id: string; date: string; amount: number; method?: string | null; notes?: string | null; currency?: string | null };
export type PartyCekInput = {
  id: string; islemTarihi: string; vadesi: string; tutar: number; currency: string;
  customerAmount?: number | null; customerCurrency?: string | null; seriNo?: string | null; bankasi?: string | null; durum: string;
};
export type PartyPaymentRow = { id: string; kind: 'payment' | 'cek'; date: string; title: string; subtitle: string; amount: number; currency: string; note?: string };

export function partyPaymentRows(payments: PartyPaymentInput[], cekler: PartyCekInput[], partyCurrency: string,
  fmtDate: (d: string) => string): PartyPaymentRow[] {
  const rows: PartyPaymentRow[] = [
    ...payments.map(p => ({
      id: p.id, kind: 'payment' as const, date: p.date, title: p.method || 'Ödeme',
      subtitle: [fmtDate(p.date), p.notes].filter(Boolean).join(' · '),
      amount: p.amount, currency: p.currency || partyCurrency,
    })),
    ...cekler.map(c => {
      // Bakiyeye işlenen tutar: çapraz dövizde müşteri dövizindeki karşılık (sunucudaki customerBalance ile aynı)
      const cross = c.customerAmount != null && !!c.customerCurrency && c.customerCurrency !== c.currency;
      return {
        id: `cek-${c.id}`, kind: 'cek' as const, date: c.islemTarihi,
        title: ['Çek', c.bankasi].filter(Boolean).join(' · '),
        subtitle: [fmtDate(c.islemTarihi), `Vade ${fmtDate(c.vadesi)}`, c.seriNo ? `No ${c.seriNo}` : '', DURUM_LABEL[c.durum] ?? c.durum].filter(Boolean).join(' · '),
        amount: cross ? c.customerAmount! : c.tutar,
        currency: cross ? c.customerCurrency! : c.currency,
        note: cross ? `${round2(c.tutar)} ${c.currency}` : undefined,
      };
    }),
  ];
  return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
