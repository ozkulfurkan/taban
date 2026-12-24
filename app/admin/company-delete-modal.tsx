'use client';

// Firmayı tüm verisiyle kalıcı silme onayı: silinecekler gösterilir, firma adı yazılmadan düğme açılmaz.
import { useEffect, useState } from 'react';
import Modal from '@/app/components/modal';
import { Loader2 } from '@/app/components/icons';

type Summary = { name: string; counts: Record<string, number>; officialDocs: number; blocked: string | null };
const LABELS: Array<[string, string]> = [
  ['users', 'kullanıcı'], ['customers', 'müşteri'], ['suppliers', 'tedarikçi'], ['products', 'ürün'], ['invoices', 'satış'],
  ['purchases', 'alış'], ['soleOrders', 'sipariş'], ['payments', 'ödeme / tahsilat'], ['employees', 'personel'],
];

export default function CompanyDeleteModal({ company, onClose, onDeleted }: { company: { id: string; name: string }; onClose: () => void; onDeleted: () => void }) {
  const [info, setInfo] = useState<Summary | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `/api/admin/companies/${company.id}`;

  useEffect(() => {
    fetch(url).then(async r => {
      const j = await r.json().catch(() => ({}));
      if (r.ok) setInfo(j); else setError(j.error || 'Firma bilgisi yüklenemedi.');
    }).catch(() => setError('Firma bilgisi yüklenemedi. Bağlantınızı kontrol edin.'));
  }, [url]);

  const remove = async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch(url, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmName: typed }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { onDeleted(); return; }
      setError(j.error || 'Firma silinemedi.');
    } catch { setError('Yanıt alınamadı. Sayfayı yenileyip firmanın durumuna bakın.'); }
    setBusy(false);
  };

  const rows = info ? LABELS.filter(([k]) => info.counts[k] > 0) : [];
  const ready = !!info && !info.blocked && typed.trim() === info.name.trim();
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Firmayı sil">
      <form onSubmit={e => { e.preventDefault(); if (ready && !busy) void remove(); }} className="space-y-4 text-sm text-ink-700">
        <p><b>{company.name}</b> ve firmaya bağlı tüm veriler <b>hemen ve kalıcı olarak</b> silinir. Bu işlem geri alınamaz.</p>
        {!info && !error && <Loader2 className="w-5 h-5 animate-spin text-brand-700" />}
        {info && (
          <p className="rounded-lg bg-ink-50 px-3 py-2" data-testid="company-delete-summary">
            {rows.length ? rows.map(([k, l]) => `${info.counts[k].toLocaleString('tr-TR')} ${l}`).join(', ') : 'Kayıt yok'}
          </p>
        )}
        {!!info?.officialDocs && (
          <p className="rounded-lg bg-amber-50 text-amber-900 px-3 py-2" data-testid="company-delete-edocs">
            {info.officialDocs.toLocaleString('tr-TR')} e-Belge kaydı da silinir. Belgelerin resmî kopyası entegratörde kalır; buradaki kayıtlar geri gelmez.
          </p>
        )}
        {info?.blocked ? <p role="alert" className="text-red-700">{info.blocked}</p> : info && (
          <div>
            <label htmlFor="cd-name" className="block font-medium mb-1">Onaylamak için firma adını yazın</label>
            <input id="cd-name" value={typed} onChange={e => setTyped(e.target.value)} placeholder={info.name} autoComplete="off" disabled={busy} className="input" data-testid="company-delete-name" />
          </div>
        )}
        {error && <p role="alert" className="text-red-700" data-testid="company-delete-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-ink-600 hover:bg-ink-50 disabled:opacity-50">Vazgeç</button>
          <button type="submit" disabled={!ready || busy} data-testid="company-delete-confirm" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium bg-red-700 hover:bg-red-800 text-white disabled:opacity-50">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {busy ? 'Siliniyor…' : 'Kalıcı olarak sil'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
