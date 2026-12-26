'use client';

// Kaydedilen belgeyi WhatsApp'tan gönderme. Telefonda PDF dosya olarak paylaşılır. Bilgisayarda WhatsApp bağlantısı dosya
// taşıyamadığı için PDF iner ve müşterinin sohbeti hazır metinle açılır; dosyayı kullanıcı ekler. Belgeye açık link üretilmez.
import { useEffect, useRef, useState } from 'react';
import { MessageCircle } from '@/app/components/icons';
import { waUrl } from '@/lib/wa';

export type ShareDoc = {
  /** Sunucudaki PDF; yoksa (sevk fişi) yalnız metin gider */
  pdfUrl?: string; fileName?: string;
  phone?: string | null; text: string;
};

const touchDevice = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches && typeof navigator.share === 'function';

export default function WhatsAppButton({ doc, className, testId = 'saved-whatsapp' }: { doc: ShareDoc; className: string; testId?: string }) {
  const [note, setNote] = useState('');
  const file = useRef<File | null>(null);
  const { pdfUrl, fileName = 'belge.pdf' } = doc;

  // Paylaşım penceresi yalnız dokunuş anında açılabilir; dosya o ana kadar hazır olsun
  useEffect(() => {
    file.current = null;
    if (!pdfUrl || !touchDevice()) return;
    let alive = true;
    fetch(pdfUrl).then(r => (r.ok ? r.blob() : null))
      .then(b => { if (alive && b) file.current = new File([b], fileName, { type: 'application/pdf' }); }).catch(() => {});
    return () => { alive = false; };
  }, [pdfUrl, fileName]);

  const send = async () => {
    const f = file.current;
    if (f && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], text: doc.text }); return; }
      catch (e: any) { if (e?.name === 'AbortError') return; }
    }
    window.open(waUrl(doc.phone, doc.text), '_blank', 'noopener');
    if (!pdfUrl) return;
    const r = await fetch(pdfUrl).catch(() => null);
    if (!r?.ok) { setNote('PDF indirilemedi. Yazdır düğmesinden açıp kaydedebilirsiniz.'); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote(`${fileName} indirildi. Açılan WhatsApp sohbetine bu dosyayı ekleyin.`);
  };

  return (
    <>
      <button type="button" onClick={() => void send()} data-testid={testId} className={className}><MessageCircle className="w-4 h-4" /> WhatsApp&apos;tan gönder</button>
      {note && <p className="order-last basis-full text-sm text-emerald-900" data-testid={`${testId}-note`}>{note}</p>}
    </>
  );
}
