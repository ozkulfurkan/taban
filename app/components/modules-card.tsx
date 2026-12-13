'use client';

// Ayarlar (B-4): firmanın kullanmadığı modüller menüde gizlenir. Sayfa ve API erişimi kapanmaz; tekrar açılınca görünür.
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { MODULES } from '@/lib/modules';
import { LayoutDashboard } from '@/app/components/icons';

export function ModulesCard() {
  const { update } = useSession() || ({} as any);
  const [disabled, setDisabled] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/company').then(r => r.json()).then(d => setDisabled(Array.isArray(d?.disabledModules) ? d.disabledModules : [])).catch(() => setDisabled([]));
  }, []);

  const toggle = async (key: string) => {
    if (!disabled) return;
    const next = disabled.includes(key) ? disabled.filter(k => k !== key) : [...disabled, key];
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/company', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ disabledModules: next }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Kaydedilemedi');
      setDisabled(next);
      await update?.(); // menü hemen yenilensin
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="bg-white rounded-xl shadow-card p-6 border border-ink-200/80" data-testid="modules-card">
      <div className="flex items-start gap-4">
        <LayoutDashboard className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
        <div className="flex-1">
          <h2 className="font-semibold text-ink-700">Kullandığım modüller</h2>
          <p className="text-sm text-ink-500">Kullanmadığınız bölümleri kapatın; menüde görünmezler. Kayıtlarınız silinmez, istediğiniz zaman tekrar açabilirsiniz.</p>
          {error ? <p className="text-sm text-red-600 mt-1">{error}</p> : null}
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {MODULES.map(m => {
              const on = !!disabled && !disabled.includes(m.key);
              return (
                <label key={m.key} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-ink-200 text-sm text-ink-700">
                  <span>{m.label}</span>
                  <button type="button" role="switch" aria-checked={on} aria-label={m.label} onClick={() => toggle(m.key)} disabled={busy || disabled === null}
                    data-testid={`module-${m.key}`}
                    className={`relative w-10 h-6 rounded-full transition-colors disabled:opacity-50 flex-shrink-0 ${on ? 'bg-emerald-500' : 'bg-ink-300'}`}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
                  </button>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
