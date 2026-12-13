import { Stack, useLocalSearchParams, useSegments } from 'expo-router';

import { StyleSheet, View } from 'react-native';

import { DocumentView } from '@/components/document-view';
import { Badge, Card, ErrorState, Loading, Section, T } from '@/components/ui';
import { money } from '@/core/format';
import { useTheme } from '@/hooks/use-theme';
import { useApi } from '@/core/query';
import { round2 } from '@shared/money';

type Purchase = {
  id: string; invoiceNo: string | null; date: string; currency: string; isReturn: boolean; total: number; notes: string | null;
  supplier: { id: string; name: string };
  incomingDocument?: { documentNo: string; matchedAt: string | null; lines: InvoiceLine[] | null } | null;
  purchaseMaterials: {
    kgAmount: number; pricePerKg: number | null; unit?: string | null;
    material?: { name: string; unit?: string | null } | null; product?: { name: string; code?: string | null } | null; subcontractor?: { name: string } | null;
  }[];
};

type InvoiceLine = { i: number; name: string; code: string | null; qty: number; unitCode: string | null; net: number; match?: { action: string } };

const UNIT: Record<string, string> = { KGM: 'kg', GRM: 'gr', TNE: 'ton', LTR: 'lt', MTR: 'metre', CMT: 'cm', MTK: 'm²', C62: 'adet', NIU: 'adet', H87: 'adet', PA: 'paket', PR: 'çift' };

/** Gelen e-faturanın kalemleri (salt okunur); hammaddeye eşleştirme web'den yapılır */
function InvoiceLines({ doc, currency }: { doc: NonNullable<Purchase['incomingDocument']>; currency: string }) {
  const c = useTheme();
  if (!doc.lines?.length) return null;
  const matched = !!doc.matchedAt;
  return (
    <Section title={`e-Fatura kalemleri (${doc.lines.length})`} action={<Badge label={matched ? 'Stoğa işlendi' : 'Eşleştirilmedi'} tone={matched ? 'success' : 'warning'} />}>
      <Card style={{ gap: 0, paddingVertical: 4 }} testID="einvoice-lines">
        {doc.lines.map((l, i) => (
          <View key={l.i} style={[styles.line, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontWeight: '500' }}>{l.name}</T>
              <T variant="small">
                {money(l.qty, '').trim().replace(/,00$/, '')} {UNIT[(l.unitCode || '').toUpperCase()] ?? l.unitCode ?? ''}
                {matched ? (l.match?.action === 'skip' || !l.match ? ' · stok dışı' : ' · stoğa girdi') : ''}
              </T>
            </View>
            <T variant="money">{money(l.net, currency)}</T>
          </View>
        ))}
        {!matched ? <T variant="small" style={{ paddingVertical: 8 }}>Kalemleri hammaddeye eşleştirmek için web’de alış detayını açın.</T> : null}
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({ line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 } });

export default function PurchaseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<Purchase>(`/api/purchases/${id}`);
  // Cariler sekmesinden açıldıysa yeni belge de orada açılır (geri tuşu cariye döner)
  const inCariler = (useSegments() as string[]).includes('cariler');
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Alış' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Alış' }} /><ErrorState message={(q.error as Error)?.message || 'Belge bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const p = q.data;
  const no = p.invoiceNo ?? 'Alış';
  return (
    <>
      <Stack.Screen options={{ title: no }} />
      <DocumentView
        refreshing={q.isRefetching}
        onRefresh={() => { void q.refetch(); }}
        doc={{
          title: p.isReturn ? 'Tedarikçiye İade' : 'Alış',
          number: no,
          date: p.date,
          partyLabel: 'Tedarikçi',
          partyName: p.supplier.name,
          partyHref: `/cariler/supplier/${p.supplier.id}`,
          currency: p.currency,
          lines: p.purchaseMaterials.map(m => ({
            code: m.product?.code,
            description: [m.material?.name ?? m.product?.name ?? '', m.subcontractor ? `(${m.subcontractor.name} deposuna)` : ''].filter(Boolean).join(' '),
            quantity: m.kgAmount,
            unit: m.material ? m.unit || m.material.unit || 'kg' : undefined,
            unitPrice: m.pricePerKg,
            total: round2(m.kgAmount * (m.pricePerKg ?? 0)),
          })),
          subtotal: Math.abs(p.total),
          total: Math.abs(p.total),
          notes: p.notes,
          extra: p.incomingDocument ? <InvoiceLines doc={p.incomingDocument} currency={p.currency} /> : undefined,
          manage: { editHref: `/belgeler/duzenle?type=alis&id=${p.id}`, deletePath: `/api/purchases/${p.id}` },
          followUp: p.isReturn ? undefined : {
            label: 'İade et',
            href: inCariler ? `/cariler/supplier/${p.supplier.id}/yeni?doc=purchaseReturn` : `/belgeler/yeni?kind=purchaseReturn&partyId=${p.supplier.id}`,
          },
        }}
      />
    </>
  );
}
