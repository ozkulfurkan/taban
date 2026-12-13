import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { SizeProgress } from '@/components/size-progress';
import { Badge, Card, Section, T } from '@/components/ui';
import { formatDate } from '@/core/format';
import { SHORE_NOTE, formatDiff, formatQty, isPairUnit, orderLines, orderSteps, sizeSummary, stageLabel, statusLabel, statusTone, stepIndex, variantText, type PortalOrder } from '@/core/portal';
import { useTheme } from '@/hooks/use-theme';
import type { Stage } from '@shared/order-timeline';
import { shipLines } from '@shared/shipment';

/**
 * Sipariş detay gövdesi: durum adımları, kalemler, bilgiler, sevkiyat ve geçmiş.
 * Portal müşterisi, gelen sipariş (satıcı) ve verilen sipariş (alıcı) ekranları ortak kullanır.
 * `subtitle` (ör. kaynak / tedarikçi adı) üstte, `children` (ör. satıcının yönetim kartları) adımların altında.
 * `timeline` verilirse (satıcı, G-27 F-1) ayrıntılı adımlar yerine 5 aşamalı durum çizgisi gösterilir.
 */
export function OrderDetailBody({ order: o, subtitle, children, timeline, badge }: {
  order: PortalOrder; subtitle?: string; children?: ReactNode; timeline?: Stage[]; badge?: ReactNode;
}) {
  const c = useTheme();
  const current = stepIndex(o.status, o.unit);
  const steps = orderSteps(o.unit);
  const cancelled = o.status === 'CANCELLED';
  const lines = orderLines(o);
  const partials = (o.colorPartials ?? []).filter(p => p.color);
  const shipments = o.shipments ?? [];

  return (
    <>
      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {subtitle ? <T style={{ fontWeight: '600' }} numberOfLines={2} testID="order-subtitle">{subtitle}</T> : null}
            <T variant="small">{formatDate(o.createdAt)} · {formatQty(o.totalQuantity, o.unit)}</T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Badge label={stageLabel(o)} tone={statusTone(o.status, o.confirmedAt)} />
            {badge}
          </View>
        </View>
        {timeline && !cancelled ? <Timeline stages={timeline} /> : <View style={{ gap: 0 }} testID="order-steps">
          {cancelled ? <T color={c.danger} style={{ fontWeight: '600' }} testID="order-cancelled">Bu sipariş iptal edildi.</T> : steps.map((s, i) => {
            const done = i <= current;
            return (
              <View key={s.key} style={styles.step}>
                <View style={{ alignItems: 'center' }}>
                  <View style={[styles.dot, { backgroundColor: done ? c.primary : c.card, borderColor: done ? c.primary : c.border }]}>
                    {done ? <T color={c.primaryText} style={{ fontSize: 11, fontWeight: '700' }}>✓</T> : null}
                  </View>
                  {i < steps.length - 1 ? <View style={[styles.line, { backgroundColor: i < current ? c.primary : c.border }]} /> : null}
                </View>
                <T style={{ fontWeight: i === current ? '700' : '400' }} color={done ? c.text : c.textMuted}>
                  {s.key === 'ORDER_RECEIVED' && o.status === 'ORDER_RECEIVED' ? `${s.label} · ${o.confirmedAt ? 'Onaylandı' : 'Onay bekliyor'}` : s.label}
                </T>
              </View>
            );
          })}
        </View>}
      </Card>

      {children}


      <Section title="Kalemler">
        <Card style={{ padding: 0, gap: 0 }}>
          {lines.map((l, i) => (
            <View key={i} style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]} testID={`order-line-${i}`}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T style={{ fontWeight: '600' }} numberOfLines={1}>{[l.productCode, l.productName].filter(Boolean).join(' · ') || 'Model'}</T>
                {isPairUnit(l.unit ?? o.unit) ? (l.color ? <T variant="small">Renk: {l.color}</T> : null)
                  : variantText({ ...l, unit: l.unit ?? o.unit }) ? <T variant="small">Shore: {variantText({ ...l, unit: l.unit ?? o.unit })}</T> : null}
                {sizeSummary(l.sizeDistribution) ? <T variant="small">{sizeSummary(l.sizeDistribution)}</T> : null}
              </View>
              <T style={{ fontWeight: '700' }}>{formatQty(l.totalQuantity, l.unit ?? o.unit)}</T>
            </View>
          ))}
        </Card>
              {lines.some(l => !isPairUnit(l.unit ?? o.unit) && l.shoreLevel) ? <T variant="small" testID="order-shore-note">{SHORE_NOTE}</T> : null}
      </Section>

      {(o.material || partials.length || o.requestedDeliveryDate || o.confirmedDeliveryDate || o.notes) ? (
        <Section title="Bilgiler">
          <Card style={{ gap: 6 }}>
            {o.material ? <Info label="Malzeme" value={o.material} /> : null}
            {partials.map(p => <Info key={p.name} label={p.name} value={p.color} />)}
            {o.requestedDeliveryDate ? <Info label="İstenen termin" value={formatDate(o.requestedDeliveryDate)} /> : null}
            {o.confirmedDeliveryDate ? <Info label="Onaylanan termin" value={formatDate(o.confirmedDeliveryDate)} /> : null}
            {o.notes ? <Info label="Not" value={o.notes} /> : null}
          </Card>
        </Section>
      ) : null}

      {shipments.length ? (
        <Section title="Sevk durumu">
          <Card><SizeProgress lines={shipLines(o as any)} shipments={shipments} closed={o.status === 'SHIPPED'} /></Card>
        </Section>
      ) : null}

      {o.shipment ? (
        <Section title={shipments.length > 1 ? 'Son sevkiyat' : 'Sevkiyat'}>
          <Card style={{ gap: 6 }} testID="order-shipment">
            <Info label="Sevk tarihi" value={formatDate(o.shipment.shipmentDate)} />
            {o.shipment.deliveryNoteNo ? <Info label="İrsaliye no" value={o.shipment.deliveryNoteNo} /> : null}
            {o.shipment.carrier ? <Info label="Taşıyıcı" value={o.shipment.carrier} /> : null}
            {o.shipment.trackingNo ? <Info label="Takip no" value={o.shipment.trackingNo} /> : null}
            {o.shipment.notes ? <Info label="Not" value={o.shipment.notes} /> : null}
            {(o.shipment.items ?? []).map(i => (
              <Info
                key={i.index}
                label={[i.productCode, i.productName].filter(Boolean).join(' ') || 'Ürün'}
                value={`${formatQty(i.shipped, i.unit)} sevk · sipariş ${formatQty(i.ordered, i.unit)}${formatDiff(i.ordered, i.shipped, i.unit) ? ` (${formatDiff(i.ordered, i.shipped, i.unit)})` : ''}`}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      {o.statusHistory?.length ? (
        <Section title="Geçmiş">
          <Card style={{ gap: 8 }}>
            {[...o.statusHistory].reverse().map(h => (
              <View key={h.id} style={{ flexDirection: 'row', gap: 12 }}>
                <T variant="small" style={{ width: 84 }}>{formatDate(h.createdAt)}</T>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '600' }}>{statusLabel(h.status, o.unit)}</T>
                  {h.note ? <T variant="small">{h.note}</T> : null}
                </View>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
    </>
  );
}

/** G-27 F-1: Alındı → Üretimde → Hazır → Sevk → Cariye işlendi (yarım: kısmi) */
function Timeline({ stages }: { stages: Stage[] }) {
  const c = useTheme();
  return (
    <View testID="order-timeline">
      {stages.map((s, i) => {
        const bg = s.state === 'done' ? c.success : s.state === 'partial' ? c.warning : c.card;
        const border = s.state === 'done' ? c.success : s.state === 'partial' ? c.warning : s.state === 'current' ? c.primary : c.border;
        return (
          <View key={s.key} style={styles.step} testID={`tl-${s.key}`} accessibilityLabel={`${s.label}: ${s.state}`}>
            <View style={{ alignItems: 'center' }}>
              <View style={[styles.dot, { backgroundColor: bg, borderColor: border }]}>
                {s.state === 'done' ? <T color={c.primaryText} style={{ fontSize: 11, fontWeight: '700' }}>✓</T>
                  : s.state === 'partial' ? <T color={c.primaryText} style={{ fontSize: 10, fontWeight: '700' }}>½</T> : null}
              </View>
              {i < stages.length - 1 ? <View style={[styles.line, { backgroundColor: stages[i + 1].state === 'todo' ? c.border : c.success }]} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontWeight: s.state === 'current' ? '700' : '400' }} color={s.state === 'todo' ? c.textMuted : c.text}>{s.label}</T>
              {s.sub ? <T variant="small" testID={`tl-${s.key}-sub`}>{s.sub}</T> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <T variant="small" style={{ width: 110 }}>{label}</T>
      <T style={{ flex: 1 }}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, height: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
