import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, ErrorState, Field, ListRow, Loading, Screen, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanDelete, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { availableSampleActions, sampleQty, sampleTone, sizesText, statusLabel, transition, type SampleAction } from '@/core/samples';
import { useTheme } from '@/hooks/use-theme';

type Sample = {
  id: string; no: string; status: string; requestedAt: string; sentAt: string | null; dueBackAt: string | null; returnedAt: string | null;
  returnExpected: boolean; deductStock: boolean; stockDeducted: boolean; charged: boolean; carrier: string | null; trackingNo: string | null;
  feedback: string | null; notes: string | null; customerId: string | null; prospectName: string | null; prospectPhone: string | null;
  customer: { id: string; name: string } | null; invoice: { id: string; invoiceNo: string } | null; order: { id: string; orderNo: string } | null;
  items: { id: string; productId: string | null; description: string; color: string | null; sizes: Record<string, number> | null; quantity: number; unit: string }[];
};

// Numune detayı: kalemler, durum düğmeleri, kargo ve geri bildirim, siparişe / müşteriye çevirme
export default function NumuneDetay() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const canDelete = useCanDelete();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<Sample>(`/api/samples/${id}`);
  const s = q.data;
  // Düzenlenebilir alanlar kayıttan başlar; kayıt değişince (key) yeniden yüklenir
  const [form, setForm] = useState<{ key: string; carrier: string; trackingNo: string; feedback: string } | null>(null);
  const formKey = s ? `${s.id}:${s.carrier ?? ''}:${s.trackingNo ?? ''}:${s.feedback ?? ''}` : '';
  const f = form && form.key === formKey ? form : { key: formKey, carrier: s?.carrier ?? '', trackingNo: s?.trackingNo ?? '', feedback: s?.feedback ?? '' };
  const setF = (p: Partial<typeof f>) => setForm({ ...f, ...p });
  const { carrier, trackingNo, feedback } = f;
  const setCarrier = (v: string) => setF({ carrier: v });
  const setTrackingNo = (v: string) => setF({ trackingNo: v });
  const setFeedback = (v: string) => setF({ feedback: v });
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['/api/samples'] });
      await q.refetch();
      notify(done, '');
    } catch (e: any) { notify('İşlem yapılamadı', e?.message ?? ''); } finally { setBusy(false); }
  };

  const act = async (action: SampleAction) => {
    if (action === 'cancel' && !(await confirm('Numune iptal edilsin mi?', 'Stoktan düşüldüyse geri eklenir.', 'İptal et', true))) return;
    const body: Record<string, unknown> = { action };
    if (action === 'send') Object.assign(body, { carrier, trackingNo });
    if (action === 'approve' || action === 'reject') body.feedback = feedback;
    await run(() => api(`/api/samples/${id}/status`, { method: 'POST', body }), 'Kaydedildi');
  };

  if (q.isLoading) return <><Stack.Screen options={{ title: 'Numune' }} /><Loading /></>;
  if (q.error || !s) return <><Stack.Screen options={{ title: 'Numune' }} /><ErrorState message={(q.error as Error)?.message || 'Numune bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;

  const total = s.items.reduce((a, i) => a + i.quantity, 0);
  const unit = s.items[0]?.unit ?? 'çift';
  const actions = availableSampleActions(s);
  const canOrder = transition(s, 'order').ok;

  return (
    <>
      <Stack.Screen options={{ title: s.no }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        <Card style={{ gap: 6 }} testID="sample-head">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T variant="heading" style={{ flex: 1 }} testID="sample-recipient">{s.customer?.name ?? s.prospectName}</T>
            <Badge label={statusLabel(s.status)} tone={sampleTone(s.status)} />
          </View>
          {!s.customer ? <T variant="small">Aday{s.prospectPhone ? ` · ${s.prospectPhone}` : ''}</T> : null}
          <T variant="small">Talep {formatDate(s.requestedAt)}{s.sentAt ? ` · Gönderim ${formatDate(s.sentAt)}` : ''}</T>
          {s.returnExpected ? <T variant="small">İade beklenen {s.dueBackAt ? formatDate(s.dueBackAt) : '—'}{s.returnedAt ? ` · geri geldi ${formatDate(s.returnedAt)}` : ''}</T> : null}
          <T variant="small" testID="sample-stock-state">
            {s.charged ? `Ücretli${s.invoice ? ` · fatura ${s.invoice.invoiceNo}` : ''}` : s.stockDeducted ? 'Stoktan düşüldü' : s.deductStock ? 'Gönderilince stoktan düşülecek' : 'Stok etkilenmez'}
          </T>
          {s.order ? <T variant="small" color={c.success}>Sipariş {s.order.orderNo}</T> : null}
        </Card>

        <Section title={`Kalemler · ${sampleQty(total, unit)}`}>
          {s.items.map(i => (
            <ListRow key={i.id} title={i.description} subtitle={[i.color, sizesText(i.sizes)].filter(Boolean).join(' · ') || undefined}
              right={sampleQty(i.quantity, i.unit)} testID={`sample-item-${i.id}`} />
          ))}
        </Section>

        {canWrite ? (
          <Section title="Gönderim ve geri bildirim">
            <Field label="Kargo firması" value={carrier} onChangeText={setCarrier} testID="sample-carrier" />
            <Field label="Takip no" value={trackingNo} onChangeText={setTrackingNo} testID="sample-tracking" />
            <Field label="Müşterinin geri bildirimi" value={feedback} onChangeText={setFeedback} multiline testID="sample-feedback" />
            <Button title="Bilgileri kaydet" variant="ghost" disabled={busy} testID="sample-save-meta"
              onPress={() => { void run(() => api(`/api/samples/${id}`, { method: 'PUT', body: { carrier, trackingNo, feedback } }), 'Kaydedildi'); }} />
            <View style={{ gap: 8 }}>
              {actions.map(a => (
                <Button key={a.action} title={a.label} variant={a.action === 'send' ? 'primary' : a.action === 'cancel' ? 'ghost' : 'secondary'}
                  disabled={busy} onPress={() => { void act(a.action); }} testID={`sample-act-${a.action}`} />
              ))}
              {canOrder && s.customerId ? (
                <Button title="Siparişe çevir" icon="cart" testID="sample-to-order"
                  onPress={() => router.push(`/siparis/yeni?customerId=${s.customerId}&sample=${s.id}`)} />
              ) : null}
              {!s.customerId ? (
                <Button title="Müşteriye çevir" icon="people" variant="secondary" disabled={busy} testID="sample-convert"
                  onPress={() => { void run(() => api(`/api/samples/${id}/convert-customer`, { method: 'POST', body: {} }), 'Aday müşteriye çevrildi'); }} />
              ) : null}
              {canDelete && !s.stockDeducted && !s.invoice ? (
                <Button title="Sil" icon="trash" variant="ghost" disabled={busy} testID="sample-delete"
                  onPress={() => {
                    void (async () => {
                      if (!(await confirm(`${s.no} silinsin mi?`, '', 'Sil', true))) return;
                      try {
                        await api(`/api/samples/${id}`, { method: 'DELETE' });
                        await qc.invalidateQueries({ queryKey: ['/api/samples'] });
                        router.back();
                      } catch (e: any) { notify('Silinemedi', e?.message ?? ''); }
                    })();
                  }} />
              ) : null}
            </View>
          </Section>
        ) : null}
        {s.notes ? <Section title="Not"><T>{s.notes}</T></Section> : null}
      </Screen>
    </>
  );
}
