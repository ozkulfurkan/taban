import { ScrollView, StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { compareSizes, sizeWord } from '@shared/sizes';
import { remainingLines, remainingSizes, shippedSizesSoFar, shippedSoFar, type ShipLine } from '@shared/shipment';
import { useT } from '@/core/i18n';

/**
 * G-21: kalem başına Sipariş / Sevk edilen / Kalan; numaralı kalemde numara numara tablo (web SizeProgress ile aynı hesap).
 * Kapanmış siparişte kalan "Gönderilmeyecek" yazılır.
 */
export function SizeProgress({ lines, shipments, closed = false }: { lines: ShipLine[]; shipments: { items?: unknown }[]; closed?: boolean }) {
  const t = useT();
  const c = useTheme();
  if (!shipments.length || !lines.length) return null;
  const prior = shippedSoFar(shipments);
  const priorSizes = shippedSizesSoFar(shipments);
  const leftLabel = closed ? t('Gönderilmeyecek') : t('Kalan');
  return (
    <View style={{ gap: 12 }} testID="size-progress">
      {remainingLines(lines, prior).map(l => {
        const rs = remainingSizes(l, priorSizes);
        const sent = prior[l.index] ?? 0;
        const extra = Math.max(0, Math.round((sent - l.ordered) * 1000) / 1000);
        const title = [l.productCode, l.productName].filter(Boolean).join(' · ') || t('Ürün');
        const leftColor = l.remaining > 0 ? (closed ? c.textMuted : c.warning) : c.success;
        const keys = rs && l.sizes ? Object.keys(l.sizes).sort(compareSizes) : [];
        const extraOf = (k: string) => Math.max(0, (priorSizes[l.index]?.sizes[k] ?? 0) - (l.sizes?.[k] ?? 0));
        const anyExtra = keys.some(k => extraOf(k) > 0);
        const row = (label: string, get: (k: string) => number, color?: string, bold = false, testID?: string) => (
          <View style={[styles.tr, { borderTopColor: c.border }]} testID={testID}>
            <T variant="small" style={styles.th} color={color}>{label}</T>
            {keys.map(k => <T key={k} variant="small" style={[styles.td, bold && { fontWeight: '700' }]} color={color}>{get(k)}</T>)}
          </View>
        );
        return (
          <View key={l.index} style={{ gap: 4 }} testID={`size-progress-${l.index}`}>
            <T style={{ fontWeight: '600' }} numberOfLines={1}>{lines.length > 1 ? title : t('Sevk durumu')}</T>
            <T variant="small">
              {t('Sipariş {x}', { x: t.qty(l.ordered, l.unit) })} · {t('Sevk edilen {x}', { x: t.qty(sent, l.unit) })}
              {extra > 0 ? <T variant="small" color={c.warning} style={{ fontWeight: '700' }}> · {t('Fazla sevk +{x}', { x: t.qty(extra, l.unit) })}</T> : null}
              {' · '}
              <T variant="small" color={leftColor} style={{ fontWeight: '700' }} testID={`size-progress-remaining-${l.index}`}>
                {l.remaining > 0 || !closed ? `${leftLabel} ${t.qty(l.remaining, l.unit)}` : t('Tamamı sevk edildi')}
              </T>
            </T>
            {keys.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={styles.tr}>
                    <T variant="small" style={styles.th}>{sizeWord(l.unit) === 'beden' ? t('Beden') : t('Numara')}</T>
                    {keys.map(k => <T key={k} variant="small" style={[styles.td, { fontWeight: '700' }]}>{k}</T>)}
                  </View>
                  {row(t('Sipariş'), k => l.sizes![k], c.textMuted)}
                  {row(t('Sevk edilen'), k => priorSizes[l.index]?.sizes[k] ?? 0)}
                  {row(closed && l.remaining > 0 ? leftLabel : t('Kalan'), k => rs![k], leftColor, true, `size-remaining-${l.index}`)}
                  {anyExtra ? row(t('Fazla'), extraOf, c.warning, true, `size-extra-${l.index}`) : null}
                </View>
              </ScrollView>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent' },
  th: { width: 92 },
  td: { width: 40, textAlign: 'center' },
});
