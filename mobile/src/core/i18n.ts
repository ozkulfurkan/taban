import { getLocales } from 'expo-localization';
import { useSyncExternalStore } from 'react';

import { getItem, setItem } from './storage';
import { translate, qtyIn, type Lang } from './i18n-core';

export type { Lang };

// Uygulama dili (Türkçe / English). Metnin Türkçesi anahtardır: t('Giriş yap') → "Sign in"; çevirisi yoksa Türkçe kalır.
// Firma kullanıcısında dil hesaptan gelir (web ile aynı ayar); girişte ve portalda cihazda saklanan seçim, yoksa telefonun dili.
const KEY = 'solecost.lang';
const phoneLang = (): Lang => { try { return getLocales()[0]?.languageCode === 'tr' ? 'tr' : 'en'; } catch { return 'tr'; } };

const make = (lang: Lang) => Object.assign((text: string, vars?: Record<string, string | number>) => translate(lang, text, vars), {
  lang,
  /** Miktar ve birim: "36 çift" / "36 pairs" */
  qty: (n?: number | null, unit?: string | null) => qtyIn(lang, n, unit),
});
export type Translate = ReturnType<typeof make>;
const T: Record<Lang, Translate> = { tr: make('tr'), en: make('en') };

let device: Lang = phoneLang();
let account: Lang | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const current = (): Lang => account ?? device;
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Açılışta cihazdaki seçimi yükler */
export async function loadLang() {
  const saved = await getItem(KEY).catch(() => null);
  if (saved === 'tr' || saved === 'en') { device = saved; emit(); }
}
/** Firma kullanıcısının hesap dili; portalda ve çıkışta null */
export function setAccountLang(lang: string | null | undefined) {
  const next = lang === 'tr' || lang === 'en' ? lang : null;
  if (next !== account) { account = next; emit(); }
}
export function setDeviceLang(lang: Lang) {
  device = lang; emit();
  void setItem(KEY, lang).catch(() => {});
}

/** Bileşenlerde: const t = useT(); dil değişince ekran kendiliğinden yenilenir */
export const useT = (): Translate => T[useSyncExternalStore(subscribe, current, current)];
/** Bileşen dışında (hata mesajı, bildirim penceresi) */
export const tNow = (): Translate => T[current()];
