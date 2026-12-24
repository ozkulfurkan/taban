import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';

import { OrderDetailBody } from '@/components/order-detail';
import { OrderMessages } from '@/components/order-messages';
import { Sheet } from '@/components/sheet';
import { DateField } from '@/components/date-field';
import { EDocCard } from '@/components/edoc-card';
import { Badge, Button, Card, ErrorState, Field, Loading, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useAuth, useCanDelete, useOrderAccess, useProfile } from '@/core/auth';
import { printOrders, shareOrdersPdf } from '@/core/order-pdf';
import { confirm, notify } from '@/core/dialog';
import { formatDate, isoDay } from '@/core/format';
import { formatDiff, formatQty, orderSteps, statusLabel, unitDecimals, type OrderShipment, type PortalOrder } from '@/core/portal';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { shipLines } from '@shared/shipment';
import { isShortClosed, nextStep, timelineInput, timelineStages } from '@shared/order-timeline';
import { fmtNeed, materialNeeds, orderJobs, type NeedPart } from '@shared/material-needs';

type Incoming = PortalOrder & {
  productId?: string | null;
  // Hammadde ihtiyacı (G-17): ürün ve paket kalemlerinin reçetesi, siparişte seçilen hammaddeler
  product?: (PortalOrder['product'] & { parts?: NeedPart[] }) | null;
  itemProducts?: { id: string; parts?: NeedPart[] }[] | null;
  partVariantsData?: { partId: string; materialId: string }[] | null;
  customer?: { id: string; name: string } | null;
  portalCustomer?: { email: string } | null;
  portalCustomerId?: string | null;
  link?: { buyerCompany?: { name: string } | null } | null;
  /** Sipariş tümüyle satışa çevrildiyse sevkiyatlar ayrıca cariye işlenmez */
  invoiceId?: string | null;
  /** Mesajlaşılacak karşı taraf var mı (portal hesabı ya da firma ağı) */
  messaging?: boolean; counterparty?: 'network' | 'portal' | null;
};

// Gelen sipariş (satıcı): durum güncelleme, sevkiyat (sevk edilen gerçek miktar), iptal
export default function GelenSiparis() {
  const qc = useQueryClient();
  // Salt okunur (usta): onay, durum, sevkiyat ve iptal yok; yalnız sipariş bilgisi, PDF ve yazdırma
  const canWrite = useOrderAccess().edit;
  const canDelete = useCanDelete();
  const profile = useProfile();
  const { user } = useAuth();
  const companyName = user?.type === 'staff' ? user.companyName : null;
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const q = useApi<Incoming>(`/api/orders/${id}`);
  const [statusOpen, setStatusOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [termin, setTermin] = useState('');
  const [note, setNote] = useState('');
  const [shipOpen, setShipOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (q.isLoading) return <><Stack.Screen options={{ title: 'Sipariş' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Sipariş' }} /><ErrorState message={(q.error as Error)?.message || 'Sipariş bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const o = q.data;
  // Kaynak: bağlı SoleCost firması, portal ya da firma içi kayıt (müşteri adı zaten başta)
  const source = o.link ? 'SoleCost bağlantısı' : o.portalCustomer ? `Portal · ${o.portalCustomer.email}` : 'Firma içi kayıt';
  const closed = o.status === 'CANCELLED';
  // G-27 F-1: durum çizgisi ve sıradaki adım (web ile aynı hesap)
  const tl = timelineInput(o as any);
  const step = nextStep(tl);
  const shortClosed = isShortClosed(o.status, tl.remaining);
  const hasShipments = (o.shipments ?? []).length > 0;

  const refresh = async () => { await qc.invalidateQueries(); };
  const setStatus = async (status: string) => {
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}`, { method: 'PUT', body: { status, statusNote: note.trim() || undefined } });
      setNote('');
      await refresh();
      notify('Durum güncellendi', statusLabel(status, o.unit, o.sellerType));
    } catch (e: any) { notify('Kaydedilemedi', e?.message ?? ''); } finally { setBusy(false); }
  };
  // Yeni gelen sipariş önce onaylanır: sipariş verene "onaylandı" bildirimi (isteğe bağlı termin ve not)
  const approve = async () => {
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}/confirm`, { method: 'POST', body: { confirmedDeliveryDate: termin || undefined, note: note.trim() || undefined } });
      setConfirmOpen(false); setNote(''); setTermin('');
      await refresh();
      notify('Sipariş onaylandı', 'Sipariş verene bildirim gönderildi.', 'success');
    } catch (e: any) { notify('Onaylanamadı', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };
  // E-2: onay yalnız karşı taraftan gelen siparişte (firma ağı / portal); firma içi kayıtta sorulmaz
  const needsConfirm = tl.external && o.status === 'ORDER_RECEIVED' && !o.confirmedAt;
  // B-7: kalan gönderilmeyecekse sipariş eksik olarak kapanır
  const closeRemaining = async () => {
    if (!(await confirm('Kalan kapatılsın mı?', `Kalan ${formatQty(tl.remaining, o.unit)} sevk edilmeyecek; sipariş "Sevk Edildi" olarak kapanır ve müşteriye bildirim gider.`, 'Kalanı kapat', true))) return;
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}/close-remaining`, { method: 'POST', body: {} });
      await refresh();
      notify('Sipariş kapandı', 'Eksik kapandı olarak işaretlendi.', 'success');
    } catch (e: any) { notify('Kapatılamadı', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!(await confirm('Sipariş iptal edilsin mi?', `${o.orderNo} iptal edilir; müşteriye bildirim gider.`, 'İptal et', true))) return;
    setBusy(true);
    try { await api(`/api/orders/${o.id}`, { method: 'DELETE' }); await refresh(); } catch (e: any) { notify('İptal edilemedi', e?.message ?? ''); } finally { setBusy(false); }
  };
  // G-14: iptal edilmiş sipariş kalıcı silinir (yalnız yönetici; sevkiyatı/satışı olan sunucuda reddedilir)
  const purge = async () => {
    if (!(await confirm('Sipariş kalıcı silinsin mi?', `${o.orderNo} ve geçmişi tamamen silinir. Bu işlem geri alınamaz.`, 'Kalıcı sil', true))) return;
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}`, { method: 'DELETE', query: { permanent: '1' } });
      await refresh();
      router.back();
      notify('Sipariş kalıcı silindi', o.orderNo, 'success');
    } catch (e: any) { notify('Silinemedi', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: o.orderNo }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        <OrderDetailBody order={o} subtitle={`${o.customer?.name ?? '—'} · ${source}`} timeline={timelineStages(tl)}
          badge={shortClosed ? <Badge label="Eksik kapandı" tone="warning" testID="short-closed" /> : null}>
          {/* G-27 A-8: yeni kaydedilen siparişte kısa yollar */}
          {yeni === '1' && !closed ? (
            <Card style={{ gap: 8 }} testID="order-new-shortcuts">
              <T style={{ fontWeight: '600' }}>Sipariş kaydedildi</T>
              <View style={styles.actions}>
                <Button title={profile.recipe || profile.calculator ? 'Üretim çıktısı al' : 'Sipariş çıktısı al'} icon="doc" variant="secondary" style={styles.action} testID="order-new-print"
                  onPress={() => { void printOrders([o], { title: `Sipariş ${o.orderNo}`, companyName }).catch((e: any) => notify('Yazdırılamadı', e?.message ?? '')); }} />
                {o.customer?.id ? (
                  <Button title="Yeni sipariş" icon="plus" variant="secondary" style={styles.action} testID="order-new-another"
                    onPress={() => router.replace({ pathname: '/siparis/yeni', params: { customerId: o.customer!.id } })} />
                ) : null}
              </View>
            </Card>
          ) : null}
          {canWrite && step?.kind === 'status' ? (
            <Button title={`Sıradaki adım: ${step.label}`} icon="check" onPress={() => { void setStatus(step.to); }} loading={busy} testID="order-next" />
          ) : null}
          {canWrite && needsConfirm ? (
            <Button title="Siparişi onayla" icon="check" onPress={() => setConfirmOpen(true)} loading={busy} testID="order-confirm" />
          ) : null}
          {canWrite && !closed ? (
            <View style={styles.actions}>
              {needsConfirm ? null : <Button title="Durum" icon="edit" onPress={() => setStatusOpen(true)} loading={busy} style={styles.action} testID="order-status" />}
              {/* G-27 B-2: tek "Sevk et" yolu: sevk fişi ekranı (fiyat, cari, yazdırma tek yerde). Fişsiz eski sevkiyat yerinde düzenlenir. */}
              {o.shipment && !o.shipment.dispatchId
                ? <Button title="Sevkiyatı düzenle" icon="truck" variant="secondary" onPress={() => setShipOpen(true)} style={styles.action} testID="order-ship-edit" />
                : null}
              {o.status !== 'SHIPPED' && (tl.remaining > 0 || !hasShipments)
                ? <Button title="Sevk et" icon="truck" variant="secondary" onPress={() => router.push({ pathname: '/sevkiyat/yeni', params: { orderId: o.id } })} style={styles.action} testID="order-ship" />
                : null}
              {canDelete && o.status !== 'SHIPPED' ? <Button title="İptal" icon="trash" variant="ghost" onPress={cancel} style={styles.action} testID="order-cancel" /> : null}
            </View>
          ) : null}
          {canWrite && hasShipments && tl.remaining > 0 && o.status !== 'SHIPPED' && !closed ? (
            <Button title="Kalanı kapat (gönderilmeyecek)" variant="ghost" onPress={() => { void closeRemaining(); }} loading={busy} testID="close-remaining" />
          ) : null}
          {canDelete && closed ? (
            <Button title="Kalıcı sil" icon="trash" variant="ghost" onPress={purge} loading={busy} testID="order-purge" />
          ) : null}
          {/* Sipariş föyü: üretim / depo için PDF ya da doğrudan yazdırma */}
          <View style={styles.actions}>
            <Button title="PDF paylaş" icon="pdf" variant="secondary" style={styles.action} testID="order-pdf"
              onPress={() => { void shareOrdersPdf([o], { title: `Sipariş ${o.orderNo}`, companyName }).catch((e: any) => notify('PDF oluşturulamadı', e?.message ?? '')); }} />
            <Button title="Yazdır" icon="doc" variant="secondary" style={styles.action} testID="order-print"
              onPress={() => { void printOrders([o], { title: `Sipariş ${o.orderNo}`, companyName }).catch((e: any) => notify('Yazdırılamadı', e?.message ?? '')); }} />
            {/* Etiketi sipariş düzenleyebilen basar; usta kolinin içini okutarak görür */}
            {!profile.recipe || closed ? null : canWrite
              ? <Button title="Koli etiketi" icon="barcode" variant="secondary" style={styles.action} onPress={() => router.push(`/koli/etiket?orderId=${o.id}`)} testID="order-koli" />
              : <Button title="Koli okut" icon="barcode" variant="secondary" style={styles.action} onPress={() => router.push('/koli/okut')} testID="order-koli-scan" />}
          </View>
        </OrderDetailBody>
        {canWrite && o.messaging ? (
          <OrderMessages endpoint={`/api/orders/${o.id}/messages`} viewer="staff" listKey="/api/orders" onChanged={refresh}
            subtitle={`${o.counterparty === 'network' ? 'Firma ağı' : 'Müşteri portalı'} · ${o.customer?.name ?? ''}`} />
        ) : null}
        {canWrite && hasShipments ? <ShipmentsCari order={o} onDone={refresh} canDelete={canDelete} /> : null}
        {o.status !== 'SHIPPED' && !closed ? <MaterialNeedsCard order={o} /> : null}
      </Screen>

      <Sheet
        visible={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Durum güncelle"
        description={`Şu an: ${statusLabel(o.status, o.unit, o.sellerType)}. Müşteriye bildirim gider.`}
        actions={orderSteps(o.unit, o.sellerType).filter(s => s.key !== o.status && s.key !== 'SHIPPED').map(s => ({
          label: s.label, onPress: () => { void setStatus(s.key); }, testID: `status-${s.key}`,
        }))}
      >
        <Field label="Not (isteğe bağlı)" value={note} onChangeText={setNote} placeholder="Müşteriye iletilecek not" testID="status-note" />
        <T variant="small">Sevk edildi durumu sevkiyat kaydıyla verilir.</T>
      </Sheet>

      <Sheet
        visible={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Siparişi onayla"
        description={`${o.orderNo} · ${o.customer?.name ?? ''}. Sipariş verene bildirim ve e-posta gider.`}
        actions={[{ label: 'Onayla ve bildir', icon: 'check', onPress: () => { void approve(); }, testID: 'order-confirm-send' }]}
      >
        <DateField label="Termin (isteğe bağlı)" value={termin} onChange={setTermin} optional placeholder="Termin seçin" testID="confirm-termin" />
        <Field label="Not (isteğe bağlı)" value={note} onChangeText={setNote} placeholder="Sipariş verene iletilecek not" testID="confirm-note" />
      </Sheet>

      {shipOpen ? <ShipModal order={o} onClose={() => setShipOpen(false)} onSaved={refresh} /> : null}
    </>
  );
}

// G-17: siparişin gereken hammaddesi (gram × fire × miktar), stok ve eksik; web ile aynı hesap (lib/material-needs)
function MaterialNeedsCard({ order: o }: { order: Incoming }) {
  const c = useTheme();
  // Siparişte başka hammadde seçildiyse onun adı ve stoğu için liste (usta erişemezse reçetedeki hammadde kullanılır)
  const mats = useApi<{ id: string; name: string; stock?: number | null; unit?: string | null }[]>(o.partVariantsData?.length ? '/api/materials' : null, undefined, { retry: false });
  const needs = materialNeeds(orderJobs(o as any), o.partVariantsData, Array.isArray(mats.data) ? mats.data : []);
  if (!needs.length) return null;
  return (
    <Card style={{ gap: 8 }} testID="order-material-needs">
      <T variant="label">Hammadde ihtiyacı</T>
      {needs.map(n => (
        <View key={n.materialId} style={{ gap: 2 }}>
          <T style={{ fontWeight: '600' }} numberOfLines={1}>{n.name}</T>
          <T variant="small">Gerekli {fmtNeed(n.requiredKg, n.unit)} · Stok {fmtNeed(n.currentStock, n.unit)}</T>
          {n.shortKg > 0 ? <T variant="small" color={c.danger} style={{ fontWeight: '600' }}>Eksik {fmtNeed(n.shortKg, n.unit)}</T> : null}
        </View>
      ))}
    </Card>
  );
}

function ShipModal({ order: o, onClose, onSaved }: { order: Incoming; onClose: () => void; onSaved: () => Promise<void> }) {
  const c = useTheme();
  const lines = shipLines(o as any);
  // Sevk fişi olmayan son sevkiyat düzenlenir (eski davranış); yoksa ya da fişi varsa yeni sevkiyat açılır (G-23)
  const edit = o.shipment && !o.shipment.dispatchId ? o.shipment : null;
  const hasPrior = (o.shipments ?? []).length > 0;
  const prev = Array.isArray(edit?.items) ? edit!.items! : [];
  const [date, setDate] = useState(edit?.shipmentDate ? isoDay(new Date(edit.shipmentDate)) : isoDay());
  const [irsaliye, setIrsaliye] = useState(edit?.deliveryNoteNo ?? '');
  const [carrier, setCarrier] = useState(edit?.carrier ?? '');
  // Yeni sevkiyat sevk fişi açar; açıksa ayrı satış olarak cariye de işlenir (web varsayılanı açık)
  const [post, setPost] = useState(true);
  const [qty, setQty] = useState<Record<number, string>>(
    Object.fromEntries(prev.map(i => [i.index, formatAmountInput(String(i.shipped).replace('.', ','), unitDecimals(i.unit))])),
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const parse = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

  const save = async () => {
    setError('');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Sevk tarihini seçin.');
    setSaving(true);
    try {
      const r = await api<{ status: string; dispatch?: { dispatchId?: string; posted?: boolean; reason?: string } }>(`/api/orders/${o.id}`, {
        method: 'PUT',
        body: {
          shipment: {
            shipmentDate: date, deliveryNoteNo: irsaliye, carrier,
            items: lines.map(l => ({ index: l.index, shipped: qty[l.index] ? parse(qty[l.index]) : undefined })),
            ...(edit ? {} : { mode: 'new', post: !o.invoiceId && post }),
          },
        },
      });
      await onSaved();
      onClose();
      const d = r?.dispatch;
      const cari = edit ? '' : d?.posted ? ' Cariye ayrı satış olarak işlendi.' : d?.reason ? ` Cariye işlenmedi: ${d.reason}` : '';
      // Cariye işlenemediyse (fiyat eksik vb.) kısa bildirim yerine pencere: neden okunmalı
      notify('Sevkiyat kaydedildi', `${r?.status === 'SHIPPED' ? 'Sipariş "Sevk Edildi" oldu' : 'Kısmi sevk kaydedildi'}, müşteriye bildirim gitti.${cari}`,
        !edit && !d?.posted && d?.reason ? 'info' : undefined);
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };

  return (
    <KeyboardSheet onClose={onClose} testID="ship-sheet">
          <T variant="heading">Sevkiyat</T>
          <KeyboardScroll style={{ maxHeight: 520 }} contentContainerStyle={{ gap: Spacing.three }}>
            <DateField label="Sevk tarihi" value={date} onChange={setDate} testID="ship-date" />
            <Field label="İrsaliye no" value={irsaliye} onChangeText={setIrsaliye} testID="ship-waybill" />
            <Field label="Taşıyıcı" value={carrier} onChangeText={setCarrier} />
            <T variant="label">Sevk edilen miktar (boş = {hasPrior && !edit ? 'kalan miktar' : 'sipariş miktarı'})</T>
            {lines.map(l => {
              const raw = qty[l.index];
              const shipped = raw ? parse(raw) : l.ordered;
              const diff = hasPrior && !edit ? '' : Number.isFinite(shipped) ? formatDiff(l.ordered, shipped, l.unit) : '';
              return (
                <View key={l.index} style={{ gap: 4 }}>
                  <T style={{ fontWeight: '600' }} numberOfLines={1}>{[l.productCode, l.productName].filter(Boolean).join(' · ') || 'Ürün'}</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Field
                        label={`Sipariş ${formatQty(l.ordered, l.unit)}`}
                        value={raw ?? ''}
                        onChangeText={v => setQty(s => ({ ...s, [l.index]: formatAmountInput(v, unitDecimals(l.unit)) }))}
                        keyboardType={unitDecimals(l.unit) ? 'decimal-pad' : 'number-pad'}
                        placeholder={formatQty(l.ordered, l.unit).split(' ')[0]}
                        testID={`ship-qty-${l.index}`}
                      />
                    </View>
                    <T variant="small" style={{ width: 90, textAlign: 'right' }} color={diff ? (shipped < l.ordered ? c.warning : c.primary) : undefined}>{diff || (hasPrior && !edit ? '' : 'tam')}</T>
                  </View>
                </View>
              );
            })}
            {!edit && !o.invoiceId ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontWeight: '600' }}>Cari hesaba işle</T>
                  <T variant="small">Sevkiyat ayrı bir satış olarak cariye işlenir. Fiyatı eksikse sipariş ekranında girersiniz.</T>
                </View>
                <Switch value={post} onValueChange={setPost} trackColor={{ true: c.primary }} testID="ship-post" />
              </View>
            ) : null}
            {error ? <T color={c.danger} testID="ship-error">{error}</T> : null}
          </KeyboardScroll>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={save} loading={saving} style={{ flex: 2 }} testID="ship-save" />
          </View>
    </KeyboardSheet>
  );
}

// G-23: her sevkiyatın cari durumu. İşlendi → satış no; fiyat bekliyor → eksik fiyat burada girilir; işlenmedi → "Cariye işle"
function ShipmentsCari({ order: o, onDone, canDelete }: { order: Incoming; onDone: () => Promise<void>; canDelete: boolean }) {
  const shipments = o.shipments ?? [];
  return (
    <Card style={{ gap: 10 }} testID="order-shipments-cari">
      <T variant="label">Sevkiyatlar ve cari</T>
      {shipments.map((sh, n) => <ShipmentCariRow key={sh.id} order={o} sh={sh} n={n + 1} onDone={onDone} canDelete={canDelete} />)}
    </Card>
  );
}

function ShipmentCariRow({ order: o, sh, n, onDone, canDelete }: { order: Incoming; sh: OrderShipment; n: number; onDone: () => Promise<void>; canDelete: boolean }) {
  const c = useTheme();
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const d = sh.dispatch;
  const invoiceId = d?.invoiceId ?? sh.invoiceId ?? null;
  const needPrice = (d?.missing ?? []).filter(m => m.unitPrice == null);
  const head = `${n}. sevkiyat · ${formatDate(sh.shipmentDate)}${sh.totalQuantity != null ? ` · ${formatQty(sh.totalQuantity, o.unit)}` : ''}${d ? ` · Fiş ${d.no}` : ''}`;

  const post = async () => {
    setBusy(true); setMsg('');
    try {
      const body = { prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v !== '').map(([k, v]) => [k, parseAmountInput(v)])) };
      const r = await api<{ posted: boolean; reason?: string; invoice?: { invoiceNo: string } | null }>(`/api/orders/${o.id}/shipments/${sh.id}/post`, { method: 'POST', body });
      await onDone();
      if (r.posted) notify('Cariye işlendi', r.invoice?.invoiceNo ? `Satış ${r.invoice.invoiceNo}` : '', 'success');
      else setMsg(r.reason || 'Cariye işlenemedi');
    } catch (e: any) { setMsg(e?.message || 'Cariye işlenemedi'); } finally { setBusy(false); }
  };

  // G-27 B-5: yanlış girilen sevkiyat silinir (fişi ve cariye işlendiyse satışıyla); kalan yeniden açılır
  const remove = async () => {
    // e-İrsaliyesi olan fiş GİB onayıyla fiş ekranından silinir
    if (d?.edocument && sh.dispatchId) { router.push(`/sevkiyat/${sh.dispatchId}`); return; }
    const others = sh.dispatchId ? (o.shipments ?? []).filter(x => x.dispatchId === sh.dispatchId && x.id !== sh.id).length : 0;
    const msg = [
      invoiceId && invoiceId !== o.invoiceId ? 'Cariye işlenen satışı da silinir, stok geri gelir.' : '',
      sh.dispatchId ? `Bağlı sevk fişi${d ? ` ${d.no}` : ''} de silinir${others ? ' (fişteki diğer sevkiyatlarla birlikte)' : ''}.` : '',
      'Gönderilen miktar siparişte yeniden "kalan" olur.',
    ].filter(Boolean).join(' ');
    if (!(await confirm('Sevkiyat silinsin mi?', msg, 'Sil', true))) return;
    setBusy(true); setMsg('');
    try {
      const r = await api<{ dispatchNo?: string | null }>(`/api/orders/${o.id}/shipments/${sh.id}`, { method: 'DELETE' });
      await onDone();
      notify('Sevkiyat silindi', r?.dispatchNo ? `${r.dispatchNo} numaralı sevk fişi de silindi.` : '', 'success');
    } catch (e: any) { setMsg(e?.message || 'Sevkiyat silinemedi'); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 6, borderTopWidth: n > 1 ? StyleSheet.hairlineWidth : 0, borderTopColor: c.border, paddingTop: n > 1 ? 10 : 0 }} testID={`shipment-cari-${sh.id}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T variant="small" style={{ fontWeight: '600', flex: 1 }}>{head}</T>
        {canDelete ? <Button title="Sil" icon="trash" variant="ghost" onPress={() => { void remove(); }} loading={busy} testID={`shipment-delete-${sh.id}`} /> : null}
      </View>
      {canDelete && msg && invoiceId ? <T variant="small" color={c.danger} testID="shipment-delete-msg">{msg}</T> : null}
      {d?.edocument ? <EDocCard doc={d.edocument} /> : null}
      {invoiceId ? (
        <Pressable onPress={() => router.push(`/belgeler/satis/${invoiceId}`)} accessibilityRole="link" testID="shipment-cari-posted">
          <T variant="small" color={c.success} style={{ fontWeight: '600' }}>✓ Cariye işlendi{d?.invoiceNo ? ` · ${d.invoiceNo}` : ''}</T>
        </Pressable>
      ) : o.invoiceId ? (
        <T variant="small">Sipariş satışa çevrildi; sevkiyat ayrıca cariye işlenmez.</T>
      ) : (
        <View style={{ gap: 6 }} testID="shipment-cari-pending">
          <T variant="small" color={c.warning} style={{ fontWeight: '600' }}>Cariye işlenmedi{needPrice.length ? ' · fiyat bekliyor' : ''}</T>
          {needPrice.map(m => (
            <View key={m.i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T variant="small" style={{ flex: 1 }} numberOfLines={2}>{m.name} · {formatQty(m.qty, m.unit)}</T>
              <View style={{ width: 120 }}>
                <Field label="Birim fiyat" value={prices[m.i] ?? ''} onChangeText={v => setPrices(p => ({ ...p, [m.i]: formatAmountInput(v) }))}
                  keyboardType="decimal-pad" placeholder="0,00" testID={`shipment-cari-price-${m.i}`} />
              </View>
            </View>
          ))}
          <Button title="Cariye işle" icon="doc" variant="secondary" onPress={() => { void post(); }} loading={busy}
            disabled={needPrice.some(m => !(parseAmountInput(prices[m.i] ?? '') > 0))} testID="shipment-cari-post" />
          {msg ? <T variant="small" color={c.danger} testID="shipment-cari-msg">{msg}</T> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '30%' },
});
