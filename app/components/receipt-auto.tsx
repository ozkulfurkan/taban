'use client';

// Tahsilat / ödeme pencerelerinde "Makbuz da kes": kayıt yapılınca aynı kayıtlar için makbuz kesilir ve yazdırılır.
// Seçim tarayıcıda hatırlanır. Makbuz kesilemezse kayıt geri alınmaz; makbuz sonradan Makbuzlar sayfasından kesilir.
import { useEffect, useState } from 'react';
import { postJson } from '@/app/components/post-json';
import { printReceipt } from '@/app/components/receipt-print';

const KEY = 'receipt_also_v1';

export function useReceiptAlso(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try { setOn(localStorage.getItem(KEY) === '1'); } catch { /* depolama kapalı */ }
  }, []);
  const set = (v: boolean) => {
    setOn(v);
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* depolama kapalı */ }
  };
  return [on, set];
}

export function ReceiptAlsoCheckbox({ checked, onChange, label = 'Makbuz da kes' }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink-700 select-none cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} data-testid="receipt-also"
        className="w-4 h-4 rounded border-ink-300 text-brand-700 focus:ring-brand-600" />
      {label} <span className="text-xs text-ink-400">(kaydedince yazdırılır)</span>
    </label>
  );
}

/** Kaydedilen ödeme / çekler için makbuz keser ve yazdırır. Hata olursa kullanıcıya söyler, fırlatmaz. */
export async function issueReceiptFor(p: {
  type: 'TAHSILAT' | 'TEDIYE'; customerId?: string; supplierId?: string; paymentIds?: string[]; cekIds?: string[]; date?: string | null;
}) {
  try {
    const r = await postJson<any>('/api/receipts', {
      type: p.type,
      ...(p.customerId ? { customerId: p.customerId } : { supplierId: p.supplierId }),
      paymentIds: p.paymentIds ?? [], cekIds: p.cekIds ?? [],
      ...(p.date ? { date: p.date } : {}),
    });
    await printReceipt(r);
    return r;
  } catch (e) {
    window.alert(`Kayıt yapıldı ama makbuz kesilemedi: ${e instanceof Error ? e.message : ''}\nMakbuzu cari sayfasındaki Makbuzlar bölümünden kesebilirsiniz.`);
    return null;
  }
}
