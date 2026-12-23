import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useAuth } from '@/core/auth';
import { INTRO_KEY, dayKey, endIntro, introActive, introMode, type IntroMode } from '@/core/intro';
import { getItem, setItem } from '@/core/storage';
import { FULL, SHORT, landings } from './intro/gait';
import { IntroScene } from './intro/scene';

// Açılış: bir çift ayakkabı (SOLE / COST) yürür, S ve C izini bırakır, son adımda ayakkabı biçiminde bir pencere
// açılıp uygulamayı gösterir. Yalnız soğuk açılışta oynar; dokununca hemen geçer.
// Telefonun açılış ekranı da aynı bordo zemin ve aynı logodur (app.json), geçiş kesintisizdir.

const SKIP_MS = 220;
const STILL_MS = 1100;
/** Sahnede bir sorun olsa da perde bu süre sonunda kalkar */
const WATCHDOG_MS = 4000;

export function Welcome() {
  const { ready, user } = useAuth();
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(introActive);
  const [mode, setMode] = useState<IntroMode | null>(null);
  const t = useSharedValue(0);
  const overlay = useSharedValue(1);
  const closing = useRef(false);

  const finish = useCallback(() => { endIntro(); setVisible(false); }, []);
  const fadeOut = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    overlay.set(withTiming(0, { duration: SKIP_MS, easing: Easing.out(Easing.quad) }));
    setTimeout(finish, SKIP_MS);
  }, [overlay, finish]);

  // Bugün gösterildi mi: okunamazsa tam sahne oynar, açılış beklemez
  useEffect(() => {
    if (!visible) return;
    const today = dayKey(new Date());
    getItem(INTRO_KEY).catch(() => null).then(last => {
      setMode(introMode(last, today, reduce));
      if (last !== today) void setItem(INTRO_KEY, today).catch(() => {});
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Oturum yüklenince başlar (adıyla karşılamak ve arkada ana sayfayı hazırlamak için)
  const started = visible && ready && mode !== null;
  useEffect(() => {
    if (!started) return;
    const timers = [setTimeout(finish, WATCHDOG_MS)];
    if (mode === 'still') {
      timers.push(setTimeout(fadeOut, STILL_MS));
    } else {
      const tl = mode === 'full' ? FULL : SHORT;
      t.set(withTiming(tl.end, { duration: tl.end, easing: Easing.linear }));
      timers.push(setTimeout(() => { if (!closing.current) finish(); }, tl.end + 40));
      if (Platform.OS !== 'web') {
        for (const s of landings(tl)) {
          timers.push(setTimeout(() => { if (!closing.current) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); }, s.at));
        }
      }
    }
    return () => timers.forEach(clearTimeout);
  }, [started, mode, t, finish, fadeOut]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));
  if (!visible) return null;
  const tl = mode === 'short' ? SHORT : FULL;
  // Hareketsiz sürüm: çiftin durduğu kare
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, overlayStyle]} testID="welcome">
      {mode === 'still' ? <Still name={firstName(user?.name)} /> : <IntroScene t={t} tl={tl} name={firstName(user?.name)} />}
      <Pressable style={StyleSheet.absoluteFill} onPress={fadeOut} accessibilityRole="button" accessibilityLabel="SoleCost açılıyor. Geçmek için dokunun" testID="welcome-skip" />
    </Animated.View>
  );
}

function Still({ name }: { name?: string }) {
  const t = useSharedValue(FULL.openAt - 100);
  return <View style={StyleSheet.absoluteFill}><IntroScene t={t} tl={FULL} name={name} /></View>;
}

const firstName = (name?: string | null) => name?.trim().split(/\s+/)[0] || undefined;

const styles = StyleSheet.create({ root: { zIndex: 1000, elevation: 1000 } });
