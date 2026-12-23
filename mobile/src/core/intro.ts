import { useSyncExternalStore } from 'react';

// Açılış sahnesi: günün ilk açılışında tam, sonrakilerde kısa; "hareketi azalt" açıksa yalnız geçiş.
export type IntroMode = 'full' | 'short' | 'still';
export const INTRO_KEY = 'solecost.intro-day';

/** Cihazın yerel günü (YYYY-AA-GG) */
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function introMode(lastDay: string | null, today: string, reduceMotion: boolean): IntroMode {
  if (reduceMotion) return 'still';
  return lastDay === today ? 'short' : 'full';
}

// Sahne ekrandayken durum çubuğu beyaz olur (bordo zemin); kök yığın buradan izler
let active = true;
const listeners = new Set<() => void>();
export function endIntro() {
  active = false;
  listeners.forEach(l => l());
}
export const introActive = () => active;
export const useIntroActive = () =>
  useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, introActive, introActive);
