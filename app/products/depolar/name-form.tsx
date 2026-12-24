'use client';

import { useState } from 'react';
import { Loader2 } from '@/app/components/icons';

/** Depo adı yazma satırı: yeni depo ve ad değiştirme */
export default function DepotNameForm({ initial = '', saveLabel, onSave, onCancel }: { initial?: string; saveLabel: string; onSave: (name: string) => Promise<string | null>; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) { setError('Depo adını yazın'); return; }
    setBusy(true); setError('');
    const problem = await onSave(name.trim()).catch(() => 'Bağlantı kurulamadı, tekrar deneyin');
    setBusy(false);
    if (problem) setError(problem);
  };
  return (
    <form onSubmit={save} className="bg-white rounded-xl shadow-card border border-ink-200/80 p-4 space-y-2" data-testid="depot-form">
      <label className="block text-sm font-medium text-ink-700" htmlFor="depot-name">Depo adı</label>
      <div className="flex flex-wrap gap-2">
        <input id="depot-name" autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Ör: Mağaza deposu"
          className="flex-1 min-w-[12rem] px-3 min-h-[40px] border border-ink-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-brand-600" />
        <button type="submit" disabled={busy} data-testid="depot-save" className="inline-flex items-center gap-2 px-4 min-h-[40px] rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-sm font-semibold disabled:opacity-60">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {saveLabel}
        </button>
        <button type="button" onClick={onCancel} className="px-4 min-h-[40px] rounded-lg border border-ink-200 text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
