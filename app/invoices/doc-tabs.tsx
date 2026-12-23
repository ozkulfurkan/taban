'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { companyProfile } from '@/lib/company-profile';

// Satışlar sayfasının sekmeleri: Satışlar / Proformalar (müşteri süzgeci korunur) / Tekrarlayan (yeni firma tiplerinde)
export default function DocTabs({ active, customerId }: { active: 'sales' | 'proforma' | 'recurring'; customerId?: string | null }) {
  const type = (useSession()?.data?.user as any)?.companyType;
  const q = customerId ? `?customerId=${customerId}` : '';
  const tabs = [['sales', `/invoices${q}`, 'Satışlar'], ['proforma', `/invoices/proforma${q}`, 'Proformalar'],
    ...(active === 'recurring' || companyProfile(type).productOptions ? [['recurring', '/invoices/tekrarlayan', 'Tekrarlayan']] : [])];
  return (
    <nav aria-label="Belge türü" className="flex gap-1 border-b border-ink-200">
      {tabs.map(([k, href, label]) => (
        <Link key={k} href={href} aria-current={active === k ? 'page' : undefined} data-testid={`tab-${k}`}
          className={`px-4 py-2 -mb-px text-sm font-medium border-b-2 ${active === k ? 'border-brand-700 text-brand-800' : 'border-transparent text-ink-500 hover:text-ink-800'}`}>{label}</Link>
      ))}
    </nav>
  );
}
