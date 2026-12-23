'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import { Loader2 } from '@/app/components/icons';
import { toDateInputValue } from '@/lib/time';
import { nextDay } from '@/lib/recurring';
import RecurringForm from '../form';

// ?copyFrom=<satış>: kalemler o satıştan gelir, ilk tekrar satıştan bir ay sonradır. ?customerId=<müşteri>
export default function NewRecurringPage() {
  const sp = useSearchParams();
  const copyFrom = sp?.get('copyFrom') ?? '';
  const customerId = sp?.get('customerId') ?? '';
  const [src, setSrc] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!copyFrom) return;
    fetch(`/api/invoices/${copyFrom}`).then(r => r.json()).then(d => {
      if (!d?.id) { setError(d?.error || 'Satış bulunamadı'); return; }
      const today = toDateInputValue(), day = toDateInputValue(d.date);
      let next = nextDay(day, 1, Number(day.slice(8)));
      while (next < today) next = nextDay(next, 1, Number(day.slice(8)));
      setSrc({ customerId: d.customerId, currency: d.currency, vatRate: d.vatRate, notes: d.notes, items: d.items, nextDate: next, name: d.items?.length === 1 ? d.items[0].description : '' });
    }).catch(() => setError('Satış yüklenemedi'));
  }, [copyFrom]);
  return (
    <AppShell>
      {copyFrom && error ? <p className="text-center py-16 text-ink-500">{error}</p>
        : copyFrom && !src ? <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
        : <RecurringForm r={src ?? (customerId ? { customerId } : null)} />}
    </AppShell>
  );
}
