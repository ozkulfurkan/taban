import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EDocCard } from '@/components/edoc-card';
import { Sheet } from '@/components/sheet';
import { Button, Card, ErrorState, Field, Loading, Screen, Section, T } from '@/components/ui';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useCanDelete, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { sizesLine, type SavedLine } from '@/core/dispatch';
import { printDispatch, shareDispatchPdf } from '@/core/dispatch-pdf';
import { GIB_DESPATCH_DELETE_CONFIRM, isLocked, type EDoc } from '@/core/einvoice';
import { fmt, formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { leftTexts, qtyTotalText } from '@shared/dispatch-print-html';
import { formatQty } from '@shared/order-units';

type Fis = {
  id: string; no: string; date: string; status: string; customerId: string; carrier: string | null; vehiclePlate: string | null; driverName: string | null;
  notes: string | null; currency: string; vatRate: number | null; total: number | null; canPrice: boolean;
  customer: { name: string }; invoice: { id: string; invoiceNo: string } | null;
  lines: (SavedLine & { invoiced?: boolean })[];
  shipments: { orderId: string; order: { orderNo: string } | null }[];
  left: { orderNo: string; qty: number; unit: string; sizes?: Record<string, number> | null; closed?: boolean }[];
  edocument: EDoc | null; printSettings?: Record<string, unknown> | null;
} & Record<string, unknown>;

// Sevk fişi detayı: yazdır / PDF paylaş, cariye işle (eksik fiyatla), düzenle, sil, e-İrsaliye durumu
export default function SevkFisi() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const canDelete = useCanDelete();
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const q = useApi<Fis>(`/api/dispatches/${id}`);
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  // Yeni kaydedilen fişte yazdır / paylaş seçeneği kendiliğinden açılır (web'deki önizleme gibi)
  const opened = useRef(false);
  useEffect(() => { if (yeni && q.data && !opened.current) { opened.current = true; setPrintOpen(true); } }, [yeni, q.data]);

  if (q.isLoading) return <><Stack.Screen options={{ title: 'Sevk fişi' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Sevk fişi' }} /><ErrorState message={(q.error as Error)?.message || 'Sevk fişi bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const d = q.data;
  const locked = isLocked(d.edocument);
  const orders = Array.from(new Map((d.shipments ?? []).map(s => [s.orderId, s.order?.orderNo ?? ''])).entries());
  const left = leftTexts(d.left);
  const missing = d.lines.map((l, i) => ({ l, i })).filter(x => x.l.unitPrice == null && !x.l.invoiced);
  const refresh = async () => { await qc.invalidateQueries(); };

  const run = async (fn: () => Promise<unknown>, fail: string) => {
    try { await fn(); } catch (e: any) { notify(fail, e?.message ?? '', 'error'); }
  };
  const post = async () => {
    setBusy(true);
    try {
      const body = { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim()).map(([k, v]) => [k, parseAmountInput(v)])) };
      const r = await api<{ invoice: { invoiceNo: string } }>(`/api/dispatches/${d.id}/post`, { method: 'POST', body });
      await refresh();
      notify('Cariye işlendi', r.invoice?.invoiceNo ?? '', 'success');
    } catch (e: any) { notify('Cariye işlenemedi', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };
  const remove = async () => {
    const warn = d.invoice
      ? `${d.no} silinecek. Bağlı satış (${d.invoice.invoiceNo}) cari hesaptan silinir, stok geri eklenir ve sipariş sevkiyatı geri alınır.`
      : `${d.no} silinecek ve sipariş sevkiyatı geri alınacak.`;
    const ok = locked
      ? await confirm(GIB_DESPATCH_DELETE_CONFIRM.title, `${GIB_DESPATCH_DELETE_CONFIRM.message}\n\n${warn}`, GIB_DESPATCH_DELETE_CONFIRM.yes, true)
      : await confirm('Sevk fişi silinsin mi?', warn, 'Sil', true);
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/dispatches/${d.id}`, { method: 'DELETE', query: locked ? { gibDeleted: '1' } : undefined });
      await refresh();
      router.back();
      notify('Sevk fişi silindi', d.no, 'success');
    } catch (e: any) { notify('Silinemedi', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: d.no }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        <Card style={{ gap: 6 }} testID="sv-head">
          <T style={{ fontWeight: '700' }}>{d.customer?.name}</T>
          <T variant="small">{formatDate(d.date)}{[d.carrier, d.vehiclePlate, d.driverName].filter(Boolean).length ? ` · ${[d.carrier, d.vehiclePlate, d.driverName].filter(Boolean).join(' · ')}` : ''}</T>
          {d.invoice ? (
            <Pressable disabled={!d.canPrice} onPress={() => router.push(`/belgeler/satis/${d.invoice!.id}`)} accessibilityRole="link" testID="sv-invoice">
              <T color={c.success} style={{ fontWeight: '600' }}>✓ Cariye işlendi · {d.invoice.invoiceNo}</T>
            </Pressable>
          ) : <T color={c.warning} style={{ fontWeight: '600' }} testID="sv-draft">Cariye işlenmedi</T>}
          {orders.length ? (
            <View style={styles.wrap}>
              <T variant="small">Siparişler: </T>
              {orders.map(([oid, no]) => (
                <Pressable key={oid} onPress={() => router.push(`/siparis/gelen/${oid}`)} accessibilityRole="link" hitSlop={6}>
                  <T variant="small" color={c.primary} style={{ fontWeight: '600', marginRight: 10 }}>{no}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {d.notes ? <T variant="small">Not: {d.notes}</T> : null}
        </Card>

        <View style={styles.actions}>
          <Button title="Yazdır" icon="doc" onPress={() => { void run(() => printDispatch(d), 'Yazdırılamadı'); }} style={styles.action} testID="sv-print" />
          <Button title="PDF paylaş" icon="pdf" variant="secondary" onPress={() => { void run(() => shareDispatchPdf(d), 'PDF oluşturulamadı'); }} style={styles.action} testID="sv-pdf" />
        </View>

        <Section title="Kalemler">
          <Card style={{ gap: 10 }} testID="sv-lines">
            {d.lines.map((l, i) => (
              <View key={i} style={{ gap: 2 }}>
                <View style={styles.between}>
                  <T style={{ fontWeight: '600', flex: 1 }} numberOfLines={2}>{[l.code, l.name].filter(Boolean).join(' · ')}{l.color ? ` · ${l.color}` : ''}</T>
                  <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatQty(l.qty, l.unit ?? 'çift')}</T>
                </View>
                {sizesLine(l.sizes) ? <T variant="small">{sizesLine(l.sizes)}</T> : null}
                {d.canPrice && l.unitPrice != null ? <T variant="small">{fmt(l.unitPrice)} × {formatQty(l.qty, l.unit ?? 'çift')} = {fmt(l.unitPrice * l.qty)} {d.currency}</T> : null}
                {l.invoiced ? <T variant="small" color={c.textMuted}>Sipariş daha önce satışa çevrildi</T> : null}
              </View>
            ))}
            <T style={{ fontSize: 20, fontWeight: '700' }} testID="sv-total-qty">Toplam {qtyTotalText(d.lines.map(l => ({ ...l, unit: l.unit ?? 'çift' })))}</T>
            {d.canPrice && d.total != null ? <T style={{ fontWeight: '600' }}>Genel toplam (KDV %{d.vatRate ?? 0} dahil) {fmt(d.total)} {d.currency}</T> : null}
            {left.length ? <T variant="small" testID="sv-left">Siparişte kalan: {left.join(' · ')}</T> : null}
          </Card>
        </Section>

        {d.edocument ? <EDocCard doc={d.edocument} /> : null}

        {!d.invoice && d.status !== 'CANCELLED' && canWrite ? (
          d.canPrice ? (
            <Section title="Cari hesap">
              {missing.map(({ l, i }) => (
                <Field key={i} label={`${l.name} · birim fiyat (${d.currency})`} value={prices[i] ?? ''} keyboardType="decimal-pad" placeholder="Fiyat girin"
                  onChangeText={v => setPrices(p => ({ ...p, [i]: formatAmountInput(v) }))} testID={`sv-missing-price-${i}`} />
              ))}
              <Button title="Cari hesaba işle" icon="check" onPress={() => { void post(); }} loading={busy}
                disabled={missing.some(({ i }) => !(parseAmountInput(prices[i] ?? '') > 0))} testID="sv-post-now" />
            </Section>
          ) : <T variant="small">Bu fiş cariye işlenmedi. Fiyat yetkisi olan bir yönetici fişi açıp &quot;Cari hesaba işle&quot; diyebilir.</T>
        ) : null}

        {canWrite && (d.canPrice || !d.invoice) ? (
          <View style={styles.actions}>
            {!locked ? <Button title="Düzenle" icon="edit" variant="secondary" onPress={() => router.push({ pathname: '/sevkiyat/duzenle', params: { id: d.id } })} style={styles.action} testID="sv-edit" /> : null}
            {canDelete ? <Button title={locked ? 'Sil (GİB portalında silindiyse)' : 'Sil'} icon="trash" variant="ghost" onPress={() => { void remove(); }} loading={busy} style={styles.action} testID="sv-delete" /> : null}
          </View>
        ) : null}
        {locked ? <T variant="small" color={c.textSecondary}>e-İrsaliyesi gönderilen sevk fişi düzenlenemez.</T> : null}
      </Screen>

      <Sheet visible={printOpen} onClose={() => setPrintOpen(false)} title="Sevk fişi kaydedildi" description={`${d.no} · ${d.customer?.name ?? ''}`}
        actions={[
          { label: 'WhatsApp’tan gönder', icon: 'share', onPress: () => { void run(() => shareDispatchPdf(d), 'PDF oluşturulamadı'); }, testID: 'sv-pdf-now' },
          { label: 'Yazdır', icon: 'doc', onPress: () => { void run(() => printDispatch(d), 'Yazdırılamadı'); }, testID: 'sv-print-now' },
          
        ]} />
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '40%' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
