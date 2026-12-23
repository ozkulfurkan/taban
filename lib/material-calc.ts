// Hammaddeci maliyet hesaplayıcısı (saf): kg maliyeti ve vade farkı.
// Vade farkı basit faizdir: çarpan = 1 + aylık oran × ay (%4 × 6 ay → 1,24).

export type CalcItem = { qty: number; currency: string; unitPriceExVat: number };

export function rowCostTL(qty: number, price: number, currency: string, kurUsd: number, kurEur: number) {
  const m = currency === 'USD' ? kurUsd : currency === 'EUR' ? kurEur : 1;
  return qty * price * m;
}

/** Vade farkı çarpanı: 1 + (aylık % / 100) × ay. Geçersiz ya da negatif girişte 1 */
export function vadeCarpani(oranYuzde: number | null | undefined, ay: number | null | undefined): number {
  const o = Number(oranYuzde), a = Number(ay);
  if (!Number.isFinite(o) || !Number.isFinite(a) || o <= 0 || a <= 0) return 1;
  return Math.round((1 + (o / 100) * a) * 1e6) / 1e6;
}

export function calcResults(
  items: CalcItem[], kurUsd: number, kurEur: number, kdvRate: number, laborPerKg: number, laborCur: string,
  vadeOrani = 0, vadeAy = 0,
) {
  const totalWeight = items.reduce((s, i) => s + (i.qty || 0), 0);
  const matCostExVat = items.reduce((s, i) => s + rowCostTL(i.qty || 0, i.unitPriceExVat || 0, i.currency, kurUsd, kurEur), 0);
  const kdvAmount = matCostExVat * (kdvRate || 0);
  const matCostInVat = matCostExVat + kdvAmount;
  const laborMult = laborCur === 'USD' ? kurUsd : laborCur === 'EUR' ? kurEur : 1;
  const laborTL = (laborPerKg || 0) * totalWeight * laborMult;
  const perKgTL = totalWeight > 0 ? (matCostInVat + laborTL) / totalWeight : 0;
  const perKgUSD = kurUsd > 0 ? perKgTL / kurUsd : 0;
  const carpan = vadeCarpani(vadeOrani, vadeAy);
  return {
    totalWeight, matCostExVat, kdvAmount, matCostInVat, laborTL, perKgTL, perKgUSD,
    vadeCarpani: carpan, vadeli: carpan !== 1, vadeliPerKgTL: perKgTL * carpan, vadeliPerKgUSD: perKgUSD * carpan,
  };
}

/** Kayıtlı hesaplamadan sonuç (liste sayfası) */
export function calcSaved(c: any) {
  return calcResults(c.items || [], c.kurUsd, c.kurEur, c.kdvRate, c.laborPerKg, c.laborCur, c.vadeOrani, c.vadeAy);
}

/** API: vade alanlarını doğrular. Gönderilmeyen alan undefined döner (PUT'ta eski değer korunur) */
export function parseVade(body: any): { ok: true; vadeOrani?: number; vadeAy?: number } | { ok: false; error: string } {
  const out: { ok: true; vadeOrani?: number; vadeAy?: number } = { ok: true };
  if (body?.vadeOrani !== undefined && body.vadeOrani !== null && body.vadeOrani !== '') {
    const o = typeof body.vadeOrani === 'number' ? body.vadeOrani : parseFloat(String(body.vadeOrani).replace(',', '.'));
    if (!Number.isFinite(o) || o < 0 || o > 100) return { ok: false, error: 'Aylık vade farkı 0 ile 100 arasında olmalı' };
    out.vadeOrani = Math.round(o * 10000) / 10000;
  } else if (body?.vadeOrani === null || body?.vadeOrani === '') out.vadeOrani = 0;
  if (body?.vadeAy !== undefined && body.vadeAy !== null && body.vadeAy !== '') {
    const a = Number(body.vadeAy);
    if (!Number.isInteger(a) || a < 0 || a > 60) return { ok: false, error: 'Vade 0 ile 60 ay arasında tam sayı olmalı' };
    out.vadeAy = a;
  } else if (body?.vadeAy === null || body?.vadeAy === '') out.vadeAy = 0;
  return out;
}

/** Adı boş ama miktarı ya da fiyatı girilmiş ilk satır (1'den başlar). Sunucu adsız satırı kaydetmez; maliyet sessizce değişmesin */
export function unnamedItem(items: { name: string; qty: number; unitPriceExVat: number }[]): number | null {
  const i = items.findIndex(x => !x.name.trim() && (x.qty > 0 || x.unitPriceExVat > 0));
  return i === -1 ? null : i + 1;
}
