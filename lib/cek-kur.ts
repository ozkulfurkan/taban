// Kur takipli çek: TL çekin değeri bir dövize (USD/EUR) bağlı izlenir.
// Alındığı günkü kur saklanır; bugünkü kurla karşılaştırılıp kur farkı gösterilir.

export const KUR_DOVIZLER = ['USD', 'EUR'] as const;
export type KurDoviz = (typeof KUR_DOVIZLER)[number];

export type KurTakipInput = { kurTakip: boolean; kurDoviz: KurDoviz | null; kurAlisKuru: number | null };

/**
 * İstek gövdesindeki kur takibi alanlarını doğrular.
 * - İşaret yoksa üç alan da temizlenir.
 * - İşaret varsa döviz USD/EUR olmalı; kur boş bırakılabilir (sunucu o günün kurunu doldurur), verilirse > 0.
 * - Dövizli çekte kur takibi yapılmaz (zaten dövizdir).
 */
export function parseKurTakip(body: any, cekCurrency: string): { ok: true; value: KurTakipInput } | { ok: false; error: string } {
  if (body?.kurTakip !== true) return { ok: true, value: { kurTakip: false, kurDoviz: null, kurAlisKuru: null } };
  if ((cekCurrency || 'TRY') !== 'TRY') return { ok: false, error: 'Kur takibi yalnız TL çeklerde yapılır' };
  const doviz = String(body.kurDoviz || '').toUpperCase();
  if (!(KUR_DOVIZLER as readonly string[]).includes(doviz)) return { ok: false, error: 'Kur takibi için döviz seçin (USD ya da EUR)' };
  const raw = body.kurAlisKuru;
  let kur: number | null = null;
  if (raw !== undefined && raw !== null && raw !== '') {
    kur = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(',', '.'));
    if (!Number.isFinite(kur) || kur <= 0 || kur > 100000) return { ok: false, error: 'Geçerli bir kur girin' };
    kur = Math.round(kur * 10000) / 10000;
  }
  return { ok: true, value: { kurTakip: true, kurDoviz: doviz as KurDoviz, kurAlisKuru: kur } };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Çekin döviz karşılığı (alış kuruyla) */
export function kurKarsiligi(tutar: number, alisKuru: number | null | undefined): number | null {
  if (!alisKuru || alisKuru <= 0) return null;
  return r2(tutar / alisKuru);
}

/**
 * Bugünkü kurla değer ve fark.
 * Örnek: 100.000 TL, alış kuru 40 → 2.500 USD; bugün 42 → 105.000 TL, fark +5.000 TL (%5).
 */
export function kurFarki(tutar: number, alisKuru: number | null | undefined, bugunKuru: number | null | undefined):
  { dovizTutar: number; bugunTl: number; farkTl: number; farkYuzde: number } | null {
  if (!alisKuru || alisKuru <= 0 || !bugunKuru || bugunKuru <= 0) return null;
  const dovizTutar = tutar / alisKuru;
  const bugunTl = dovizTutar * bugunKuru;
  return {
    dovizTutar: r2(dovizTutar),
    bugunTl: r2(bugunTl),
    farkTl: r2(bugunTl - tutar),
    farkYuzde: Math.round(((bugunKuru - alisKuru) / alisKuru) * 10000) / 100,
  };
}

/** Bugünkü kur seçimi: /api/exchange-rates cevabından ({ usd, eur }) */
export function todayRate(rates: { usd?: number | null; eur?: number | null } | null | undefined, doviz: string | null | undefined): number | null {
  if (!rates || !doviz) return null;
  const v = doviz === 'USD' ? rates.usd : doviz === 'EUR' ? rates.eur : null;
  return v && v > 0 ? v : null;
}
