'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import AppShell from '@/app/components/app-shell';
import { Loader2 } from '@/app/components/icons';
import RecurringForm from '../../form';

export default function EditRecurringPage() {
  const id = String(useParams()?.id ?? '');
  const [r, setR] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch(`/api/recurring-sales/${id}`).then(x => x.json()).then(d => (d?.id ? setR(d) : setError(d?.error || 'Kayıt bulunamadı'))).catch(() => setError('Kayıt yüklenemedi'));
  }, [id]);
  return <AppShell>{r ? <RecurringForm r={r} id={id} /> : error ? <p className="text-center py-16 text-ink-500">{error}</p> : <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>}</AppShell>;
}
