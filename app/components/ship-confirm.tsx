'use client';

// G-27 B-4: sevkiyat kaydedilmeden önce sade özet. "Kime, hangi numaradan kaç çift, toplam, cari" tek bakışta okunur.
import { compareSizes } from '@/lib/sizes';
import { Truck, AlertTriangle, Loader2 } from '@/app/components/icons';
import { formatQty } from '@/lib/order-units';

export type ConfirmLine = { name: string; color?: string | null; sizes?: Record<string, number> | null; qty: number; unit: string };

const money = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sortSizes = (s: Record<string, number>) => Object.entries(s).filter(([, v]) => v > 0).sort(([a], [b]) => compareSizes(a, b));

/** Birim başına toplam: "40 çift + 12,5 kg" */
export function confirmTotal(lines: ConfirmLine[]) {
  const by: Record<string, number> = {};
  for (const l of lines) by[l.unit] = Math.round(((by[l.unit] ?? 0) + l.qty) * 1000) / 1000;
  return Object.entries(by).map(([u, q]) => formatQty(q, u)).join(' + ');
}

export function ShipConfirm({ customer, lines, amount, post, leftAfter, busy, onBack, onConfirm, confirmLabel = 'Evet, gönder' }: {
  customer: string; lines: ConfirmLine[];
  /** Cariye işlenecek tutar (KDV dahil); fiyat yetkisi yoksa null */
  amount?: { total: number; currency: string; missingPrice?: boolean } | null;
  /** true: cariye işlenecek, false: işlenmeyecek, null: soru yok (düzenleme / yetki yok) */
  post?: boolean | null;
  /** Bu sevkiyattan sonra siparişte kalan (aynı birim varsayılır); null = gösterme */
  leftAfter?: { qty: number; unit: string } | null;
  busy?: boolean; onBack: () => void; onConfirm: () => void; confirmLabel?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/45" onClick={busy ? undefined : onBack} />
      <div role="dialog" aria-modal="true" aria-labelledby="ship-confirm-title" data-testid="ship-confirm"
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-auto p-6 space-y-4 border border-ink-200/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center flex-shrink-0"><Truck className="w-5 h-5 text-emerald-700" /></div>
          <div>
            <h3 id="ship-confirm-title" className="font-display text-xl font-semibold text-ink-900">Gönderilsin mi?</h3>
            <p className="text-ink-600"><b className="text-ink-900">{customer}</b> müşterisine gönderiliyor:</p>
          </div>
        </div>
        <ul className="space-y-2" data-testid="ship-confirm-lines">
          {lines.map((l, i) => (
            <li key={i} className="rounded-xl border border-ink-200 px-3 py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-ink-800 min-w-0">{l.name}{l.color ? <span className="font-normal text-ink-500"> · {l.color}</span> : null}</span>
                <span className="font-bold text-ink-900 whitespace-nowrap">{formatQty(l.qty, l.unit)}</span>
              </div>
              {l.sizes && sortSizes(l.sizes).length > 0 && (
                <p className="mt-1 text-sm text-ink-600">{sortSizes(l.sizes).map(([k, v]) => <span key={k} className="inline-block mr-3 whitespace-nowrap">{k} no: <b>{v}</b></span>)}</p>
              )}
            </li>
          ))}
        </ul>
        <p className="text-2xl font-bold text-ink-900" data-testid="ship-confirm-total">Toplam {confirmTotal(lines)}</p>
        {post === true && amount && (
          <p className="rounded-lg bg-emerald-50 text-emerald-800 px-3 py-2 text-sm">Müşterinin carisine <b>{money(amount.total)} {amount.currency}</b> işlenecek (KDV dahil).
            {amount.missingPrice && <span className="block text-amber-800">Fiyatı boş kalem var: fiş &quot;Fiyat bekliyor&quot; olarak kaydedilir.</span>}</p>
        )}
        {post === false && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 text-amber-900 px-3 py-2 text-sm" data-testid="ship-confirm-nopost">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> Cariye <b>işlenmeyecek</b>; müşterinin borcuna eklenmez.</p>
        )}
        {leftAfter && (leftAfter.qty > 0
          ? <p className="text-sm text-amber-800" data-testid="ship-confirm-left">Bundan sonra siparişte <b>{formatQty(leftAfter.qty, leftAfter.unit)}</b> kalacak.</p>
          : <p className="text-sm text-emerald-700" data-testid="ship-confirm-left">Bu sevkiyatla sipariş tamamlanıyor.</p>)}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={onBack} disabled={busy} data-testid="ship-confirm-back"
            className="px-4 py-2.5 border border-ink-200 rounded-lg text-sm font-medium text-ink-700 hover:bg-ink-50">Geri, düzelteyim</button>
          <button type="button" onClick={onConfirm} disabled={busy} data-testid="ship-confirm-yes" autoFocus
            className="ml-auto inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-sm font-semibold">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
