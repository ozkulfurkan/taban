import NumberInput from '@/app/components/number-input';
import { vadeCarpani } from '@/lib/material-calc';

const fmtC = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const fmt2 = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt4 = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const input = 'w-full border border-ink-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-brand-600 outline-none';

/** Genel Ayarlar: aylık vade farkı (%) ve vade (ay) */
export function VadeFields({ oran, ay, onOran, onAy }: { oran: number; ay: number; onOran: (v: number) => void; onAy: (v: number) => void }) {
  const c = vadeCarpani(oran, ay);
  return (
    <div className="sm:col-span-2 grid grid-cols-2 gap-4 rounded-lg bg-ink-50/60 border border-ink-100 p-3">
      <div>
        <label htmlFor="vade-oran" className="block text-xs font-medium text-ink-600 mb-1">Aylık vade farkı (%)</label>
        <NumberInput id="vade-oran" min="0" max="100" step="0.01" decimals={2} value={oran} onValueChange={onOran}
          placeholder="0" data-testid="vade-oran" className={input} />
      </div>
      <div>
        <label htmlFor="vade-ay" className="block text-xs font-medium text-ink-600 mb-1">Vade (ay)</label>
        <NumberInput id="vade-ay" min="0" max="60" step="1" decimals={0} value={ay} onValueChange={v => onAy(Math.max(0, Math.min(60, Math.round(v || 0))))}
          placeholder="0" data-testid="vade-ay" className={input} />
      </div>
      <p className="col-span-2 text-xs text-ink-500" data-testid="vade-carpan">
        {c !== 1 ? <>Çarpan: <b className="text-ink-700">{fmtC(c)}</b> (%{fmtC(oran)} × {ay} ay) · kg maliyeti bu çarpanla artar</>
          : 'Vadeli fiyat için aylık oranı ve ay sayısını girin (ör. %4 × 6 ay = 1,24).'}
      </p>
    </div>
  );
}

/** Sonuçlar: vadeli kg maliyeti */
export function VadeResult({ r, ay }: { r: { vadeli: boolean; vadeCarpani: number; vadeliPerKgTL: number; vadeliPerKgUSD: number }; ay: number }) {
  if (!r.vadeli) return null;
  return (
    <div className="border-t border-white/20 pt-3 space-y-2" data-testid="vade-result">
      <p className="text-xs opacity-80">{ay} ay vadeli · × {fmtC(r.vadeCarpani)}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white/25 rounded-xl p-4 text-center">
          <p className="text-xs opacity-75 mb-1">Vadeli kg Maliyeti (TL)</p>
          <p className="text-2xl font-bold">{fmt2(r.vadeliPerKgTL)} ₺</p>
        </div>
        <div className="bg-white/25 rounded-xl p-4 text-center">
          <p className="text-xs opacity-75 mb-1">Vadeli kg Maliyeti (USD)</p>
          <p className="text-2xl font-bold" data-testid="vade-usd">{fmt4(r.vadeliPerKgUSD)} $</p>
        </div>
      </div>
    </div>
  );
}
