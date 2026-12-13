// Rapor isteği parametreleri (sorgu dizesinden). Geçersiz değerler varsayılana döner.
import { isDay, presetRange } from './period';
import type { GroupBy, ReportParams, Side, Sort, TargetCurrency } from './sales-purchases';
import { SORTS } from './sales-purchases';

const list = (sp: URLSearchParams, k: string) => (sp.get(k) ?? '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 200);

const SALES_GROUPS: GroupBy[] = ['product', 'customerCategory', 'customer'];
const PURCHASE_GROUPS: GroupBy[] = ['product', 'supplierCategory', 'supplier'];

export function parseReportParams(sp: URLSearchParams): ReportParams {
  const side: Side = sp.get('side') === 'purchases' ? 'purchases' : 'sales';
  const groups = side === 'sales' ? SALES_GROUPS : PURCHASE_GROUPS;
  const gb = sp.get('groupBy') as GroupBy;
  const def = presetRange('month');
  const from = isDay(sp.get('from')) ? sp.get('from')! : def.from;
  const to0 = isDay(sp.get('to')) ? sp.get('to')! : def.to;
  const to = to0 < from ? from : to0;
  const pay = sp.get('payment');
  const target = (['TRY', 'USD', 'EUR'] as const).includes(sp.get('target') as any) ? (sp.get('target') as TargetCurrency) : 'TRY';
  const bucket = (['day', 'week', 'month'] as const).find(b => b === sp.get('bucket'));
  return {
    side,
    groupBy: groups.includes(gb) ? gb : 'product',
    from, to,
    partyIds: list(sp, side === 'sales' ? 'customerIds' : 'supplierIds'),
    partyCategoryIds: list(sp, side === 'sales' ? 'customerCategoryIds' : 'supplierCategoryIds'),
    productIds: list(sp, 'productIds'),
    productCategoryIds: list(sp, 'productCategoryIds'),
    materialIds: side === 'purchases' ? list(sp, 'materialIds') : [],
    units: list(sp, 'units').map(u => u.toLocaleLowerCase('tr')),
    currencies: list(sp, 'currencies').filter(c => /^[A-Z]{3}$/.test(c)),
    payment: pay === 'paid' || pay === 'pending' || pay === 'overdue' ? pay : null,
    rateMode: sp.get('rateMode') === 'today' ? 'today' : 'doc',
    target,
    bucket,
  };
}

export function parseRowOptions(sp: URLSearchParams) {
  const sort = (SORTS as readonly string[]).includes(sp.get('sort') ?? '') ? (sp.get('sort') as Sort) : 'revenueTarget';
  const dir = sp.get('dir') === 'asc' ? 'asc' : 'desc';
  const page = Math.max(1, Number.parseInt(sp.get('page') ?? '1', 10) || 1);
  const all = sp.get('pageSize') === 'all';
  const pageSize = all ? 5000 : Math.min(200, Math.max(1, Number.parseInt(sp.get('pageSize') ?? '50', 10) || 50));
  return { sort, dir: dir as 'asc' | 'desc', page: all ? 1 : page, pageSize };
}
