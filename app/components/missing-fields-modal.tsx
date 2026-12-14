'use client';

// e-belge gönderiminde eksik müşteri / firma bilgileri: kartı kalabalıklaştırmadan, gönder düğmesine basınca açılan
// küçük pencerede girilir. "Kaydet ve devam et" bilgileri kaydeder; gönderim kartta sürer.
import { useEffect, useState } from 'react';
import { CheckCircle, Loader2, X } from '@/app/components/icons';
import MissingFieldsForm, { inlineComplete, isInline, type Missing, type MissingValues } from '@/app/components/missing-fields-form';

export default function MissingFieldsModal({ missing, onClose, onSave, title = 'Göndermeden önce', testId = 'missing-modal' }: {
  missing: Missing[];
  onClose: () => void;
  /** Kaydeder; hata metni döner (başarıda null) */
  onSave: (values: MissingValues) => Promise<string | null>;
  title?: string;
  testId?: string;
}) {
  const [values, setValues] = useState<MissingValues>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const hasInline = missing.some(isInline);
  const blocking = missing.some(m => !isInline(m));
  const save = async () => {
    setBusy(true); setError('');
    try {
      const e = await onSave(values);
      if (e) setError(e);
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={`${testId}-title`} data-testid={testId}>
      <div className="absolute inset-0 bg-black/40" onClick={() => !busy && onClose()} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-xl max-h-[92vh] flex flex-col border border-ink-200/80">
        <div className="bg-brand-700 rounded-t-2xl px-5 py-4 flex items-center justify-between">
          <h3 id={`${testId}-title`} className="text-white font-semibold text-base">{title}</h3>
          <button type="button" onClick={onClose} disabled={busy} className="text-white/80 hover:text-white" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-3 overflow-y-auto">
          <MissingFieldsForm missing={missing} values={values} onChange={setValues} testId={`${testId}-f`} />
          {blocking && <p className="text-xs text-ink-500">Bağlantılı maddeler ilgili sayfada düzeltilir; ardından yeniden gönderin.</p>}
          {error && <p className="text-sm text-red-600" role="alert" data-testid={`${testId}-error`}>{error}</p>}
        </div>
        <div className="px-5 py-3 border-t border-ink-100 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 rounded-lg text-sm border border-ink-200 text-ink-700 hover:bg-ink-50">Vazgeç</button>
          {hasInline && (
            <button type="button" onClick={() => void save()} disabled={busy || !inlineComplete(missing, values)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-60" data-testid={`${testId}-save`}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} {blocking ? 'Kaydet' : 'Kaydet ve devam et'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
