import { formatQty } from './order-units';
import { compareSizes, hasSizes } from './sizes';
import { SHORE_NOTE, variantText } from './shore';

// Üretim emri e-postasının saf parçaları (birim testli)

export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Üretim emri e-postasında kalem tablosu: model, renk, beden dağılımı (taban) ya da miktar */
export function itemsTableHtml(items: any[]) {
  const th = (t: string, align = 'left') => `<th style="padding:8px 10px;border:1px solid #E7E1D9;background:#FAF8F5;font-size:11px;color:#5E554C;text-align:${align};text-transform:uppercase;">${t}</th>`;
  const td = (t: string, align = 'left', bold = false) => `<td style="padding:8px 10px;border:1px solid #E7E1D9;text-align:${align};${bold ? 'font-weight:700;' : ''}">${t}</td>`;
  const anySized = items.some(i => hasSizes(i.sizeDistribution));
  const anyShore = items.some(i => i.shoreLevel);
  const rows = items.map(i => {
    const sizes = Object.entries((i.sizeDistribution ?? {}) as Record<string, number>)
      .filter(([, q]) => q > 0)
      .sort(([a], [b]) => compareSizes(a, b))
      .map(([sz, q]) => `${esc(sz)}×${q}`).join(' · ');
    return `<tr>${td(`<strong>${esc(i.productCode || '')}</strong> ${esc(i.productName || '')}`)}${td(esc(variantText(i) || '—'))}${anySized ? td(sizes || '—') : ''}${td(esc(formatQty(i.totalQuantity, i.unit)), 'right', true)}</tr>`;
  }).join('');
  return `
  <div style="margin-bottom:20px;">
    <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 8px;">Sipariş Kalemleri</p>
    <table style="border-collapse:collapse;width:100%;font-size:13px;">
      <thead><tr>${th('Ürün')}${th(anyShore ? 'Shore' : 'Renk')}${anySized ? th('Beden Dağılımı') : ''}${th('Miktar', 'right')}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${!anyShore ? '' : `<p style="font-size:11px;color:#776D62;margin:6px 0 0;">${esc(SHORE_NOTE)}</p>`}
  </div>`;
}
