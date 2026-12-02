'use client';

// Hammadde fiyatı kendi para biriminde (TRY/USD/EUR) kayıtlıdır; maliyet hesaplaması kullanıcının para biriminde yapılır.
// Çeviri firmanın kayıtlı kurlarıyla (Ayarlar) yapılır; sunucu da kaydederken aynı çeviriyi uygular (lib/dispatch-prices).
import { useEffect, useState } from 'react';
import { convertCurrency } from '@/lib/currency-convert';

const SYMBOL: Record<string, string> = { TRY: 'TL', USD: '$', EUR: '€' };

export function useMaterialPrice(currency: string) {
  const [rates, setRates] = useState<{ usdToTry: number; eurToTry: number } | null>(null);
  useEffect(() => {
    fetch('/api/company').then(r => r.json()).then(d => {
      if (d && !d.error) setRates({ usdToTry: Number(d.usdToTry) || 1, eurToTry: Number(d.eurToTry) || 1 });
    }).catch(() => {});
  }, []);

  /** Hammaddenin kg fiyatı, hesaplamanın para biriminde */
  const priceOf = (m: { pricePerKg?: number | null; currency?: string | null } | undefined) => {
    if (!m) return 0;
    const raw = Number(m.pricePerKg) || 0;
    const from = m.currency || 'USD';
    if (from === currency || !rates) return raw;
    const v = convertCurrency(raw, from, currency, rates);
    return Number.isFinite(v) ? v : raw;
  };

  /** Seçim listesi metni: "TPR (50,00 TL/kg ≈ $1,25)" */
  const labelOf = (m: { name: string; pricePerKg?: number | null; currency?: string | null }, fmt: (n: number) => string) => {
    const from = m.currency || 'USD';
    const own = `${(Number(m.pricePerKg) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${SYMBOL[from] ?? from}/kg`;
    return from === currency ? `${m.name} (${own})` : `${m.name} (${own} ≈ ${fmt(priceOf(m))}/kg)`;
  };

  return { priceOf, labelOf, ratesLoaded: !!rates };
}
