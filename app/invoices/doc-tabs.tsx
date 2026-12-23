import Link from 'next/link';

// Satışlar sayfasının sekmeleri: Satışlar / Proformalar (müşteri süzgeci korunur)
export default function DocTabs({ active, customerId }: { active: 'sales' | 'proforma'; customerId?: string | null }) {
  const q = customerId ? `?customerId=${customerId}` : '';
  return (
    <nav aria-label="Belge türü" className="flex gap-1 border-b border-ink-200">
      {([['sales', '/invoices', 'Satışlar'], ['proforma', '/invoices/proforma', 'Proformalar']] as const).map(([k, href, label]) => (
        <Link key={k} href={`${href}${q}`} aria-current={active === k ? 'page' : undefined} data-testid={`tab-${k}`}
          className={`px-4 py-2 -mb-px text-sm font-medium border-b-2 ${active === k ? 'border-brand-700 text-brand-800' : 'border-transparent text-ink-500 hover:text-ink-800'}`}>{label}</Link>
      ))}
    </nav>
  );
}
