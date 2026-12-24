import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Button, Empty, ErrorState, Loading, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { useAuth, useCanDelete, useModuleOff, useOrderAccess, useProfile } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { printOrders, printProducts, shareOrdersPdf, shareProductsPdf } from '@/core/order-pdf';
import { DUE_LABEL, dueState, formatQty, sizeSummary, stageLabel, statusTone, type PortalOrder } from '@/core/portal';
import { REQUEST_LABEL } from '@/core/portal-orders';
import { summarizeByProduct, type ProductSummary } from '@shared/order-summary';
import { isShortClosed } from '@shared/order-timeline';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';

type Side = 'gelen' | 'verilen';
type Incoming = PortalOrder & {
  customer?: { id: string; name: string } | null;
  portalCustomer?: { email: string } | null;
  link?: { buyerCompany?: { name: string } | null } | null;
};
type Outgoing = PortalOrder & { link?: { sellerCompany: { name: string } } | null };

// Gelen: web "Gelen Siparişler" sekmeleri; Üretimde sekmesi kalıplama/boya/paketlemeyi de kapsar (sunucu)
const IN_TABS = [
  { key: 'ORDER_RECEIVED', label: 'Bekliyor' },
  { key: 'IN_PRODUCTION', label: 'Üretimde' },
  { key: 'READY_FOR_SHIPMENT', label: 'Hazır' },
  { key: 'SHIPPED', label: 'Sevk' },
  { key: 'CANCELLED', label: 'İptal' },
  { key: 'ALL', label: 'Tümü' },
] as const;
const OUT_TABS = [
  { key: 'active', label: 'Aktif' },
  { key: 'shipped', label: 'Sevk edilen' },
  { key: 'cancelled', label: 'İptal' },
  { key: 'all', label: 'Tümü' },
] as const;

// Siparişler: müşterilerden gelen (portal, bağlı SoleCost firmaları, elle) ve tedarikçilere verilen
export default function Siparisler() {
  const params = useLocalSearchParams<{ side?: Side }>();
  const access0 = useOrderAccess();
  // B-4: "Verilen siparişler" modülü kapalıysa yalnız gelen (gelen yoksa yine verilen görünür)
  const verilenOff = useModuleOff()('verilen');
  const access = verilenOff && access0.incoming ? { ...access0, outgoing: false } : access0;
  // Usta yalnız izinli tarafı görür: gelen (salt okunur) ve/veya verilen (hammadde siparişi)
  const [side, setSide] = useState<Side>(params.side === 'verilen' || !access.incoming ? 'verilen' : 'gelen');
  const both = access.incoming && access.outgoing;
  const current: Side = !access.incoming ? 'verilen' : !access.outgoing ? 'gelen' : side;
  const header = both ? <SideSwitch side={current} onChange={setSide} /> : null;
  return (
    <>
      <Stack.Screen options={{ title: 'Siparişler' }} />
      {current === 'gelen' ? <IncomingList header={header} /> : <OutgoingList header={header} />}
    </>
  );
}

function SideSwitch({ side, onChange }: { side: Side; onChange: (s: Side) => void }) {
  return <Segmented value={side} onChange={onChange} options={[{ value: 'gelen', label: 'Gelen' }, { value: 'verilen', label: 'Verilen' }]} />;
}

function Chips<K extends string>({ tabs, value, onChange }: { tabs: readonly { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const c = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {tabs.map(t => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={`order-tab-${t.key}`}
            style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
            <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{t.label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function OrderRowView({ o, title, sub, onPress, testID, showDue }: { o: PortalOrder; title: string; sub: string; onPress: () => void; testID: string; showDue?: boolean }) {
  const c = useTheme();
  const remaining = remainingText(o);
  // G-27 F-2: termin (onaylanan, yoksa istenen) geçti → kırmızı; bugün / 2 gün içinde → turuncu; kapanan siparişte yok
  const due = showDue && o.status !== 'SHIPPED' && o.status !== 'CANCELLED' ? dueState(o.confirmedDeliveryDate ?? o.requestedDeliveryDate) : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID}
      style={({ pressed }) => [styles.row, { backgroundColor: c.card, borderBottomColor: c.border },
        due ? { borderLeftWidth: 4, borderLeftColor: due === 'overdue' ? c.danger : c.warning } : null, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T style={{ fontWeight: '600' }} numberOfLines={1}>{title}</T>
        <T variant="small" numberOfLines={1}>{sub}</T>
        {due ? (
          <T variant="small" color={due === 'overdue' ? c.danger : c.warning} style={{ fontWeight: '600' }} testID={`${testID}-due`}>
            Termin {formatDate((o.confirmedDeliveryDate ?? o.requestedDeliveryDate)!)} · {DUE_LABEL[due]}
          </T>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <T variant="money">{formatQty(o.totalQuantity, o.unit)}</T>
        {remaining ? <T variant="small" color={remaining.partial ? c.warning : undefined} testID={`${testID}-remaining`}>{remaining.text}</T> : null}
        <Badge label={stageLabel(o)} tone={statusTone(o.status, o.confirmedAt)} />
        {/* B-7: kalanı kapatılmış (eksik gönderilmiş) sipariş */}
        {o.openRequest ? <Badge label={REQUEST_LABEL[o.openRequest]} tone="warning" testID={`${testID}-request`} /> : null}
        {o.unreadMessages ? <Badge label={`${o.unreadMessages} yeni mesaj`} tone="primary" testID={`${testID}-unread`} /> : null}
        {isShortClosed(o.status, o.remainingQty) ? <Badge label="Eksik kapandı" tone="warning" testID={`${testID}-short`} /> : null}
      </View>
    </Pressable>
  );
}

/** G-25: açık gelen siparişte kalan (sipariş − sevk edilen) ve kalan için hammadde kg; kısmi sevkte vurgulu */
function remainingText(o: PortalOrder): { text: string; partial: boolean } | null {
  if (o.status === 'SHIPPED' || o.status === 'CANCELLED' || o.remainingQty == null) return null;
  const kg = o.remainingKg != null && o.unit !== 'kg'
    ? ` · ${Number(o.remainingKg).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg` : '';
  return { text: `Kalan ${formatQty(o.remainingQty, o.unit)}${kg}`, partial: o.remainingQty < o.totalQuantity };
}

/** Ürün bazlı satır: toplam miktar, sipariş/müşteri sayısı; dokununca beden toplamı ve siparişler */
function ProductRowView({ s, open, onToggle }: { s: ProductSummary; open: boolean; onToggle: () => void }) {
  const c = useTheme();
  const sizes = sizeSummary(s.sizeDistribution);
  return (
    <View style={{ backgroundColor: c.card, borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={`product-sum-${s.key}`}
        style={({ pressed }) => [styles.row, { borderBottomWidth: 0 }, pressed && { opacity: 0.6 }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T style={{ fontWeight: '600' }} numberOfLines={1}>{s.productCode ? `${s.productCode} · ` : ''}{s.productName || 'Ürün'}</T>
          <T variant="small" numberOfLines={1}>
            {s.orderCount} sipariş · {s.customers.length} müşteri{s.earliestDue ? ` · termin ${formatDate(s.earliestDue)}` : ''}
          </T>
        </View>
        <T variant="money">{formatQty(s.totalQuantity, s.unit)}</T>
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 6 }}>
          {sizes ? <T variant="small">Bedenler: {sizes}</T> : null}
          {s.orders.map(o => (
            <Pressable key={o.orderNo} onPress={() => (o.id ? router.push(`/siparis/gelen/${o.id}`) : undefined)} accessibilityRole="link"
              style={({ pressed }) => [styles.subRow, { borderTopColor: c.border }, pressed && { opacity: 0.6 }]}>
              <T variant="small" style={{ flex: 1 }} numberOfLines={1}>{o.orderNo} · {o.customer || '—'}</T>
              <T variant="small" style={{ fontWeight: '600' }}>{formatQty(o.quantity, s.unit)}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function IncomingList({ header }: { header: React.ReactNode }) {
  const c = useTheme();
  const profile = useProfile();
  const [tab, setTab] = useState<(typeof IN_TABS)[number]['key']>('ORDER_RECEIVED');
  const q = useApi<Incoming[]>('/api/orders', { status: tab, from: '2000-01-01' });
  // Salt okunur (usta): yeni sipariş yok; sipariş detayında durum/sevkiyat/iptal de gizli
  const { edit } = useOrderAccess();
  const { user } = useAuth();
  const qc = useQueryClient();
  const canDelete = useCanDelete();
  const [busy, setBusy] = useState<'pdf' | 'print' | 'purge' | null>(null);
  // G-14: İptal sekmesinde yönetici, bağlı kaydı olmayan iptal edilmiş siparişleri kalıcı siler
  const purgeCancelled = async () => {
    if (!(await confirm('İptal edilenler temizlensin mi?', 'İptal edilmiş siparişler kalıcı silinir. Sevkiyatı ya da satışı olanlar silinmez.', 'Temizle', true))) return;
    setBusy('purge');
    try {
      const r = await api<{ deleted: number; skipped?: { orderNo: string; reason: string }[] }>('/api/orders/purge-cancelled', { method: 'POST' });
      await qc.invalidateQueries();
      const skipped = r.skipped ?? [];
      notify(`${r.deleted} sipariş kalıcı silindi`, skipped.length ? `Silinmeyenler:\n${skipped.map(x => `${x.orderNo}: ${x.reason}`).join('\n')}` : '', 'success');
    } catch (e: any) { notify('Temizlenemedi', e?.message ?? '', 'error'); } finally { setBusy(null); }
  };
  // Görünüm: sipariş sipariş ya da ürün bazında (hangi üründen toplam ne kadar)
  const [view, setView] = useState<'order' | 'product'>('order');
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const summary = useMemo(() => (view === 'product' ? summarizeByProduct(rows) : []), [rows, view]);
  // Sekmedeki siparişlerin föyü: "Bekleyen siparişler", "Üretimdeki siparişler"...
  // Al-sat firmasında üretim yok: "Üretimde" yerine "Hazırlanıyor"
  const tabs = IN_TABS.map(t => (t.key === 'IN_PRODUCTION' && profile.stages === 'goods' ? { ...t, label: 'Hazırlanıyor' } : t));
  const tabLabel = tabs.find(t => t.key === tab)?.label ?? '';
  const baseTitle = tab === 'ALL' ? 'Siparişler' : tab === 'ORDER_RECEIVED' ? 'Bekleyen siparişler' : `${tabLabel} siparişler`;
  const listTitle = view === 'product' ? `${baseTitle} — ürün bazında` : baseTitle;
  const output = async (kind: 'pdf' | 'print') => {
    setBusy(kind);
    try {
      const opts = { title: listTitle, companyName: user?.type === 'staff' ? user.companyName : null };
      if (view === 'product') {
        if (kind === 'pdf') await shareProductsPdf(summary, opts); else await printProducts(summary, opts);
      } else if (kind === 'pdf') await shareOrdersPdf(rows, opts); else await printOrders(rows, opts);
    } catch (e: any) {
      notify(kind === 'pdf' ? 'PDF oluşturulamadı' : 'Yazdırılamadı', e?.message ?? '');
    } finally {
      setBusy(null);
    }
  };
  const data: (Incoming | ProductSummary)[] = q.isLoading || q.error ? [] : view === 'product' ? summary : rows;
  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: c.background }}
      data={data}
      keyExtractor={x => ('key' in x ? `p-${x.key}` : x.id)}
      ListHeaderComponent={(
        <View style={{ padding: 16, gap: 12 }}>
          {header}
          {edit ? (
            <Button title="Yeni sipariş" icon="plus" onPress={() => router.push('/siparis/yeni')} testID="order-new" />
          ) : null}
          <DueToday />
          <Chips tabs={tabs} value={tab} onChange={setTab} />
          {canDelete && tab === 'CANCELLED' && rows.length ? (
            <Button title="İptal edilenleri temizle" icon="trash" variant="ghost" loading={busy === 'purge'} disabled={!!busy}
              onPress={() => { void purgeCancelled(); }} testID="orders-purge-cancelled" />
          ) : null}
          <Segmented value={view} onChange={v => { setView(v); setOpen(null); }}
            options={[{ value: 'order', label: 'Sipariş' }, { value: 'product', label: 'Ürün bazında' }]} />
          {rows.length ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={`PDF (${rows.length})`} icon="pdf" variant="secondary" style={{ flex: 1 }} loading={busy === 'pdf'}
                disabled={!!busy} onPress={() => { void output('pdf'); }} testID="orders-pdf" />
              <Button title="Yazdır" icon="doc" variant="secondary" style={{ flex: 1 }} loading={busy === 'print'}
                disabled={!!busy} onPress={() => { void output('print'); }} testID="orders-print" />
            </View>
          ) : null}
        </View>
      )}
      ListEmptyComponent={q.isLoading ? <Loading /> : q.error
        ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
        : <Empty message="Bu sekmede sipariş yok." />}
      renderItem={({ item }) => {
        if ('key' in item) {
          return <ProductRowView s={item} open={open === item.key} onToggle={() => setOpen(k => (k === item.key ? null : item.key))} />;
        }
        const o = item;
        const source = o.link ? `SoleCost · ${o.link.buyerCompany?.name ?? ''}` : o.portalCustomer ? 'Portal' : '';
        return (
          <OrderRowView
            o={o}
            testID={`in-order-${o.id}`}
            showDue
            title={`${o.orderNo} · ${o.customer?.name ?? '—'}`}
            sub={[formatDate(o.createdAt), source].filter(Boolean).join(' · ')}
            onPress={() => router.push(`/siparis/gelen/${o.id}`)}
          />
        );
      }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
    />
  );
}

type PendingOrder = { id: string; orderNo: string; customerName: string; totalQuantity: number; unit?: string | null; isOverdue: boolean; isDueToday: boolean };

/** G-27 F-2: termini bugün olan ya da geçen açık siparişler (sekmeden bağımsız), web "Bugün sevk edilecekler" */
function DueToday() {
  const c = useTheme();
  const q = useApi<{ orders: PendingOrder[] }>('/api/dashboard/pending-orders', undefined, { retry: false });
  const due = (q.data?.orders ?? []).filter(o => o.isOverdue || o.isDueToday);
  if (!due.length) return null;
  return (
    <View style={[styles.due, { borderColor: c.warning, backgroundColor: c.card }]} testID="orders-due-today">
      <T style={{ fontWeight: '700' }} color={c.warning}>Bugün sevk edilecekler ({due.length})</T>
      {due.slice(0, 8).map(o => (
        <Pressable key={o.id} onPress={() => router.push(`/siparis/gelen/${o.id}`)} accessibilityRole="link" testID={`due-today-${o.id}`}
          style={({ pressed }) => [styles.dueRow, { borderTopColor: c.border }, pressed && { opacity: 0.6 }]}>
          <T style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>{o.orderNo}{o.customerName && o.customerName !== '—' ? ` · ${o.customerName}` : ''}</T>
          <T variant="small">{formatQty(o.totalQuantity, o.unit)}</T>
          <T variant="small" style={{ fontWeight: '700', width: 54, textAlign: 'right' }} color={o.isOverdue ? c.danger : c.warning}>{o.isOverdue ? 'Gecikti' : 'Bugün'}</T>
        </Pressable>
      ))}
      {due.length > 8 ? <T variant="small">+{due.length - 8} sipariş daha</T> : null}
    </View>
  );
}

function OutgoingList({ header }: { header: React.ReactNode }) {
  const c = useTheme();
  const [tab, setTab] = useState<(typeof OUT_TABS)[number]['key']>('active');
  const q = useApi<Outgoing[]>('/api/network/orders');
  const { newMaterialOrder } = useOrderAccess();
  const rows = (q.data ?? []).filter(o => tab === 'all' ? true : tab === 'shipped' ? o.status === 'SHIPPED'
    : tab === 'cancelled' ? o.status === 'CANCELLED' : o.status !== 'SHIPPED' && o.status !== 'CANCELLED');
  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: c.background }}
      data={q.isLoading || q.error ? [] : rows}
      keyExtractor={o => o.id}
      ListHeaderComponent={(
        <View style={{ padding: 16, gap: 12 }}>
          {header}
          {newMaterialOrder ? (
            <Button title="Yeni hammadde siparişi" icon="plus" onPress={() => router.push('/siparis/hammadde')} testID="material-order-new" />
          ) : null}
          <Chips tabs={OUT_TABS} value={tab} onChange={setTab} />
        </View>
      )}
      ListEmptyComponent={q.isLoading ? <Loading /> : q.error
        ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
        : <Empty message="Bu sekmede sipariş yok." />}
      renderItem={({ item: o }) => (
        <OrderRowView
          o={o}
          testID={`out-order-${o.id}`}
          title={`${o.orderNo} · ${o.link?.sellerCompany.name ?? '—'}`}
          sub={formatDate(o.createdAt)}
          onPress={() => router.push(`/siparis/verilen/${o.id}`)}
        />
      )}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
    />
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth },
  due: { borderWidth: 1.5, borderRadius: 12, padding: 12, gap: 6 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
