import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Colors } from '@/constants/theme';
import { HALF_GAP, SHOE, coverScale, footPose, landings, smooth, type Foot, type Timeline } from './gait';
import { Footprint, Shoe, ShoeShadow, outlinePath } from './shoe';
import { useT } from '@/core/i18n';

// Açılış sahnesi: tüm hareket tek süreden (t, ms) türer. Zemin, ayakkabı biçiminde delinip büyüyen bir perdedir;
// delikten arkadaki uygulama görünür.

const BRAND = Colors.light.strong;
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

type Layout = { w: number; h: number; u: number; cx: number; top: number };

function useLayout(): Layout {
  const { width: w, height: h } = useWindowDimensions();
  const u = Math.min(w / 390, h / 844);
  return { w, h, u, cx: w / 2, top: (h - 844 * u) / 2 };
}

/** Son adım: sağ ayakkabının biçimi ekranı kaplayana kadar büyür */
function windowPath(t: number, tl: Timeline, l: Layout, grow: number) {
  'worklet';
  const k = Math.min(1, Math.max(0, (t - tl.openAt) / (tl.end - tl.openAt)));
  const e = k * k * k;
  const move = smooth(0, 0.8, k);
  const x0 = l.cx + HALF_GAP * l.u;
  const y0 = l.top + tl.restY * l.u;
  return outlinePath((l.u + (coverScale(l.w, l.h) - l.u) * e) * grow, x0 + (l.w / 2 - x0) * move, y0 + (l.h / 2 - y0) * move, false);
}

function Curtain({ t, tl, l }: { t: SharedValue<number>; tl: Timeline; l: Layout }) {
  const frame = `M0 0H${l.w}V${l.h}H0Z`;
  const curtain = useAnimatedProps(() => ({ d: t.value > tl.openAt ? `${frame} ${windowPath(t.value, tl, l, 1)}` : frame }));
  const rim = useAnimatedProps(() => ({
    d: windowPath(t.value, tl, l, 1.07),
    opacity: t.value > tl.openAt ? 0.9 * (1 - smooth(0.55, 0.95, (t.value - tl.openAt) / (tl.end - tl.openAt))) : 0,
  }));
  return (
    <Svg width={l.w} height={l.h} style={StyleSheet.absoluteFill}>
      <AnimatedPath animatedProps={curtain} fill={BRAND} fillRule="evenodd" />
      <AnimatedPath animatedProps={rim} fill="none" stroke="#F3D9C4" strokeWidth={3} strokeDasharray="12 8" strokeLinecap="round" />
    </Svg>
  );
}

/** Zeminin derinliği: ortada hafif ışık, yürüyüş yönünde dikiş sıraları */
function Floor({ l }: { l: Layout }) {
  const gap = 58 * l.u;
  const rows = Array.from({ length: Math.ceil(l.w / gap) + 1 }, (_, i) => l.w / 2 + (i - Math.floor(l.w / gap / 2) - 0.5) * gap);
  return (
    <Svg width={l.w} height={l.h} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="floorGlow" cx="0.5" cy="0.42" r="0.75">
          <Stop offset="0" stopColor="#A83A54" stopOpacity="0.62" /><Stop offset="1" stopColor="#3D0A17" stopOpacity="0.55" />
        </RadialGradient>
      </Defs>
      <Rect width={l.w} height={l.h} fill="url(#floorGlow)" />
      {rows.map(x => <Path key={x} d={`M${x} 0V${l.h}`} stroke="#F3D9C4" strokeWidth={1.2} strokeDasharray="9 8" opacity={0.07} />)}
    </Svg>
  );
}

function Print({ t, tl, l, foot, letter, y, at }: { t: SharedValue<number>; tl: Timeline; l: Layout; foot: Foot; letter: 'S' | 'C'; y: number; at: number }) {
  const w = SHOE.w * l.u;
  const x = l.cx + (foot === 'L' ? -1 : 1) * HALF_GAP * l.u;
  const style = useAnimatedStyle(() => ({ opacity: t.value >= at ? 1 : 0 }));
  return (
    <Animated.View style={[styles.abs, { left: x - w / 2, top: l.top + (y - SHOE.h / 2) * l.u, transform: [{ rotate: foot === 'L' ? '-3deg' : '3deg' }] }, style]}>
      <Footprint foot={foot} letter={letter} width={w} />
    </Animated.View>
  );
}

/** Basınca yerden kalkan toz: genişleyip solan noktalar */
function Dust({ t, l, foot, at, y }: { t: SharedValue<number>; l: Layout; foot: Foot; at: number; y: number }) {
  const w = 210 * l.u; const h = 330 * l.u;
  const x = l.cx + (foot === 'L' ? -1 : 1) * HALF_GAP * l.u;
  const style = useAnimatedStyle(() => {
    const k = Math.min(1, Math.max(0, (t.value - at) / 420));
    const e = 1 - (1 - k) * (1 - k);
    return { opacity: k > 0 && k < 1 ? 0.5 * (1 - k) : 0, transform: [{ scale: 0.72 + 0.34 * e }] };
  });
  return (
    <Animated.View style={[styles.abs, { left: x - w / 2, top: l.top + y * l.u - h / 2 }, style]}>
      <Svg width={w} height={h} viewBox="0 0 210 330">
        {Array.from({ length: 22 }, (_, i) => {
          const a = (i / 22) * Math.PI * 2; const r = 3 + ((i * 7) % 5) * 1.5; const out = 0.88 + ((i * 5) % 4) * 0.035;
          return <Path key={i} d={`M${105 + Math.cos(a) * 92 * out - r} ${165 + Math.sin(a) * 152 * out}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`} fill="#F3D9C4" />;
        })}
      </Svg>
    </Animated.View>
  );
}

function Walker({ t, tl, l, foot, label }: { t: SharedValue<number>; tl: Timeline; l: Layout; foot: Foot; label: 'SOLE' | 'COST' }) {
  // Havadayken büyüdüğü için büyük çizilip küçültülür (kenarlar net kalır)
  const over = 1.25;
  const w = SHOE.w * l.u * over; const h = SHOE.h * l.u * over;
  const { steps, openAt, end } = tl;
  const box = { left: l.cx - w / 2, top: l.top - h / 2, width: w, height: h };

  const shadow = useAnimatedStyle(() => {
    const p = footPose(steps, foot, t.value);
    const away = foot === 'L' ? -90 * smooth(openAt - 90, openAt + 170, t.value) : 0;
    return {
      opacity: (0.75 - 0.42 * p.lift) * (1 - smooth(openAt, openAt + 130, t.value)),
      transform: [
        { translateX: (p.x + away + 5 + 26 * p.lift) * l.u }, { translateY: (p.y + 7 + 34 * p.lift) * l.u },
        { rotate: `${p.yaw}deg` }, { scale: (1 + 0.1 * p.lift) / over },
      ],
    };
  });
  const shoe = useAnimatedStyle(() => {
    const p = footPose(steps, foot, t.value);
    const k = smooth(openAt - 90, openAt + 170, t.value);
    // Perde açılırken sağ tek pencereye karışır, sol tek yana çekilir
    const away = foot === 'L' ? -90 * k : 0;
    return {
      opacity: 1 - smooth(openAt, foot === 'L' ? openAt + 240 : openAt + 150, t.value),
      transform: [
        { translateX: (p.x + away) * l.u }, { translateY: (p.y - 14 * p.lift) * l.u },
        { perspective: 900 }, { rotate: `${p.yaw}deg` }, { rotateX: `${p.pitch}deg` },
        { scale: (1 + 0.15 * p.lift + (foot === 'R' && t.value < end ? 0.05 * k : 0)) / over },
      ],
    };
  });
  return (
    <>
      <Animated.View style={[styles.abs, box, shadow]}><ShoeShadow foot={foot} width={w} /></Animated.View>
      <Animated.View style={[styles.abs, box, shoe]}><Shoe foot={foot} label={label} width={w} /></Animated.View>
    </>
  );
}

/** Çift durunca üzerinden geçen ışık */
function Glint({ t, tl, l }: { t: SharedValue<number>; tl: Timeline; l: Layout }) {
  const y = l.top + tl.restY * l.u;
  const x = HALF_GAP * l.u;
  const at = tl.glintAt;
  const props = useAnimatedProps(() => ({ x: -140 + (l.w + 280) * smooth(at, at + 460, t.value), opacity: t.value > at && t.value < at + 460 ? 1 : 0 }));
  return (
    <Svg width={l.w} height={l.h} style={StyleSheet.absoluteFill}>
      <Defs>
        <ClipPath id="pair"><Path d={`${outlinePath(l.u, l.cx - x, y, true)} ${outlinePath(l.u, l.cx + x, y, false)}`} /></ClipPath>
        <LinearGradient id="glint" x1="0" y1="0" x2="1" y2="0.25">
          <Stop offset="0.1" stopColor="#FFFFFF" stopOpacity="0" /><Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.75" /><Stop offset="0.9" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <AnimatedRect animatedProps={props} y={0} width={110 * l.u} height={l.h} fill="url(#glint)" clipPath="url(#pair)" />
    </Svg>
  );
}

export function IntroScene({ t, tl, name }: { t: SharedValue<number>; tl: Timeline; name?: string }) {
  const l = useLayout();
  const { openAt, greetAt } = tl;
  const stage = useAnimatedStyle(() => ({ opacity: 1 - smooth(openAt, openAt + 200, t.value) }));
  // İlk kare telefonun açılış ekranıyla aynı düz bordo; ışık sonra gelir
  const floor = useAnimatedStyle(() => ({ opacity: smooth(0, 320, t.value) }));
  const logo = useAnimatedStyle(() => {
    const k = smooth(60, 300, t.value);
    return { opacity: 1 - k, transform: [{ scale: 1 - 0.25 * k }] };
  });
  const say = useT();
  const greet = useAnimatedStyle(() => {
    const k = smooth(greetAt, greetAt + 380, t.value);
    return { opacity: k, transform: [{ translateY: (1 - k) * 16 }] };
  });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Curtain t={t} tl={tl} l={l} />
      <Animated.View style={[StyleSheet.absoluteFill, stage]}>
        <Animated.View style={[StyleSheet.absoluteFill, floor]}><Floor l={l} /></Animated.View>
        {tl.prints.map(p => <Print key={p.letter} t={t} tl={tl} l={l} {...p} />)}
        {landings(tl).map(d => <Dust key={`${d.foot}${d.at}`} t={t} l={l} foot={d.foot} at={d.at} y={d.y} />)}
        <Animated.View style={[styles.greet, { bottom: l.top + 30 * l.u }, greet]}>
          <Text style={[styles.hello, { fontSize: 21 * l.u }]} numberOfLines={1}>{name ? say('Hoş geldiniz, {name}', { name }) : say('Hoş geldiniz')}</Text>
        </Animated.View>
      </Animated.View>
      <Walker t={t} tl={tl} l={l} foot="L" label="SOLE" />
      <Walker t={t} tl={tl} l={l} foot="R" label="COST" />
      {tl.glintAt < tl.end ? <Glint t={t} tl={tl} l={l} /> : null}
      {/* Telefonun açılış ekranındaki logo: aynı yer, aynı boy (app.json → imageWidth 76) */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, logo]}>
        <Image source={require('../../../assets/images/splash-icon.png')} style={{ width: 76, height: 76 }} resizeMode="contain" fadeDuration={0} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  greet: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  hello: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 0.2 },
});
