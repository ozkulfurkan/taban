'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { receiptHtml, type ReceiptDoc } from '@/lib/receipt-doc';

// Paylaşılan makbuz: giriş gerektirmez; makbuz yazdırma çıktısının aynısı gösterilir, yazdırılabilir / PDF kaydedilebilir.
export default function SharedReceiptPage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [doc, setDoc] = useState<ReceiptDoc | null>(null);
  const [error, setError] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    fetch(`/api/public/receipt/${encodeURIComponent(token)}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Makbuz açılamadı');
        setDoc(j.doc);
      })
      .catch(e => setError(e.message || 'Makbuz açılamadı'));
  }, [token]);

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-ink-50 p-6">
        <div className="bg-white rounded-2xl border border-ink-200 p-6 max-w-sm text-center" data-testid="shared-receipt-error">
          <p className="font-semibold text-ink-900">Makbuz görüntülenemiyor</p>
          <p className="text-sm text-ink-500 mt-2">{error}</p>
        </div>
      </main>
    );
  }
  if (!doc) return <main className="min-h-screen flex items-center justify-center text-ink-500 text-sm">Yükleniyor…</main>;

  const print = () => frame.current?.contentWindow?.print();
  return (
    <main className="min-h-screen bg-ink-100 flex flex-col">
      <div className="sticky top-0 z-10 bg-white border-b border-ink-200 px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-ink-900 truncate" data-testid="shared-receipt-no">{doc.no}</p>
          <p className="text-xs text-ink-500 truncate">{doc.issuer?.name}</p>
        </div>
        <button onClick={print} data-testid="shared-receipt-print"
          className="shrink-0 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium hover:bg-brand-700">
          Yazdır / PDF
        </button>
      </div>
      <iframe ref={frame} title={`Makbuz ${doc.no}`} srcDoc={receiptHtml(doc)} data-testid="shared-receipt-frame"
        className="flex-1 w-full max-w-[220mm] mx-auto bg-white my-4 shadow min-h-[80vh] border-0" />
    </main>
  );
}
