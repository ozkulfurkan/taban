import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useIsManager } from '@/core/network';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Button, Card, ErrorState, ListRow, Loading, Screen, Section, T } from '@/components/ui';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/core/api';
import { useCanDelete, useCanSee, useCanWrite } from '@/core/auth';
import { partyPaymentRows, type PartyCekInput } from '@/core/cek';
import { confirm, notify } from '@/core/dialog';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useLinkSheet } from '@/components/link-sheet';
import type { PartyKind } from '@/core/statement';
import { useTheme } from '@/hooks/use-theme';
import { RiskBar } from '@/components/customer-insights';
import { PartyReminders } from '@/components/reminders';

type Doc = { id: string; invoiceNo: string | null; date: string; total: number; currency?: string | null; isReturn?: boolean; status?: string };
type Payment = { id: string; date: string; amount: number; method?: string | null; notes?: string | null; currency?: string | null };
// Cari detay API'si: müşteride satışlar (invoices) ve iadeler (returns) ayrı, tedarikçide alışlar iadeleriyle birlikte (purchases)
type Party = {
  id: string; name: string; currency: string; phone?: string | null; email?: string | null; address?: string | null; balance: number;
  isForeign?: boolean; country?: string | null; city?: string | null;
  invoices?: Doc[]; returns?: Doc[]; purchases?: Doc[]; payments?: Payment[];
  /** Müşteriden alınan çekler (yalnız müşteride) */
  cekler?: PartyCekInput[];
  /** Risk limiti (müşteri dövizinde) ve risk: bakiye + tahsil edilmemiş çekler */
  riskLimit?: number | null; risk?: number; pendingCheques?: number;
};
type ListKey = 'docs' | 'returns' | 'payments';

export default function PartyDetail() {
  const c = useTheme();
  const canWrite = useCanWrite();
  // G-15: firma koduyla bağlantı isteği yalnız firma sahibi / yöneticide
  const manager = useIsManager();
  const { kind, id } = useLocalSearchParams<{ kind: PartyKind; id: string }>();
  const k: PartyKind = kind === 'supplier' ? 'supplier' : 'customer';
  const party = useApi<Party>(`/api/${k === 'customer' ? 'customers' : 'suppliers'}/${id}`);
  const linkSheet = useLinkSheet(k, id, party.data?.name ?? '', canWrite);
  const canDelete = useCanDelete();
  // Numune izni: web ile aynı (numune ya da sipariş izni)
  const seesSampleList = useCanSee('samples');
  const seesOrders = useCanSee('orders');
  const seesSamples = seesSampleList || seesOrders;
  const qc = useQueryClient();
  // Firma ağı: tedarikçi bağlıysa sipariş verilir; iki tarafta da karşı ekstre görülebilir
  const links = useApi<{
    asBuyer: { id: string; status: string; sellerCompany: { name: string } }[];
    asSeller: { id: string; status: string; sellerCustomerId: string | null; buyerCompany: { name: string } }[];
  }>('/api/network/links', k === 'supplier' ? { supplierId: id } : { customerId: id });
  const activeLink = k === 'supplier' ? links.data?.asBuyer.find(l => l.status === 'ACTIVE') : undefined;
  const sellerLink = k === 'customer' ? links.data?.asSeller.find(l => l.status === 'ACTIVE' && l.sellerCustomerId === id) : undefined;
  const counterLinkId = activeLink?.id ?? sellerLink?.id;
  // En son bağlantı isteği (yanıt sırası yeniden eskiye): bekliyor / reddedildi durumu gösterilir
  const lastLink = k === 'supplier' ? links.data?.asBuyer[0] : undefined;
  const archive = async () => {
    const what = k === 'customer' ? 'Müşteri' : 'Tedarikçi';
    if (!(await confirm(`${what} silinsin mi?`, `"${party.data?.name}" listelerden kaldırılır. Belgeleri ve ödemeleri silinmez; ekstrede görünmeye devam eder.`, 'Sil', true))) return;
    try {
      await api(`/api/${k === 'customer' ? 'customers' : 'suppliers'}/${id}`, { method: 'DELETE' });
      await qc.invalidateQueries();
      router.back();
      notify(`${what} silindi`, party.data?.name ?? '');
    } catch (e: any) { notify('Silinemedi', e?.message ?? ''); }
  };
  const [list, setList] = useState<ListKey | null>(null);
  // B-5: Tahsilat Al / Ödeme Yap doğrudan forma gider (kasa cari dövizinde otomatik seçili);
  // borç/alacak fişi "Diğer" menüsünde
  const [payOpen, setPayOpen] = useState(false);

  if (party.isLoading) return <><Stack.Screen options={{ title: k === 'customer' ? 'Müşteri' : 'Tedarikçi' }} /><Loading /></>;
  if (party.error || !party.data) return <><Stack.Screen options={{ title: k === 'customer' ? 'Müşteri' : 'Tedarikçi' }} /><ErrorState message={(party.error as Error)?.message || 'Cari bulunamadı'} onRetry={() => party.refetch()} /></>;
  const p = party.data;
  const cur = p.currency || 'TRY';
  const docs = k === 'customer' ? (p.invoices ?? []) : (p.purchases ?? []).filter(d => !d.isReturn);
  const returns = k === 'customer' ? (p.returns ?? []) : (p.purchases ?? []).filter(d => d.isReturn);
  const payments = partyPaymentRows(p.payments ?? [], p.cekler ?? [], cur, formatDate);
  const docPath = k === 'customer' ? 'satis' : 'alis';
  const lists: { key: ListKey; label: string; count: number }[] = [
    { key: 'docs', label: k === 'customer' ? 'Satışlar' : 'Alışlar', count: docs.length },
    { key: 'returns', label: 'İadeler', count: returns.length },
    { key: 'payments', label: 'Ödemeler', count: payments.length },
  ];
  const settled = Math.abs(p.balance) < 0.005;
  const positiveIsGood = k === 'customer';
  const balanceNote = settled ? 'Hesap kapalı'
    : k === 'customer' ? (p.balance > 0 ? 'Müşteriden alacağınız' : 'Müşteriye borcunuz')
    : (p.balance > 0 ? 'Tedarikçiye borcunuz' : 'Tedarikçiden alacağınız');

  return (
    <>
      <Stack.Screen options={{ title: p.name }} />
      <Screen refreshing={party.isRefetching} onRefresh={() => { void party.refetch(); }}>
        <Card style={{ backgroundColor: c.strong, borderColor: c.strong }}>
          <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>Bakiye</T>
          <T variant="moneyLarge" color={c.strongText} testID="party-balance">{money(p.balance, cur)}</T>
          <T variant="small" color={settled ? c.strongText : (p.balance > 0) === positiveIsGood ? c.strongPositive : c.strongNegative}>{balanceNote}</T>
        </Card>
        {k === 'customer' && p.riskLimit ? (
          <Card><RiskBar limit={p.riskLimit} risk={p.risk ?? p.balance} currency={cur} /></Card>
        ) : null}

        <View style={styles.actions}>
          {canWrite ? (
            <Button
              title={k === 'customer' ? 'Tahsilat Al' : 'Ödeme Yap'}
              icon={k === 'customer' ? 'arrowDown' : 'arrowUp'}
              onPress={() => router.push(`/cariler/${k}/${id}/hareket`)}
              style={styles.action}
              testID="party-payment"
            />
          ) : null}
          {canWrite ? (
            <Button
              title={k === 'customer' ? 'Satış' : 'Alış'}
              icon="plus"
              variant="secondary"
              onPress={() => router.push(`/cariler/${k}/${id}/yeni`)}
              style={styles.action}
              testID="party-new-doc"
            />
          ) : null}
          {canWrite && k === 'customer' ? (
            <Button
              title="Çek al"
              icon="cheque"
              variant="secondary"
              onPress={() => router.push(`/cekler/yeni?customerId=${id}`)}
              style={styles.action}
              testID="party-new-cek"
            />
          ) : null}
          {canWrite ? (
            <Button
              title="Diğer"
              icon="doc"
              variant="secondary"
              onPress={() => setPayOpen(true)}
              style={styles.action}
              testID="party-more"
            />
          ) : null}
          {canWrite && k === 'customer' ? (
            <Button
              title="Sipariş al"
              icon="orders"
              variant="secondary"
              onPress={() => router.push(`/siparis/yeni?customerId=${id}`)}
              style={styles.action}
              testID="party-new-order"
            />
          ) : null}
          <Button title="Ekstre" icon="doc" variant="secondary" onPress={() => router.push(`/cariler/${k}/${id}/ekstre`)} style={styles.action} />
          <Button title="Makbuzlar" icon="doc" variant="secondary" onPress={() => router.push(`/cariler/${k}/${id}/makbuzlar`)} style={styles.action} testID="party-receipts" />
          {k === 'customer' && seesSamples ? (
            <Button title="Numuneler" icon="send" variant="secondary" style={styles.action} testID="party-samples"
              onPress={() => router.push(`/numune?customerId=${id}`)} />
          ) : null}
          {counterLinkId ? (
            <Button title="Karşı ekstre" icon="doc" variant="secondary" style={styles.action} testID="party-counter-statement"
              onPress={() => router.push(`/cariler/${k}/${id}/ekstre?link=${counterLinkId}`)} />
          ) : null}
          <Button title="Link Gönder" icon="link" variant="secondary" onPress={linkSheet.open} loading={linkSheet.busy} style={styles.action} testID="party-link" />
          {canWrite && k === 'customer' ? (
            <Button title="Portal / davet" icon="people" variant="secondary" style={styles.action} testID="party-portal"
              onPress={() => router.push(`/cariler/customer/${id}/portal`)} />
          ) : null}
          {canWrite && activeLink ? (
            <Button title="Sipariş ver" icon="cart" variant="secondary" style={styles.action} testID="party-network-order"
              onPress={() => router.push(`/siparis/ver?linkId=${activeLink.id}&name=${encodeURIComponent(activeLink.sellerCompany.name)}`)} />
          ) : null}
          {canWrite ? (
            <Button title="Düzenle" icon="edit" variant="secondary" style={styles.action} testID="party-edit"
              onPress={() => router.push(`/cariler/${k}/form?id=${id}`)} />
          ) : null}
          {canDelete ? (
            <Button title="Sil" icon="trash" variant="ghost" style={styles.action} testID="party-delete" onPress={() => { void archive(); }} />
          ) : null}
        </View>

        {sellerLink ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.successSoft, borderColor: c.successSoft }} testID="party-link-status">
            <Icon name="link" color={c.success} />
            <T style={{ flex: 1 }}>{'SoleCost\'ta bağlı: '}<T style={{ fontWeight: '700' }}>{sellerLink.buyerCompany.name}</T></T>
          </Card>
        ) : null}

        {/* Firma ağı: tedarikçi SoleCost kullanıyorsa firma koduyla bağlanır, onaylanınca sipariş verilir */}
        {k === 'supplier' && links.data ? (
          activeLink ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.successSoft, borderColor: c.successSoft }} testID="party-link-status">
              <Icon name="link" color={c.success} />
              <T style={{ flex: 1 }}>{'SoleCost\'ta bağlı: '}<T style={{ fontWeight: '700' }}>{activeLink.sellerCompany.name}</T></T>
            </Card>
          ) : lastLink?.status === 'PENDING' ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.warningSoft, borderColor: c.warningSoft }} testID="party-link-status">
              <Icon name="link" color={c.warning} />
              <T style={{ flex: 1 }}>{lastLink.sellerCompany.name} bağlantı isteğinizi henüz onaylamadı.</T>
            </Card>
          ) : manager ? (
            <Card onPress={() => router.push(`/cariler/supplier/${id}/bagla`)} testID="party-link-code"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="link" color={c.primary} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '600' }} color={c.primary}>Firma koduyla bağla</T>
                <T variant="small">
                  {lastLink?.status === 'REJECTED'
                    ? `${lastLink.sellerCompany.name} önceki isteği reddetti. Yeniden istek gönderebilirsiniz.`
                    : 'Tedarikçiniz SoleCost kullanıyorsa kataloğundan doğrudan sipariş verin.'}
                </T>
              </View>
              <Icon name="chevron" size={14} />
            </Card>
          ) : null
        ) : null}

        <PartyReminders party={{ kind: k, id: p.id, name: p.name, currency: cur }} />

        {(p.phone || p.email || p.address || p.isForeign) ? (
          <Section title="İletişim">
            <Card style={{ padding: 0, gap: 0 }}>
              {p.phone ? <ListRow title={p.phone} subtitle="Telefon" onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, '')}`)} /> : null}
              {p.email ? <ListRow title={p.email} subtitle="E-posta" onPress={() => Linking.openURL(`mailto:${p.email}`)} /> : null}
              {p.address ? <ListRow title={p.address} subtitle="Adres" /> : null}
              {p.isForeign ? <ListRow title={[p.city, p.country].filter(Boolean).join(' / ') || '—'} subtitle="Yurt dışı müşteri (ihracat)" testID="party-foreign" /> : null}
            </Card>
          </Section>
        ) : null}

        {/* Satış/alış, iade ve ödemeler ayrı listelenir; hepsi bir arada yalnızca ekstrede */}
        <View style={styles.lists}>
          {lists.map(l => (
            <Button
              key={l.key}
              title={l.count ? `${l.label} ${l.count}` : l.label}
              variant={list === l.key ? 'primary' : 'secondary'}
              onPress={() => setList(v => (v === l.key ? null : l.key))}
              style={{ flex: 1 }}
              testID={`party-list-${l.key}`}
            />
          ))}
        </View>

        {list ? (
          <Card style={{ padding: 0, gap: 0 }}>
            {list === 'payments' ? (
              payments.length === 0 ? <Empty text="Ödeme kaydı yok." /> : payments.map(pm => (
                <ListRow
                  key={pm.id}
                  title={pm.title}
                  subtitle={pm.subtitle}
                  right={money(pm.amount, pm.currency)}
                  rightSub={pm.note}
                  testID={pm.kind === 'cek' ? `party-cek-${pm.id.slice(4)}` : `party-payment-${pm.id}`}
                  onPress={pm.kind === 'cek' ? () => router.push('/cekler') : canWrite ? () => router.push(`/cariler/${k}/${id}/hareket?paymentId=${pm.id}`) : undefined}
                />
              ))
            ) : (() => {
              const rows = list === 'docs' ? docs : returns;
              if (rows.length === 0) return <Empty text={list === 'returns' ? 'İade kaydı yok.' : k === 'customer' ? 'Satış kaydı yok.' : 'Alış kaydı yok.'} />;
              return rows.map(d => (
                <ListRow
                  key={d.id}
                  title={d.invoiceNo || (k === 'customer' ? 'Fatura' : 'Alış')}
                  subtitle={formatDate(d.date)}
                  right={money(Math.abs(d.total), d.currency || cur)}
                  onPress={() => router.push(`/cariler/${docPath}/${d.id}`)}
                />
              ));
            })()}
          </Card>
        ) : null}
      </Screen>
      <Sheet
        visible={payOpen}
        onClose={() => setPayOpen(false)}
        title="Diğer işlemler"
        description={p.name}
        actions={[
          { label: 'Alacak fişi', icon: 'doc', testID: 'pay-credit-note',
            onPress: () => router.push(`/cariler/${k}/${id}/fis?tip=${encodeURIComponent('Alacak Fişi')}`) },
          { label: 'Borç fişi', icon: 'doc', testID: 'pay-debit-note',
            onPress: () => router.push(`/cariler/${k}/${id}/fis?tip=${encodeURIComponent('Borç Fişi')}`) },
        ]}
      />
      {linkSheet.sheet}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <View style={{ padding: 16 }}><T variant="small">{text}</T></View>;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '40%' },
  lists: { flexDirection: 'row', gap: 8 },
});
