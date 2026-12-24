'use client';
import { compareSizes, sizeWord, sizeWordTo } from '@/lib/sizes';
import { sizeAll, sizeBig, sizeCount, sizeTotal } from '@/lib/size-entry';

// Sevk edilen miktar tablosu: sipariş edilen / sevk edilen / fark (satıcı ve alıcı ekranları)
import DecimalInput from '@/app/components/decimal-input';
import { formatQty, unitDecimals } from '@/lib/order-units';
import { formatDiff, remainingLines, remainingSizes, shipDiff, shippedSizesSoFar, shippedSoFar, sizesText, type ShipLine, type ShippedLine } from '@/lib/shipment';

const diffClass = (ordered: number, shipped: number) => {
  const { diff } = shipDiff(ordered, shipped);
  return diff === 0 ? 'text-ink-400' : diff > 0 ? 'text-brand-700' : 'text-amber-600';
};

// Kısmi sevkiyat kaydında `ordered` sevkiyattan önceki kalandır; "Kalan" bu sevkiyattan SONRA kalan miktardır
const leftAfter = (i: ShippedLine) => Math.max(0, Math.round(((Number(i.ordered) || 0) - (Number(i.shipped) || 0)) * 1000) / 1000);

// partial: kısmi sevkiyat satırı — "Kalan" bu sevkiyattan sonra kalan miktar, fark gösterilmez (planlı eksik sevk uyarı değildir).
// t: portal çevirisi
export function ShippedTable({ items, testId, partial = false, t = s => s }: { items: ShippedLine[]; testId?: string; partial?: boolean; t?: (s: string) => string }) {
  const total = (k: 'ordered' | 'shipped') => items.reduce((s, i) => s + (Number(i[k]) || 0), 0);
  const sameUnit = new Set(items.map(i => i.unit)).size === 1;
  return (
    <div className="overflow-x-auto" data-testid={testId}>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-ink-400 uppercase">
          {partial
            ? <><th className="py-1.5">{t('Ürün')}</th><th className="text-right">{t('Sevk edilen')}</th><th className="text-right pl-3">{t('Kalan')}</th></>
            : <><th className="py-1.5">{t('Ürün')}</th><th className="text-right">{t('Sipariş')}</th><th className="text-right">{t('Sevk edilen')}</th><th className="text-right">{t('Fark')}</th></>}
        </tr></thead>
        <tbody className="divide-y divide-ink-100">
          {items.map(i => (
            <tr key={i.index}>
              <td className="py-2 text-ink-700">
                {[i.productCode, i.productName].filter(Boolean).join(' · ') || '—'}
                {sizesText(i.sentSizes) && <span className="block text-xs text-ink-400" data-testid="shipped-sizes">{t(sizeWord(i.unit) === 'numara' ? 'Numaralar' : 'Bedenler')}: {sizesText(i.sentSizes)}</span>}
              </td>
              {partial ? <>
                <td className="text-right font-semibold text-ink-800 whitespace-nowrap">{formatQty(i.shipped, i.unit)}</td>
                <td className="text-right text-ink-500 whitespace-nowrap pl-3" data-testid="shipment-left">{formatQty(leftAfter(i), i.unit)}</td>
              </> : <>
                <td className="text-right text-ink-500 whitespace-nowrap">{formatQty(i.ordered, i.unit)}</td>
                <td className="text-right font-semibold text-ink-800 whitespace-nowrap">{formatQty(i.shipped, i.unit)}</td>
              </>}
              {!partial && <td className={`text-right text-xs font-medium whitespace-nowrap ${diffClass(i.ordered, i.shipped)}`}>{formatDiff(i.ordered, i.shipped, i.unit) || t('tam')}</td>}
            </tr>
          ))}
          {items.length > 1 && sameUnit && (
            <tr className="font-semibold">
              <td className="py-2 text-ink-600">{t('Toplam')}</td>
              {partial ? <>
                <td className="text-right text-ink-800 whitespace-nowrap">{formatQty(total('shipped'), items[0].unit)}</td>
                <td className="text-right text-ink-500 whitespace-nowrap pl-3">{formatQty(items.reduce((a, i) => a + leftAfter(i), 0), items[0].unit)}</td>
              </> : <>
                <td className="text-right text-ink-500 whitespace-nowrap">{formatQty(total('ordered'), items[0].unit)}</td>
                <td className="text-right text-ink-800 whitespace-nowrap">{formatQty(total('shipped'), items[0].unit)}</td>
              </>}
              {!partial && <td className={`text-right text-xs whitespace-nowrap ${diffClass(total('ordered'), total('shipped'))}`}>{formatDiff(total('ordered'), total('shipped'), items[0].unit) || t('tam')}</td>}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Sevkiyat formunda kalem başına sevk edilen miktar girişi; boş bırakılırsa sipariş miktarı */
// remaining: kısmi sevkiyat formu — satırlardaki miktar siparişin kalanıdır; boş kalem kalanın tamamı, fark gösterilmez
// sizes: kalem başına numara bazında kalan (G-21); verilen çift kalemde numara numara giriş yapılır.
// sizeValue[index][numara]: girilen çift; boş kutu = o numara bu sevkiyatta gitmez (G-27 B-1)
export function ShipQtyInputs({ lines, value, onChange, remaining = false, sizes, sizeValue = {}, onSizeChange }: {
  lines: ShipLine[]; value: Record<number, string>; onChange: (v: Record<number, string>) => void; remaining?: boolean;
  sizes?: Record<number, Record<string, number> | null>;
  sizeValue?: Record<number, Record<string, string>>; onSizeChange?: (v: Record<number, Record<string, string>>) => void;
}) {
  return (
    <div className="space-y-2" data-testid="ship-qty">
      <p className="text-xs font-medium text-ink-500">Sevk edilen miktar</p>
      {lines.map(l => {
        const raw = value[l.index];
        const shipped = raw === undefined || raw === '' ? l.ordered : Number(raw);
        const diff = Number.isFinite(shipped) ? formatDiff(l.ordered, shipped, l.unit) : '';
        const rs = sizes?.[l.index];
        if (rs && onSizeChange) {
          const sv = sizeValue[l.index] ?? {};
          const sum = sizeTotal(rs, sv);
          return (
            <div key={l.index} className="rounded-lg border border-ink-100 p-2" data-testid={`ship-sizes-${l.index}`}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-ink-700 truncate">{[l.productCode, l.productName].filter(Boolean).join(' · ') || 'Ürün'}</span>
                <span className="text-xs text-ink-500 whitespace-nowrap">Bu sevkiyat: <strong data-testid={`ship-sizes-total-${l.index}`}>{formatQty(sum, l.unit)}</strong> / kalan {formatQty(l.ordered, l.unit)}</span>
              </div>
              <div className="mt-2"><SizeGrid unit={l.unit} sizes={rs} value={sv} onChange={v => onSizeChange({ ...sizeValue, [l.index]: v })} testPrefix={`ship-size-${l.index}`} /></div>
            </div>
          );
        }
        return (
          <div key={l.index} className="flex items-center gap-2 flex-wrap">
            <span className="flex-1 min-w-[140px] text-sm text-ink-700 truncate">{[l.productCode, l.productName].filter(Boolean).join(' · ') || 'Ürün'}</span>
            <span className="text-xs text-ink-400 whitespace-nowrap">{remaining ? 'Kalan' : 'Sipariş'} {formatQty(l.ordered, l.unit)}</span>
            <DecimalInput
              value={raw ?? ''}
              onChange={e => onChange({ ...value, [l.index]: e.target.value })}
              integer={!unitDecimals(l.unit)}
              placeholder={String(l.ordered).replace('.', ',')}
              data-testid={`ship-qty-${l.index}`}
              className="w-28 px-2 py-1.5 border border-ink-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            <span className="text-xs text-ink-500 w-8">{l.unit}</span>
            {!remaining && <span className={`text-xs font-medium w-28 text-right ${diffClass(l.ordered, Number.isFinite(shipped) ? shipped : l.ordered)}`}>{diff || ' '}</span>}
            {remaining && Number.isFinite(shipped) && shipped > l.ordered && <span className="text-xs font-semibold text-amber-700" data-testid={`ship-qty-extra-${l.index}`}>fazla +{formatQty(shipped - l.ordered, l.unit)}</span>}
          </div>
        );
      })}
      <p className="text-xs text-ink-400">{remaining
        ? `${sizes && Object.values(sizes).some(Boolean) ? `Gönderdiğiniz ${sizeWordTo(lines[0]?.unit)} adet yazın; boş kutu gönderilmez. ` : ''}${sizeWord(lines[0]?.unit) === 'numara' ? 'Numarasız' : 'Bedensiz'} kalemde boş kutu kalanın tamamıdır. Fatura sevk edilen miktarla oluşur.`
        : 'Boş bırakılan kalem sipariş miktarı kadar sevk edilmiş sayılır. Fatura sevk edilen miktarla oluşur.'}</p>
    </div>
  );
}

/**
 * Sipariş / sevk edilen / kalan (G-21): çift kalemde numara numara, diğerlerinde kalem toplamı.
 * Sipariş detayı ve müşteri portalı aynı tabloyu kullanır.
 */
// closed: sipariş kapandı ("Sevk Edildi"); kalan artık beklenmez, "Gönderilmeyecek" olarak gösterilir
export function SizeProgress({ lines, shipments, closed = false, t = s => s }: { lines: ShipLine[]; shipments: Array<{ items?: unknown }>; closed?: boolean; t?: (s: string) => string }) {
  if (!shipments?.length || !lines.length) return null;
  const prior = shippedSoFar(shipments);
  const priorSizes = shippedSizesSoFar(shipments);
  const rem = remainingLines(lines, prior);
  const leftLabel = closed ? t('Gönderilmeyecek') : t('Kalan');
  const leftCls = closed ? 'text-ink-500' : 'text-amber-700';
  return (
    <div className="space-y-3" data-testid="size-progress">
      {rem.map(l => {
        const rs = remainingSizes(l, priorSizes);
        // Fazla sevk: sevk edilen siparişi aştığında (kalan 0'da kalır)
        const sent = prior[l.index] ?? 0;
        const extraTotal = Math.max(0, Math.round((sent - l.ordered) * 1000) / 1000);
        const title = [l.productCode, l.productName].filter(Boolean).join(' · ') || t('Ürün');
        const head = (
          <p className="text-sm text-ink-700 flex justify-between gap-2 flex-wrap">
            <span className="font-medium">{lines.length > 1 ? title : t('Sevk durumu')}</span>
            <span className="text-xs text-ink-500">{t('Sipariş')} {formatQty(l.ordered, l.unit)} · {t('Sevk edilen')} {formatQty(sent, l.unit)} · {extraTotal > 0 && <strong className="text-amber-700" data-testid={`size-progress-extra-${l.index}`}>{t('Fazla sevk')} +{formatQty(extraTotal, l.unit)} · </strong>}<strong className={l.remaining > 0 ? leftCls : 'text-emerald-700'} data-testid={`size-progress-remaining-${l.index}`}>{l.remaining > 0 || !closed ? `${leftLabel} ${formatQty(l.remaining, l.unit)}` : t('Tamamı sevk edildi')}</strong></span>
          </p>
        );
        if (!rs || !l.sizes) return <div key={l.index}>{head}</div>;
        const keys = Object.keys(l.sizes).sort((a, b) => compareSizes(a, b));
        const extraOf = (k: string) => Math.max(0, (priorSizes[l.index]?.sizes[k] ?? 0) - l.sizes![k]);
        const anyExtra = keys.some(k => extraOf(k) > 0);
        const row = (label: string, get: (k: string) => number, cls = '', id?: string) => (
          <tr className={cls} data-testid={id}>
            <td className="py-1 pr-3 text-xs text-ink-500 whitespace-nowrap">{label}</td>
            {keys.map(k => <td key={k} className="text-center px-1" data-size={k}>{get(k)}</td>)}
          </tr>
        );
        return (
          <div key={l.index}>
            {head}
            <div className="overflow-x-auto mt-1">
              <table className="text-sm">
                <thead><tr><th className="text-left text-xs text-ink-400 font-normal pr-3">{t(sizeWord(l.unit) === 'numara' ? 'Numara' : 'Beden')}</th>{keys.map(k => <th key={k} className="text-center px-2 text-xs font-semibold text-ink-600 min-w-[36px]">{k}</th>)}</tr></thead>
                <tbody className="divide-y divide-ink-100">
                  {row(t('Sipariş'), k => l.sizes![k], 'text-ink-500')}
                  {row(t('Sevk edilen'), k => priorSizes[l.index]?.sizes[k] ?? 0, 'text-ink-800')}
                  {/* Kapanmış siparişte kalan varsa "Gönderilmeyecek"; hiç kalmadıysa düz "Kalan 0" */}
                  {row(closed && l.remaining > 0 ? leftLabel : t('Kalan'), k => rs[k], `font-semibold ${closed && l.remaining > 0 ? leftCls : l.remaining > 0 ? 'text-amber-700' : 'text-emerald-700'}`, `size-remaining-${l.index}`)}
                  {anyExtra && row(t('Fazla'), k => extraOf(k), 'font-semibold text-amber-700', `size-extra-${l.index}`)}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { sizeTotal, sizeSend, sizeAll, sizeTooMuch } from '@/lib/size-entry';

/** Numara numara miktar kutuları (sevkiyat formu ve sevk fişi). rs: numara başına kalan; boş kutu = gönderilmez.
 *  "Kalanın hepsi" her numaraya kalanı yazar, "Temizle" kutuları boşaltır. */
export function SizeGrid({ unit, sizes: rs, value: sv, onChange, testPrefix }: {
  unit?: string | null; sizes: Record<string, number>; value: Record<string, string>; onChange: (v: Record<string, string>) => void; testPrefix: string;
}) {
  const keys = Object.keys(rs).sort((a, b) => compareSizes(a, b));
  const sum = sizeTotal(rs, sv);
  return (
    <div className="space-y-1.5">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => onChange(sizeAll(rs))} data-testid={`${testPrefix}-all`}
        className="px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold">Kalanın hepsi</button>
      <button type="button" onClick={() => onChange({})} disabled={sum === 0} data-testid={`${testPrefix}-clear`}
        className="px-3 py-1.5 rounded-lg border border-ink-200 text-ink-600 hover:bg-ink-50 disabled:opacity-40 text-xs font-medium">Temizle</button>
      {sum === 0 && <span className="text-xs text-ink-500">Gönderdiğiniz {sizeWordTo(unit)} adet yazın; boş kutu gönderilmez.</span>}
    </div>
    <div className="flex flex-wrap gap-1.5">
      {keys.map(k => {
        const v = sizeCount(sv[k]);
        const big = sizeBig(rs[k], v);
        return (
        <label key={k} className={`w-[72px] text-center rounded-md border px-1 py-1 ${big ? 'border-red-300 bg-red-50' : v > 0 ? 'border-brand-300 bg-brand-50' : rs[k] > 0 ? 'border-ink-200' : 'border-ink-100 bg-ink-50/60'}`}>
          <span className="block text-xs font-semibold text-ink-700">{k}</span>
          <DecimalInput
            value={sv[k] ?? ''}
            integer
            min="0"
            placeholder="0"
            onChange={e => onChange({ ...sv, [k]: e.target.value.replace(/[^0-9]/g, '') })}
            data-testid={`${testPrefix}-${k}`}
            aria-label={`${k} ${sizeWord(unit)}`}
            className="w-full px-1 py-1 border border-ink-200 rounded text-sm text-center bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
          />
          {big
            ? <span className="block text-[10px] font-semibold text-red-700" data-testid={`${testPrefix}-${k}-big`}>çok fazla?</span>
            : v > rs[k]
            ? <span className="block text-[10px] font-semibold text-amber-700" data-testid={`${testPrefix}-${k}-extra`}>fazla +{v - rs[k]}</span>
            : <span className="block text-[10px] text-ink-400">kalan {rs[k]}</span>}
        </label>
        );
      })}
    </div>
    </div>
  );
}
