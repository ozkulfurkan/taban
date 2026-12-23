import { redirect } from 'next/navigation';

// Eski "Teklif Oluştur" ekranı proforma ile birleşti; kayıtlı bağlantılar proformaya gider.
export default function OldQuotePage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const q = new URLSearchParams({ proforma: '1' });
  for (const k of ['customerId', 'calcId']) { const v = searchParams[k]; if (typeof v === 'string' && v) q.set(k, v); }
  redirect(`/invoices/new?${q}`);
}
