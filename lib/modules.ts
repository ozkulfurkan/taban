// B-4: firma menüde kullanmadığı modülleri gizleyebilir. Yalnız menü (web; mobil sonra) gizlenir,
// sayfa ve API erişimi kapanmaz. Boş liste = hepsi açık.
export const MODULES = [
  { key: 'fason', label: 'Fason (fasoncular ve fason siparişleri)', paths: ['/subcontractors', '/subcontractor-orders'] },
  { key: 'personel', label: 'Personel takip', paths: ['/personnel'] },
  { key: 'portal', label: 'Müşteri portalı', paths: ['/portal-admin'] },
  { key: 'cek', label: 'Çek portföyü', paths: ['/cek-portfolyo'] },
  { key: 'sevkiyat', label: 'Sevkiyat (sevk fişi)', paths: ['/sevkiyat'] },
  { key: 'verilen', label: 'Verilen siparişler', paths: ['/verilen-siparisler'] },
  { key: 'numune', label: 'Numune takibi', paths: ['/samples'] },
  { key: 'raporlar', label: 'Raporlar', paths: ['/raporlar'] },
] as const;

export type ModuleKey = (typeof MODULES)[number]['key'];
const KEYS = new Set<string>(MODULES.map(m => m.key));

/** Geçerli modül anahtarları (tekrarsız) */
export function cleanModules(v: unknown): string[] {
  return Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === 'string' && KEYS.has(x)))) : [];
}

/** Menü bağlantısı kapalı bir modüle mi ait */
export function hiddenByModule(disabled: string[] | null | undefined, href: string) {
  if (!disabled?.length) return false;
  const path = href.split('?')[0];
  return MODULES.some(m => disabled.includes(m.key) && m.paths.some(p => path === p || path.startsWith(p + '/')));
}
