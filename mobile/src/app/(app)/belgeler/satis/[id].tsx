import { Stack, router, useLocalSearchParams, useSegments } from 'expo-router';
import { useState } from 'react';

import { DocumentView } from '@/components/document-view';
import { EDocCard } from '@/components/edoc-card';
import { Picker } from '@/components/picker';
import { RecurringSheet } from '@/components/recurring-sheet';
import type { SheetAction } from '@/components/sheet';
import { Button, ErrorState, Loading } from '@/components/ui';
import { useProfile } from '@/core/auth';
import { sendDocMail } from '@/core/doc-mail';
import { isLocked, type EDoc } from '@/core/einvoice';
import { useApi } from '@/core/query';
import { shownLine } from '@shared/pack';

type Invoice = {
  id: string; invoiceNo: string; date: string; dueDate: string | null; currency: string; isReturn: boolean; status: string;
  subtotal: number; vatRate: number; vatAmount: number; total: number; notes: string | null;
  einvoiceScenario?: string; einvoiceType?: string; exemptionCode?: string | null;
  withholdingCode?: string | null; withholdingRate?: number | null; withholdingAmount?: number;
  /** İhracat: teslim şartı (Incoterms) ve kap */
  exportDeliveryTerms?: string | null; exportPackageCount?: number | null;
  customer: { id: string; name: string; currency?: string | null; email?: string | null };
  /** Müşterinin güncel cari bakiyesi (tahsilatlar faturaya bağlanmaz, G-11) */
  customerBalance?: number | null;
  /** Gönderilmiş e-Fatura / e-Arşiv (G-28a) */
  edocument?: EDoc | null;
  /** Satışın sevk fişi ve gönderilmiş e-irsaliyesi (G-34: e-İrsaliye PDF) */
  dispatch?: { id: string; no: string; edocument: EDoc | null } | null;
  /** Boş: Ana Depo */
  warehouse?: { id: string; name: string } | null;
  /** Satış bir proformadan çevrildiyse */
  proforma?: { id: string; no: string } | null;
  items: {
    description: string; quantity: number; unitPrice: number; discount: number; total: number;
    /** Numara dağılımı (asorti, G-26) */
    sizes?: Record<string, number> | null;
    /** Diğer birimle yazıldıysa (2 koli × 1.200) */
    entered?: unknown;
    productId?: string | null;
    product?: { code?: string | null; unit?: string | null } | null;
  }[];
};

const balanceNote = (b: number) => (b > 0.005 ? 'borçlu' : b < -0.005 ? 'alacaklı' : 'kapalı');

export default function InvoiceDetail() {
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const q = useApi<Invoice>(`/api/invoices/${id}`);
  // Cariler sekmesinden açıldıysa yeni belge de orada açılır (geri tuşu cariye döner)
  const inCariler = (useSegments() as string[]).includes('cariler');
  const canRepeat = useProfile().productOptions;
  const [picking, setPicking] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const customers = useApi<{ id: string; name: string; currency?: string }[]>(picking ? '/api/customers' : null, { minimal: 'true' });
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Satış' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Satış' }} /><ErrorState message={(q.error as Error)?.message || 'Belge bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const inv = q.data;
  const edoc = inv.edocument ?? null;
  const despatch = inv.dispatch?.edocument?.kind === 'EIRSALIYE' ? inv.dispatch.edocument : null;
  const copy = `/belgeler/kopyala?id=${encodeURIComponent(inv.id)}`;
  const menu: SheetAction[] = [
    { label: inv.isReturn ? 'İadeyi e-postala' : 'Faturayı e-postala', icon: 'mail', testID: 'invoice-email',
      onPress: () => { void sendDocMail({ path: `/api/invoices/${inv.id}/mail`, what: `${inv.invoiceNo} numaralı ${inv.isReturn ? 'iade faturası' : 'fatura'}`, email: inv.customer.email }); } },
    ...(despatch && inv.dispatch ? [{ label: 'İrsaliyeyi e-postala', icon: 'mail' as const, testID: 'despatch-email',
      onPress: () => { void sendDocMail({ path: `/api/dispatches/${inv.dispatch!.id}/mail`, what: 'e-İrsaliye', email: inv.customer.email }); } }] : []),
    ...(inv.isReturn ? [] : [
      { label: 'Aynı cariye kopyala', icon: 'copy' as const, testID: 'doc-copy-same', onPress: () => router.push(copy as any) },
      { label: 'Farklı cariye kopyala', icon: 'people' as const, testID: 'doc-copy-other', onPress: () => setPicking(true) },
      { label: 'Proforma oluştur', icon: 'doc' as const, testID: 'doc-to-proforma', onPress: () => router.push(`${copy}&proforma=1` as any) },
      ...(canRepeat ? [{ label: 'Bu satışı tekrarla', icon: 'calendar' as const, testID: 'doc-repeat', onPress: () => setRepeating(true) }] : []),
    ]),
  ];
  return (
    <>
      <Stack.Screen options={{ title: inv.invoiceNo }} />
      <DocumentView
        refreshing={q.isRefetching}
        onRefresh={() => { void q.refetch(); }}
        doc={{
          pdfPath: `/api/invoices/${inv.id}/pdf`,
          justSaved: yeni ? (inv.isReturn ? 'İade kaydedildi' : 'Satış kaydedildi') : null,
          title: inv.isReturn ? 'İade Faturası' : 'Satış Faturası',
          number: inv.invoiceNo,
          date: inv.date,
          dueDate: inv.dueDate,
          partyLabel: 'Müşteri',
          partyName: inv.customer.name,
          partyHref: `/cariler/customer/${inv.customer.id}`,
          currency: inv.currency,
          lines: inv.items.map(i => shownLine({ ...i, unit: i.product?.unit })).map(i => ({
            code: i.product?.code, description: i.description, quantity: i.quantity, unit: i.unit ?? undefined,
            unitPrice: i.unitPrice, discount: i.discount || undefined, total: i.total, sizes: i.sizes,
          })),
          subtotal: inv.subtotal,
          vatRate: inv.vatRate,
          vatAmount: inv.vatAmount,
          total: Math.abs(inv.total),
          withholding: inv.withholdingAmount ? { amount: inv.withholdingAmount, rate: inv.withholdingRate ?? 0 } : null,
          typeLabel: typeLabel(inv),
          depot: inv.warehouse?.name,
          vatNotCollected: !inv.isReturn && inv.einvoiceType === 'IHRACKAYITLI',
          notes: inv.notes,
          balance: typeof inv.customerBalance === 'number' ? {
            label: 'Güncel bakiye', amount: Math.abs(inv.customerBalance), currency: inv.customer.currency || inv.currency,
            note: balanceNote(inv.customerBalance),
          } : undefined,
          manage: { editHref: `/belgeler/duzenle?type=satis&id=${inv.id}`, deletePath: `/api/invoices/${inv.id}`, locked: isLocked(edoc) },
          extra: edoc || despatch || inv.proforma ? <>{inv.proforma ? <Button title={`${inv.proforma.no} proformasından`} icon="doc" variant="secondary" testID="from-proforma"
            onPress={() => router.push(`/belgeler/proforma/${inv.proforma!.id}`)} /> : null}{edoc ? <EDocCard doc={edoc} /> : null}{despatch ? <EDocCard doc={despatch} showLock={false} /> : null}</> : undefined,
          primary: inv.isReturn ? undefined : <Button title="Tahsilat al" icon="arrowDown" testID="sale-collect" onPress={() => router.push(`/cariler/customer/${inv.customer.id}/hareket`)} />,
          menu,
          followUp: inv.isReturn ? undefined : {
            label: 'İade al',
            href: inCariler ? `/cariler/customer/${inv.customer.id}/yeni?doc=return` : `/belgeler/yeni?kind=return&partyId=${inv.customer.id}`,
          },
        }}
      />
      <Picker visible={picking} title="Hangi müşteriye?" loading={customers.isLoading} onClose={() => setPicking(false)}
        items={(customers.data ?? []).filter(x => x.id !== inv.customer.id).map(x => ({ id: x.id, title: x.name, right: x.currency }))}
        onPick={cid => { setPicking(false); router.push(`${copy}&customerId=${encodeURIComponent(cid)}` as any); }} />
      {repeating ? <RecurringSheet sale={{ customerId: inv.customer.id, vatRate: inv.vatRate, notes: inv.notes, items: inv.items }} onClose={() => setRepeating(false)} /> : null}
    </>
  );
}

const TYPE_NAMES: Record<string, string> = { ISTISNA: 'İstisna', IHRACKAYITLI: 'İhraç kayıtlı (KDV tahsil edilmez)', TEVKIFAT: 'Tevkifatlı' };
/** e-Fatura türü (G-33); temel satışta gösterilmez */
function typeLabel(inv: Invoice): string | null {
  if (inv.isReturn) return null;
  const parts = [
    inv.einvoiceScenario === 'TICARI' ? 'Ticari fatura' : inv.einvoiceScenario === 'IHRACAT' ? 'İhracat' : '',
    inv.einvoiceType ? TYPE_NAMES[inv.einvoiceType] ?? '' : '',
    inv.exemptionCode ?? '', inv.withholdingCode ? `${inv.withholdingCode} (${inv.withholdingRate}/10)` : '',
    inv.einvoiceScenario === 'IHRACAT' && inv.exportDeliveryTerms ? `Teslim ${inv.exportDeliveryTerms}${inv.exportPackageCount ? `, ${inv.exportPackageCount} kap` : ''}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
