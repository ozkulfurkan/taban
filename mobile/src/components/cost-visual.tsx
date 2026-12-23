import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { T } from '@/components/ui';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { LAYER_COLORS, type CostLayer } from '@shared/cost-layers';

/** Değer değişince sayı eskisinden yenisine akar ("hareketi azalt" açıksa hemen değişir) */
export function useAnimatedNumber(value: number) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    let raf = 0;
    const t0 = Date.now();
    const step = () => {
      const k = reduce || start === value ? 1 : Math.min(1, (Date.now() - t0) / 400);
      const v = k === 1 ? value : start + (value - start) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return shown;
}

const H = 190;

function Layer({ share, color }: { share: number; color: string }) {
  const h = useSharedValue(0);
  useEffect(() => { h.value = withTiming(share * H, { duration: 480, easing: Easing.out(Easing.cubic) }); }, [share, h]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[{ width: '100%', overflow: 'hidden', paddingTop: 2 }, style]}><View style={{ flex: 1, backgroundColor: color }} /></Animated.View>;
}

/** Taban ya da kazan, kalemlerin payı kadar katmanla dolar; yanında ad, tutar ve yüzde listesi (renk tek başına anlam taşımaz) */
export function CostVisual({ shape, layers, format, emptyText }: {
  shape: 'sole' | 'tank' | 'box'; layers: CostLayer[]; format: (v: number) => string; emptyText: string;
}) {
  const c = useTheme();
  const colors = LAYER_COLORS[useScheme() === 'dark' ? 'dark' : 'light'];
  const mix = useSharedValue(1);
  const sig = layers.map(l => l.value).join('|');
  useEffect(() => {
    if (shape !== 'tank' || !sig) return;
    const t = (v: number) => withTiming(v, { duration: 260 });
    mix.value = withSequence(t(-1), t(1), t(-1), t(1));
  }, [sig, shape, mix]);
  const mixer = useAnimatedStyle(() => ({ transform: [{ scaleX: mix.value }] }));
  // Listede ve görselde en üst katman aynı: son kalem üstte
  const top = [...layers].reverse();
  return (
    <View style={styles.row} testID="cost-visual">
      <View accessible accessibilityLabel={layers.length ? layers.map(l => `${l.label} yüzde ${Math.round(l.share * 100)}`).join(', ') : emptyText}>
        <View style={[styles.shape, shape === 'sole' ? styles.sole : shape === 'box' ? styles.box : styles.tank, { backgroundColor: c.border, borderColor: c.textMuted }]}>
          {top.map(l => <Layer key={l.key} share={l.share} color={colors[l.slot]} />)}
          {/* Tabanın bel kıvrımı: kart renginde iki yuvarlak kenardan keser */}
          {shape === 'sole' ? <><View style={[styles.notch, { left: -92, backgroundColor: c.card }]} /><View style={[styles.notch, { right: -96, top: 74, backgroundColor: c.card }]} /></> : null}
          {shape === 'tank' ? (
            <Animated.View style={[styles.mixer, mixer]}>
              <View style={[styles.shaft, { backgroundColor: c.text }]} />
              <View style={[styles.blade, { backgroundColor: c.text, left: 8, bottom: 52, transform: [{ rotate: '18deg' }] }]} />
              <View style={[styles.blade, { backgroundColor: c.text, right: 8, bottom: 22, transform: [{ rotate: '-18deg' }] }]} />
            </Animated.View>
          ) : null}
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }} testID="cost-layers">
        {layers.length ? top.map(l => (
          <View key={l.key} style={styles.item}>
            <View style={[styles.dot, { backgroundColor: colors[l.slot] }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="small" color={c.text} numberOfLines={1}>{l.label}</T>
              <T variant="small" numberOfLines={1} style={{ fontSize: 12 }}>{format(l.value)}</T>
            </View>
            <T variant="small" color={c.text} style={{ fontWeight: '700' }}>%{Math.round(l.share * 100)}</T>
          </View>
        )) : <T variant="small">{emptyText}</T>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  box: { width: 118, borderRadius: 10 },
  shape: { height: H + 6, borderWidth: 3, overflow: 'hidden', justifyContent: 'flex-end' },
  // Üstten taban: burun geniş, topuk dar
  sole: { width: 92, borderWidth: 0, borderTopLeftRadius: 42, borderTopRightRadius: 52, borderBottomLeftRadius: 42, borderBottomRightRadius: 40, transform: [{ rotate: '-4deg' }] },
  tank: { width: 112, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  notch: { position: 'absolute', top: 66, width: 104, height: 104, borderRadius: 52 },
  mixer: { ...StyleSheet.absoluteFill, alignItems: 'center', opacity: 0.5 },
  shaft: { width: 4, height: H - 18, borderRadius: 2 },
  blade: { position: 'absolute', width: 42, height: 5, borderRadius: 3 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 11, height: 11, borderRadius: 3 },
});
