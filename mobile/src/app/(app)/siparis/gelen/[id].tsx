import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';

import { OrderDetailBody } from '@/components/order-detail';
import { Sheet } from '@/components/sheet';
import { DateField } from '@/components/date-field';
import { Button, Card, ErrorState, Field, Loading, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useAuth, useCanDelete, useOrderAccess } from '@/core/auth';
import { printOrders, shareOrdersPdf } from '@/core/order-pdf';
import { confirm, notify } from '@/core/dialog';
import { isoDay } from '@/core/format';
import { formatDiff, formatQty, orderSteps, statusLabel, unitDecimals, type PortalOrder } from '@/core/portal';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { shipLines } from '@shared/shipment';
import { materialNeeds, orderJobs, type NeedPart } from '@shared/material-needs';

type Incoming = PortalOrder & {
  productId?: string | null;
  // Hammadde ihtiyacı (G-17): ürün ve paket kalemlerinin reçetesi, siparişte seçilen hammaddeler
  product?: (PortalOrder['product'] & { parts?: NeedPart[] }) | null;
  itemProducts?: { id: string; parts?: NeedPart[] }[] | null;
  partVariantsData?: { partId: string; materialId: string }[] | null;
  customer?: { id: string; name: string } | null;
  portalCustomer?: { email: string } | null;
  link?: { buyerCompany?: { name: string } | null } | null;
};

// Gelen sipariş (satıcı): durum güncelleme, sevkiyat (sevk edilen gerçek miktar), iptal
export default function GelenSiparis() {
  const qc = useQueryClient();
  // Salt okunur (usta): onay, durum, sevkiyat ve iptal yok; yalnız sipariş bilgisi, PDF ve yazdırma
  const canWrite = useOrderAccess().edit;
  const canDelete = useCanDelete();
  const { user } = useAuth();
  const companyName = user?.type === 'staff' ? user.companyName : null;
  const { id } = useLocalSearchParams<{ id: string }>();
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

  const refresh = async () => { await qc.invalidateQueries(); };
  const setStatus = async (status: string) => {
    setBusy(true);
    try {
      await api(`/api/orders/${o.id}`, { method: 'PUT', body: { status, statusNote: note.trim() || undefined } });
      setNote('');
      await refresh();
      notify('Durum güncellendi', statusLabel(status, o.unit));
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
  const needsConfirm = o.status === 'ORDER_RECEIVED' && !o.confirmedAt;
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
        <OrderDetailBody order={o} subtitle={`${o.customer?.name ?? '—'} · ${source}`}>
          {canWrite && needsConfirm ? (
            <Button title="Siparişi onayla" icon="check" onPress={() => setConfirmOpen(true)} loading={busy} testID="order-confirm" />
          ) : null}
          {canWrite && !closed ? (
            <View style={styles.actions}>
              {needsConfirm ? null : <Button title="Durum" icon="edit" onPress={() => setStatusOpen(true)} loading={busy} style={styles.action} testID="order-status" />}
              <Button title={o.shipment ? 'Sevkiyatı düzenle' : 'Sevk et'} icon="truck" variant="secondary" onPress={() => setShipOpen(true)} style={styles.action} testID="order-ship" />
              {canDelete && o.status !== 'SHIPPED' ? <Button title="İptal" icon="trash" variant="ghost" onPress={cancel} style={styles.action} testID="order-cancel" /> : null}
            </View>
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
          </View>
        </OrderDetailBody>
        {o.status !== 'SHIPPED' && !closed ? <MaterialNeedsCard order={o} /> : null}
      </Screen>

      <Sheet
        visible={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="Durum güncelle"
        description={`Şu an: ${statusLabel(o.status, o.unit)}. Müşteriye bildirim gider.`}
        actions={orderSteps(o.unit).filter(s => s.key !== o.status && s.key !== 'SHIPPED').map(s => ({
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
  const mats = useApi<{ id: string; name: string; stock?: number | null }[]>(o.partVariantsData?.length ? '/api/materials' : null, undefined, { retry: false });
  const needs = materialNeeds(orderJobs(o as any), o.partVariantsData, Array.isArray(mats.data) ? mats.data : []);
  if (!needs.length) return null;
  const kg = (n: number) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
  return (
    <Card style={{ gap: 8 }} testID="order-material-needs">
      <T variant="label">Hammadde ihtiyacı</T>
      {needs.map(n => (
        <View key={n.materialId} style={{ gap: 2 }}>
          <T style={{ fontWeight: '600' }} numberOfLines={1}>{n.name}</T>
          <T variant="small">Gerekli {kg(n.requiredKg)} · Stok {kg(n.currentStock)}</T>
          {n.shortKg > 0 ? <T variant="small" color={c.danger} style={{ fontWeight: '600' }}>Eksik {kg(n.shortKg)}</T> : null}
        </View>
      ))}
    </Card>
  );
}

function ShipModal({ order: o, onClose, onSaved }: { order: Incoming; onClose: () => void; onSaved: () => Promise<void> }) {
  const c = useTheme();
  const lines = shipLines(o as any);
  const prev = Array.isArray(o.shipment?.items) ? o.shipment!.items! : [];
  const [date, setDate] = useState(o.shipment?.shipmentDate ? isoDay(new Date(o.shipment.shipmentDate)) : isoDay());
  const [irsaliye, setIrsaliye] = useState(o.shipment?.deliveryNoteNo ?? '');
  const [carrier, setCarrier] = useState(o.shipment?.carrier ?? '');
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
      await api(`/api/orders/${o.id}`, {
        method: 'PUT',
        body: {
          shipment: {
            shipmentDate: date, deliveryNoteNo: irsaliye, carrier,
            items: lines.map(l => ({ index: l.index, shipped: qty[l.index] ? parse(qty[l.index]) : undefined })),
          },
        },
      });
      await onSaved();
      onClose();
      notify('Sevkiyat kaydedildi', 'Sipariş "Sevk Edildi" oldu, müşteriye bildirim gitti.');
    } catch (e: any) { setError(e?.message || 'Kaydedilemedi'); } finally { setSaving(false); }
  };

  return (
    <KeyboardSheet onClose={onClose} testID="ship-sheet">
          <T variant="heading">Sevkiyat</T>
          <KeyboardScroll style={{ maxHeight: 520 }} contentContainerStyle={{ gap: Spacing.three }}>
            <DateField label="Sevk tarihi" value={date} onChange={setDate} testID="ship-date" />
            <Field label="İrsaliye no" value={irsaliye} onChangeText={setIrsaliye} testID="ship-waybill" />
            <Field label="Taşıyıcı" value={carrier} onChangeText={setCarrier} />
            <T variant="label">Sevk edilen miktar (boş = sipariş miktarı)</T>
            {lines.map(l => {
              const raw = qty[l.index];
              const shipped = raw ? parse(raw) : l.ordered;
              const diff = Number.isFinite(shipped) ? formatDiff(l.ordered, shipped, l.unit) : '';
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
                    <T variant="small" style={{ width: 90, textAlign: 'right' }} color={diff ? (shipped < l.ordered ? c.warning : c.primary) : undefined}>{diff || 'tam'}</T>
                  </View>
                </View>
              );
            })}
            {error ? <T color={c.danger} testID="ship-error">{error}</T> : null}
          </KeyboardScroll>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="Kaydet" onPress={save} loading={saving} style={{ flex: 2 }} testID="ship-save" />
          </View>
    </KeyboardSheet>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '30%' },
});
