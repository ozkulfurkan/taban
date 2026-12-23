import { Stack, router, useLocalSearchParams, useSegments } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DocumentView } from '@/components/document-view';
import { EDocCard } from '@/components/edoc-card';
import { Picker } from '@/components/picker';
import { Button, ErrorState, Loading } from '@/components/ui';
import { sendDocMail } from '@/core/doc-mail';
import { isLocked, type EDoc } from '@/core/einvoice';
import { useApi } from '@/core/query';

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
  /** Satış bir proformadan çevrildiyse */
  proforma?: { id: string; no: string } | null;
  items: {
    description: string; quantity: number; unitPrice: number; discount: number; total: number;
    /** Numara dağılımı (asorti, G-26) */
    sizes?: Record<string, number> | null;
    product?: { code?: string | null; unit?: string | null } | null;
  }[];
};

const balanceNote = (b: number) => (b > 0.005 ? 'borçlu' : b < -0.005 ? 'alacaklı' : 'kapalı');

export default function InvoiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<Invoice>(`/api/invoices/${id}`);
  // Cariler sekmesinden açıldıysa yeni belge de orada açılır (geri tuşu cariye döner)
  const inCariler = (useSegments() as string[]).includes('cariler');
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Satış' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Satış' }} /><ErrorState message={(q.error as Error)?.message || 'Belge bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const inv = q.data;
  const edoc = inv.edocument ?? null;
  const despatch = inv.dispatch?.edocument?.kind === 'EIRSALIYE' ? inv.dispatch.edocument : null;
  return (
    <>
      <Stack.Screen options={{ title: inv.invoiceNo }} />
      <DocumentView
        refreshing={q.isRefetching}
        onRefresh={() => { void q.refetch(); }}
        doc={{
          title: inv.isReturn ? 'İade Faturası' : 'Satış Faturası',
          number: inv.invoiceNo,
          date: inv.date,
          dueDate: inv.dueDate,
          partyLabel: 'Müşteri',
          partyName: inv.customer.name,
          partyHref: `/cariler/customer/${inv.customer.id}`,
          currency: inv.currency,
          lines: inv.items.map(i => ({
            code: i.product?.code, description: i.description, quantity: i.quantity, unit: i.product?.unit ?? undefined,
            unitPrice: i.unitPrice, discount: i.discount || undefined, total: i.total, sizes: i.sizes,
          })),
          subtotal: inv.subtotal,
          vatRate: inv.vatRate,
          vatAmount: inv.vatAmount,
          total: Math.abs(inv.total),
          withholding: inv.withholdingAmount ? { amount: inv.withholdingAmount, rate: inv.withholdingRate ?? 0 } : null,
          typeLabel: typeLabel(inv),
          vatNotCollected: !inv.isReturn && inv.einvoiceType === 'IHRACKAYITLI',
          notes: inv.notes,
          balance: typeof inv.customerBalance === 'number' ? {
            label: 'Güncel bakiye', amount: Math.abs(inv.customerBalance), currency: inv.customer.currency || inv.currency,
            note: balanceNote(inv.customerBalance),
          } : undefined,
          manage: { editHref: `/belgeler/duzenle?type=satis&id=${inv.id}`, deletePath: `/api/invoices/${inv.id}`, locked: isLocked(edoc) },
          extra: edoc || despatch || inv.proforma ? <>{inv.proforma ? <Button title={`${inv.proforma.no} proformasından`} icon="doc" variant="secondary" testID="from-proforma"
            onPress={() => router.push(`/belgeler/proforma/${inv.proforma!.id}`)} /> : null}{edoc ? <EDocCard doc={edoc} /> : null}{despatch ? <EDocCard doc={despatch} showLock={false} /> : null}</> : undefined,
          actions: <>
            <MailActions inv={inv} despatchId={despatch && inv.dispatch ? inv.dispatch.id : null} />
            {inv.isReturn ? null : <CopyActions invoiceId={inv.id} customerId={inv.customer.id} />}
          </>,
          followUp: inv.isReturn ? undefined : {
            label: 'İade al',
            href: inCariler ? `/cariler/customer/${inv.customer.id}/yeni?doc=return` : `/belgeler/yeni?kind=return&partyId=${inv.customer.id}`,
          },
        }}
      />
    </>
  );
}

/** E-postayla gönder: fatura (e-Belge varsa resmi PDF) ve kesilmiş e-İrsaliye, carinin kayıtlı adresine */
function MailActions({ inv, despatchId }: { inv: Invoice; despatchId: string | null }) {
  const [busy, setBusy] = useState<'inv' | 'desp' | null>(null);
  const run = async (which: 'inv' | 'desp') => {
    setBusy(which);
    try {
      await sendDocMail(which === 'inv'
        ? { path: `/api/invoices/${inv.id}/mail`, what: `${inv.invoiceNo} numaralı ${inv.isReturn ? 'iade faturası' : 'fatura'}`, email: inv.customer.email }
        : { path: `/api/dispatches/${despatchId}/mail`, what: 'e-İrsaliye', email: inv.customer.email });
    } finally { setBusy(null); }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button title={inv.isReturn ? 'İadeyi e-postala' : 'Faturayı e-postala'} icon="mail" variant="secondary" style={{ flex: 1 }}
        testID="invoice-email" loading={busy === 'inv'} onPress={() => { void run('inv'); }} />
      {despatchId ? <Button title="İrsaliyeyi e-postala" icon="mail" variant="secondary" style={{ flex: 1 }}
        testID="despatch-email" loading={busy === 'desp'} onPress={() => { void run('desp'); }} /> : null}
    </View>
  );
}

/** Kopyala: aynı cariye ya da seçilen başka müşteriye yeni satış olarak açar (fiyat çevirisi web ile aynı kural) */
function CopyActions({ invoiceId, customerId }: { invoiceId: string; customerId: string }) {
  const [picking, setPicking] = useState(false);
  const customers = useApi<{ id: string; name: string; currency?: string }[]>(picking ? '/api/customers' : null, { minimal: 'true' });
  const base = `/belgeler/kopyala?id=${encodeURIComponent(invoiceId)}`;
  return (
    <>
      <Button title="Proforma oluştur" icon="doc" variant="secondary" testID="doc-to-proforma" onPress={() => router.push(`${base}&proforma=1` as any)} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Aynı cariye kopyala" icon="copy" variant="secondary" style={{ flex: 1 }} testID="doc-copy-same"
          onPress={() => router.push(base as any)} />
        <Button title="Farklı cariye kopyala" icon="people" variant="secondary" style={{ flex: 1 }} testID="doc-copy-other"
          onPress={() => setPicking(true)} />
      </View>
      <Picker
        visible={picking}
        title="Hangi müşteriye?"
        items={(customers.data ?? []).filter(x => x.id !== customerId).map(x => ({ id: x.id, title: x.name, right: x.currency }))}
        loading={customers.isLoading}
        onPick={id => { setPicking(false); router.push(`${base}&customerId=${encodeURIComponent(id)}` as any); }}
        onClose={() => setPicking(false)}
      />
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
