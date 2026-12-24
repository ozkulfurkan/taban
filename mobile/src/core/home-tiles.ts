import type { Href } from 'expo-router';
import type { IconName } from '@/components/icon';

// Ana sayfa kutucukları, başlıklar altında. Sayfa açmak / kapatmak için bu listeyi düzenlemek yeterli.
// Ana sayfada olmayanların yeri:
//   Gelen e-Faturalar → Alışlar · İadeler → Satışlar / Alışlar sekmesi · Katalog → Ürünler
//   Firma Ağı → Ayarlar · Ayarlar → sağ üstteki dişli

export type Tone = 'primary' | 'success' | 'warning' | 'neutral';
export type Tile = {
  label: string; icon: IconName; href: Href; tone: Tone; testID: string;
  /** Web'deki sayfa izni; yoksa kısıtlı profil dışında herkes görür */
  page?: string;
  /** Web'deki modül anahtarı (lib/modules.ts); firma kapattıysa gizlenir */
  module?: string;
  badge?: 'incoming';
};
export type TileGroup = { title: string; tiles: Tile[] };

// Ticari grubunda sütunlar eşleşir: üst satır müşteri tarafı, alt satır tedarikçi tarafı ve sevk
export const HOME_GROUPS: TileGroup[] = [
  { title: 'Ticari', tiles: [
    { label: 'Müşteriler', icon: 'people', href: '/cariler?kind=customer', tone: 'primary', testID: 'home-customers' },
    { label: 'Satışlar', icon: 'doc', href: '/belgeler?tab=sale', tone: 'primary', testID: 'home-sales' },
    { label: 'Siparişler', icon: 'orders', href: '/siparis', tone: 'primary', page: 'orders', testID: 'home-orders' },
    { label: 'Tedarikçiler', icon: 'building', href: '/cariler?kind=supplier', tone: 'primary', testID: 'home-suppliers' },
    { label: 'Alışlar', icon: 'cart', href: '/belgeler?tab=purchase', tone: 'primary', badge: 'incoming', testID: 'home-purchases' },
    { label: 'Sevkiyat', icon: 'truck', href: '/sevkiyat', tone: 'primary', page: 'sevkiyat', module: 'sevkiyat', testID: 'home-dispatch' },
  ] },
  { title: 'Finans', tiles: [
    { label: 'Kasa & Banka', icon: 'bank', href: '/hesaplar', tone: 'success', testID: 'home-accounts' },
    { label: 'Giderler', icon: 'wallet', href: '/hesaplar/giderler', tone: 'success', page: 'accounts', testID: 'home-expenses' },
    { label: 'Çekler', icon: 'cheque', href: '/cekler', tone: 'success', module: 'cek', testID: 'home-cekler' },
    { label: 'Gecikenler', icon: 'alert', href: '/raporlar/gecikenler', tone: 'success', page: 'customers', testID: 'home-overdue' },
    { label: 'Raporlar', icon: 'chart', href: '/raporlar', tone: 'success', page: 'dashboard', module: 'raporlar', testID: 'home-reports' },
  ] },
  { title: 'Ürün ve üretim', tiles: [
    { label: 'Ürünler', icon: 'tag', href: '/urunler', tone: 'warning', testID: 'home-products' },
    { label: 'Stok', icon: 'box', href: '/stok', tone: 'warning', testID: 'home-stock' },
    // Tabancıda ürün reçetesini yazar (Ürünler izni); hammaddecide izin aranmaz (canCost)
    { label: 'Maliyet Hesaplama', icon: 'calculator', href: '/maliyet', tone: 'warning', testID: 'home-cost' },
    { label: 'Numuneler', icon: 'send', href: '/numune', tone: 'warning', page: 'samples', module: 'numune', testID: 'home-samples' },
    { label: 'Personel', icon: 'badge', href: '/personel', tone: 'neutral', page: 'personnel', module: 'personel', testID: 'home-personnel' },
  ] },
];

export type HomeAccess = {
  /** Firma sahibi / yönetici: tüm kutucuklar */
  owner: boolean;
  pages: string[];
  /** Usta / nakliyeci: yalnız izinli sayfaların kutucukları; cari, kasa, stok, fiyat görünmez */
  restricted: boolean;
  materialSupplier: boolean;
  /** Reçetesi ve hesaplayıcısı olmayan firma (alım-satım, hizmet): Maliyet Hesaplama kutucuğu yok */
  noCosting?: boolean;
  moduleOff: (key: string) => boolean;
};

/** Kullanıcının göreceği gruplar (boş kalan grup çıkmaz). İzinler web'deki sayfa izinleriyle aynıdır. */
export function visibleGroups(a: HomeAccess): TileGroup[] {
  const has = (p: string) => a.pages.includes(p)
    // Usta: "orders-view" (salt okunur) ve "material-orders" (hammadde siparişi) izinleri de Siparişler'i açar
    || (p === 'orders' && (a.pages.includes('orders-view') || a.pages.includes('material-orders')))
    // Numune ve sevk fişi: sipariş düzenleme izni de yeter (web /api/dispatches ile aynı)
    || ((p === 'samples' || p === 'sevkiyat') && a.pages.includes('orders'));
  const canCost = a.owner || a.materialSupplier || a.pages.includes('products');
  const costing = canCost && !a.noCosting;
  const visible = (t: Tile) => {
    if (t.module && a.moduleOff(t.module)) return false;
    if (t.testID === 'home-cost' && !costing) return false;
    if (a.restricted) return !!t.page && has(t.page);
    return !t.page || a.owner || has(t.page);
  };
  return HOME_GROUPS.map(g => ({ ...g, title: a.noCosting && g.title === 'Ürün ve üretim' ? 'Ürün ve stok' : g.title, tiles: g.tiles.filter(visible) })).filter(g => g.tiles.length);
}
