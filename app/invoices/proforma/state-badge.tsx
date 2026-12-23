import { PROFORMA_STATE_LABEL, proformaState } from '@/lib/proforma';

const TONE = { OPEN: 'bg-brand-50 text-brand-800', EXPIRED: 'bg-amber-100 text-amber-800', CONVERTED: 'bg-emerald-100 text-emerald-800' };

export default function ProformaBadge({ p }: { p: { invoiceId?: string | null; validUntil?: string | null } }) {
  const s = proformaState(p);
  return <span className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${TONE[s]}`} data-testid="proforma-state">{PROFORMA_STATE_LABEL[s]}</span>;
}
