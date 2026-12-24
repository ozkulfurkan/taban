import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, T } from '@/components/ui';
import { formatDate } from '@/core/format';
import { stageLabel, statusTone, type PortalOrder } from '@/core/portal';
import { sourceLabel } from '@/core/portal-orders';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/core/i18n';

// Portal sipariş satırı: numara, tarih, model/adet ve durum rozeti
export function OrderRow({ order: o, first, showTermin }: { order: PortalOrder; first?: boolean; showTermin?: boolean }) {
  const t = useT();
  const c = useTheme();
  const model = Array.isArray(o.orderItems) && o.orderItems.length
    ? t('{n} model', { n: o.orderItems.length })
    : (o.productCode || o.product?.name || t('Sipariş detayı'));
  return (
    <Pressable
      onPress={() => router.push(`/siparisler/${o.id}`)}
      accessibilityRole="button"
      testID={`order-${o.id}`}
      style={({ pressed }) => [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T style={{ fontWeight: '600' }} numberOfLines={1}>{o.orderNo}</T>
        <T variant="small" numberOfLines={1}>{formatDate(o.createdAt)} · {model} · {t.qty(o.totalQuantity, o.unit)}</T>
        {showTermin && o.requestedDeliveryDate ? <T variant="small" color={c.warning} style={{ fontWeight: '600' }}>{t('İstenen termin {d}', { d: formatDate(o.requestedDeliveryDate) })}</T>
          : sourceLabel(o) ? <T variant="small" color={c.textMuted}>{t(sourceLabel(o))}</T> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Badge label={t(stageLabel(o))} tone={statusTone(o.status, o.confirmedAt)} />
        {o.unreadMessages ? <Badge label={t('{n} yeni mesaj', { n: o.unreadMessages })} tone="primary" testID={`order-${o.id}-unread`} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
