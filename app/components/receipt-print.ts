// Makbuzu A4'e (ASIL + SURET) yazdırır; yazdırma işlem kaydına düşer (yetkisi olmayanda sessizce atlanır).
import { printHtml } from '@/app/components/print-html';
import { receiptHtml, toReceiptDoc } from '@/lib/receipt-doc';

export async function printReceipt(r: Parameters<typeof toReceiptDoc>[0] & { id: string }) {
  await printHtml(receiptHtml(toReceiptDoc(r)));
  fetch(`/api/receipts/${r.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'printed' }) }).catch(() => {});
}

export async function printReceiptById(id: string) {
  const res = await fetch(`/api/receipts/${id}`);
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Makbuz açılamadı');
  await printReceipt(await res.json());
}
