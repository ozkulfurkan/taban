// "+ Yeni" düğmesi (web üst çubuk, mobil ana sayfa): her sayfadan en sık açılan kayıtlar.
import { canSeePage, isRestricted, type AccessUser } from './access';

export type QuickNewKey = 'sale' | 'collection' | 'expense' | 'customer' | 'product';
const ITEMS: Array<{ key: QuickNewKey; label: string; page: string }> = [
  { key: 'sale', label: 'Satış', page: '/invoices' },
  { key: 'collection', label: 'Tahsilat', page: '/customers' },
  { key: 'expense', label: 'Gider', page: '/giderler' },
  { key: 'customer', label: 'Müşteri', page: '/customers' },
  { key: 'product', label: 'Ürün', page: '/products' },
];

/** Kullanıcının ekleyebileceği kayıtlar; salt okunur ve kısıtlı profilde (usta, nakliyeci) boş: düğme görünmez */
export function quickNewItems(user: AccessUser | null | undefined) {
  if (!user || user.type === 'portal' || user.role === 'VIEWER' || isRestricted(user)) return [];
  return ITEMS.filter(i => canSeePage(user, i.page));
}
