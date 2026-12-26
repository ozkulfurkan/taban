'use client';

import Link from 'next/link';
import AppShell from '@/app/components/app-shell';
import { BarChart3 } from '@/app/components/icons';
import { useSession } from 'next-auth/react';
import { canSeePage } from '@/lib/access';
import { reportsFor } from '@/lib/reports/registry';

// Raporlar: rapor kartları (lib/reports/registry.ts). Yeni raporlar buraya eklenir.
export default function ReportsPage() {
  const { data: session } = useSession() || {};
  const user = session?.user as any;
  const all = reportsFor(user?.companyType, user?.disabledModules);
  const ready = all.filter(r => r.status === 'ready' && canSeePage(user, r.href ?? '')), soon = all.filter(r => r.status === 'soon');
  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="page-title">Raporlar</h1>
          <p className="text-sm text-ink-500 mt-1">Satış, alış ve diğer işletme raporları.</p>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="report-list">
          {ready.map(r => {
            const inner = (
              <div className="h-full card p-5 flex gap-3 hover:border-brand-300 transition-colors">
                <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center flex-shrink-0"><BarChart3 className="w-5 h-5" /></div>
                <div className="min-w-0">
                  <p className="font-semibold text-ink-800">{r.title}</p>
                  <p className="text-sm text-ink-500 mt-0.5">{r.description}</p>
                </div>
              </div>
            );
            return <li key={r.key} data-testid={`report-${r.key}`}>{r.href ? <Link href={r.href}>{inner}</Link> : inner}</li>;
          })}
        </ul>
        {soon.length > 0 && (
          <section className="space-y-2" data-testid="report-soon">
            <h2 className="section-title">Hazırlanan raporlar</h2>
            <ul className="card divide-y divide-ink-100">
              {soon.map(r => (
                <li key={r.key} data-testid={`report-${r.key}`} className="px-4 py-2.5 text-sm text-ink-500"><span className="font-medium text-ink-700">{r.title}</span> · {r.description}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AppShell>
  );
}
