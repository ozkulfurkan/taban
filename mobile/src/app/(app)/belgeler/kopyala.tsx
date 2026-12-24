import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { NewDocument, type DocPrefill } from '@/components/new-document';
import { ErrorState, Loading } from '@/components/ui';
import { amountToInput } from '@/core/amount';
import { lineKey, shownAmounts } from '@/core/documents';
import { useApi } from '@/core/query';
import { copyInvoiceItems, copyNotice } from '@shared/invoice-copy';

type Invoice = {
  id: string; invoiceNo: string; customerId: string; currency: string; isReturn: boolean; vatRate: number; notes: string | null;
  items: { productId: string | null; description: string; quantity: number; unitPrice: number; discount: number | null; notes?: string | null; sizes?: unknown; entered?: unknown; partVariantsData?: unknown; product?: { code?: string | null } | null }[];
};

// Satış kopyalama: ?id=<satış> (aynı cari) ya da &customerId=<başka müşteri>. Tarih bugün, numara yeni;
// farklı dövizli müşteride fiyatlar güncel kurla çevrilir, özel fiyatı olan üründe özel fiyat kullanılır (web ile aynı).
export default function CopyDocumentScreen() {
  const { id, customerId, proforma } = useLocalSearchParams<{ id: string; customerId?: string; proforma?: string }>();
  const inv = useApi<Invoice>(`/api/invoices/${id}`);
  const targetId = customerId || inv.data?.customerId || null;
  const other = !!customerId && customerId !== inv.data?.customerId;
  const target = useApi<{ currency?: string }>(other ? `/api/customers/${customerId}` : null);
  const prices = useApi<{ productId: string; unitPrice: number; currency: string }[]>(targetId ? `/api/customers/${targetId}/prices` : null);
  const company = useApi<{ usdToTry?: number; eurToTry?: number }>('/api/company');

  const ready = inv.data && (!other || target.data) && !prices.isLoading && !company.isLoading;
  const prefill = useMemo<DocPrefill | null>(() => {
    if (!ready || !inv.data) return null;
    const src = inv.data;
    const from = src.currency || 'TRY';
    const to = (other ? target.data?.currency : src.currency) || from;
    const special = Object.fromEntries((prices.data ?? []).map(p => [p.productId, { unitPrice: p.unitPrice, currency: p.currency }]));
    const r = copyInvoiceItems(src.items, { from, to, rates: { usd: company.data?.usdToTry ?? null, eur: company.data?.eurToTry ?? null }, special });
    return {
      vatRate: src.vatRate ?? 0,
      notes: src.notes ?? '',
      notice: [`${src.invoiceNo} kopyalandı: tarih bugün, numara yeni verilir.`, copyNotice(r, from, to)].filter(Boolean).join(' '),
      lines: r.items.map((it, i) => ({
        key: lineKey(),
        type: it.productId ? 'product' : 'free',
        productId: it.productId ?? undefined,
        code: src.items[i]?.product?.code ?? undefined,
        description: it.description,
        ...shownAmounts(it.quantity, it.unitPrice ?? 0, it.entered),
        ...(it.unitPrice == null ? { unitPrice: '' } : {}),
        sizes: it.sizes,
        partVariantsData: it.partVariantsData,
        lineNotes: it.notes || null,
        discount: amountToInput(it.discount),
      })),
    };
  }, [ready, inv.data, other, target.data, prices.data, company.data]);

  if (inv.error || (inv.data && inv.data.isReturn)) {
    return <><Stack.Screen options={{ title: 'Kopyala' }} /><ErrorState message={(inv.error as Error)?.message || 'Yalnız satış kopyalanabilir.'} /></>;
  }
  if (!prefill || !targetId) return <><Stack.Screen options={{ title: 'Kopyala' }} /><Loading /></>;
  return (
    <NewDocument
      key={`${id}-${targetId}`}
      kind="sale"
      proforma={proforma === '1' ? 'new' : undefined}
      initialPartyId={targetId}
      prefill={prefill}
      onSaved={d => router.replace(d.proforma ? `/belgeler/proforma/${d.id}?yeni=1` : `/belgeler/satis/${d.id}?yeni=1`)}
    />
  );
}
