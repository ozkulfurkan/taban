'use client';

import { companyProfile } from '@/lib/company-profile';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AppShell from '@/app/components/app-shell';
import BackLink from '@/app/components/back-link';
import SampleForm from '../sample-form';

export default function NewSamplePage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const profile = companyProfile((session?.user as any)?.companyType);
  const material = profile.calculator;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (body: any, sendNow: boolean) => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/samples', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, sendNow }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Kaydedilemedi'); return; }
      router.push(`/samples/${d.id}${d.sendError ? `?sendError=${encodeURIComponent(d.sendError)}` : ''}`);
    } finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="space-y-4 max-w-5xl">
        <BackLink href="/samples" label="Numuneler" />
        <h1 className="page-title">Yeni numune</h1>
        {status !== 'loading' && (
          <SampleForm material={material} defaultUnit={profile.defaultUnit} busy={busy} error={error} submitLabel="Kaydet" onSubmit={submit} allowSendNow />
        )}
      </div>
    </AppShell>
  );
}
