import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Chips } from '@/components/chips';
import { OrderDetailBody } from '@/components/order-detail';
import { OrderMessages } from '@/components/order-messages';
import { Sheet } from '@/components/sheet';
import { Badge, Button, Card, ErrorState, Field, Loading, Screen, T } from '@/components/ui';
import { api } from '@/core/api';
import { confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import type { PortalOrder } from '@/core/portal';
import { REQUEST_LABEL, orderEstimate, portalActions, sourceLabel, type RequestKind } from '@/core/portal-orders';
import { useApi } from '@/core/query';
import { shareHtmlPdf } from '@/core/share-html';
import { deliveryNoteHtml, type DeliveryNoteInput } from '@shared/delivery-note-html';

// Portal müşterisinin sipariş detayı: durum, iptal / değişiklik talebi, irsaliye ve firmayla mesajlaşma
export default function SiparisDetay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const base = `/api/portal/me/orders/${id}`;
  const q = useApi<PortalOrder>(base);
  const [requestOpen, setRequestOpen] = useState(false);
  const [kind, setKind] = useState<RequestKind>('CHANGE_REQUEST');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isLoading) return <><Stack.Screen options={{ title: 'Sipariş' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Sipariş' }} /><ErrorState message={(q.error as Error)?.message || 'Sipariş bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const o = q.data;
  const { canCancel, canRequest, waiting } = portalActions(o);
  const estimate = orderEstimate(o);
  const refresh = () => qc.invalidateQueries();

  const cancel = async () => {
    if (!(await confirm('Sipariş iptal edilsin mi?', `${o.orderNo} iptal edilir ve firmaya bildirilir.`, 'İptal et', true))) return;
    setBusy('cancel');
    try {
      await api(`${base}/cancel`, { method: 'POST', body: {} });
      notify('Sipariş iptal edildi', '', 'success');
    } catch (e: any) { notify('İptal edilemedi', e?.message ?? '', 'error'); } finally { setBusy(null); await refresh(); }
  };
  const sendRequest = async () => {
    setBusy('request');
    try {
      await api(`${base}/messages`, { method: 'POST', body: { kind, body: text.trim() } });
      setRequestOpen(false); setText('');
      notify('Talebiniz gönderildi', 'Firma yanıtlayınca bildirim alırsınız.', 'success');
      await refresh();
    } catch (e: any) { notify('Talep gönderilemedi', e?.message ?? '', 'error'); } finally { setBusy(null); }
  };
  const deliveryNote = async (shipmentId: string) => {
    setBusy(shipmentId);
    try {
      const d = await api<DeliveryNoteInput>(`${base}/delivery-note`, { query: { shipment: shipmentId } });
      await shareHtmlPdf(deliveryNoteHtml(d), `İrsaliye ${d.shipment.deliveryNoteNo || o.orderNo}`);
    } catch (e: any) { notify('İrsaliye açılamadı', e?.message ?? '', 'error'); } finally { setBusy(null); }
  };
  const shipments = o.shipments ?? [];

  return (
    <>
      <Stack.Screen options={{ title: o.orderNo }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void refresh(); }}>
        <OrderDetailBody order={o} subtitle={sourceLabel(o) || undefined}
          badge={waiting ? <Badge label={`${REQUEST_LABEL[waiting]} · yanıt bekliyor`} tone="warning" testID="request-pending" /> : null}>
          {estimate ? (
            <Card style={{ gap: 2 }} testID="order-estimate">
              <T variant="small">Tahmini tutar</T>
              <T variant="money">{estimate.text}</T>
              <T variant="small">KDV hariç; kesin tutar faturada.{estimate.missing ? ' Fiyatı belli olmayan kalemler dahil değil.' : ''}</T>
            </Card>
          ) : null}
          {canCancel ? <Button title="Siparişi iptal et" icon="trash" variant="secondary" onPress={() => { void cancel(); }} loading={busy === 'cancel'} testID="portal-cancel" /> : null}
          {canRequest ? <Button title="İptal ya da değişiklik iste" icon="edit" variant="secondary" onPress={() => setRequestOpen(true)} testID="portal-request" /> : null}
          {shipments.map((s, i) => (
            <Button key={s.id} title={shipments.length > 1 ? `${i + 1}. sevkiyat irsaliyesi · ${formatDate(s.shipmentDate)}` : 'İrsaliye PDF'} icon="pdf" variant="secondary"
              onPress={() => { void deliveryNote(s.id); }} loading={busy === s.id} disabled={!!busy} testID={`delivery-note-${i}`} />
          ))}
        </OrderDetailBody>
        <OrderMessages endpoint={`${base}/messages`} viewer="customer" listKey="/api/portal/me/orders" />
      </Screen>

      <Sheet visible={requestOpen} onClose={() => setRequestOpen(false)} title="İptal ya da değişiklik iste"
        description="Sipariş onaylandığı için değişiklik ya da iptal firmanın onayıyla yapılır.">
        <Chips value={kind} onChange={setKind} testID="request-kind"
          options={[{ value: 'CHANGE_REQUEST', label: 'Değişiklik istiyorum' }, { value: 'CANCEL_REQUEST', label: 'İptal istiyorum' }]} />
        <Field label={kind === 'CHANGE_REQUEST' ? 'Ne değişsin?' : 'İptal nedeni'} value={text} onChangeText={setText} multiline maxLength={2000}
          placeholder={kind === 'CHANGE_REQUEST' ? 'Örnek: 20 tane daha ekleyin' : 'Kısaca yazın'} style={{ minHeight: 80, paddingTop: 12, textAlignVertical: 'top' }} testID="request-text" />
        <Button title="Talebi gönder" icon="send" onPress={() => { void sendRequest(); }} loading={busy === 'request'} disabled={!text.trim()} testID="request-send" />
      </Sheet>
    </>
  );
}
