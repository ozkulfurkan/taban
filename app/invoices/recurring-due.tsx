'use client';

// Günü gelen tekrarlayan satış varsa tek satırlık uyarı (ana sayfa ve satış listesi)
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { companyProfile } from '@/lib/company-profile';
import { canSeePage } from '@/lib/access';

export default function RecurringDue() {
  const user = useSession()?.data?.user as any;
  const show = !!user && companyProfile(user.companyType).productOptions && canSeePage(user, '/invoices');
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (show) fetch('/api/recurring-sales?due=1').then(r => (r.ok ? r.json() : null)).then(d => setDue(d?.due ?? 0)).catch(() => {});
  }, [show]);
  if (!due) return null;
  return (
    <Link href="/invoices/tekrarlayan" data-testid="recurring-due" className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-amber-100">
      <span>{due} tekrarlayan satışın günü geldi</span><span className="underline whitespace-nowrap">Göster</span>
    </Link>
  );
}
