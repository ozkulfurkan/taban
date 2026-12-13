import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { parseDraft, serializeDraft, type OrderDraft } from './order-quick';

// G-27 A-7: yarım kalan siparişin taslağı (müşteri başına). Telefonda uygulama belgelerinde bir dosya,
// web önizlemesinde localStorage. Okuma/yazma hatası sipariş girişini engellemez.
const web = Platform.OS === 'web';
const name = (scope: string) => `siparis-taslak-${scope.replace(/[^\w-]+/g, '_')}.json`;

function readRaw(scope: string): string | null {
  if (web) return globalThis.localStorage?.getItem(name(scope)) ?? null;
  const f = new File(Paths.document, name(scope));
  return f.exists ? f.textSync() : null;
}

export function loadDraft(scope: string): OrderDraft | null {
  try { return parseDraft(readRaw(scope)); } catch { return null; }
}

export function saveDraft(scope: string, d: Omit<OrderDraft, 'at'>) {
  try {
    const raw = serializeDraft(d);
    if (!raw) return clearDraft(scope);
    if (web) { globalThis.localStorage?.setItem(name(scope), raw); return; }
    const f = new File(Paths.document, name(scope));
    if (!f.exists) f.create();
    f.write(raw);
  } catch { /* taslak saklanamadı: yok say */ }
}

export function clearDraft(scope: string) {
  try {
    if (web) { globalThis.localStorage?.removeItem(name(scope)); return; }
    const f = new File(Paths.document, name(scope));
    if (f.exists) f.delete();
  } catch { /* yok say */ }
}
