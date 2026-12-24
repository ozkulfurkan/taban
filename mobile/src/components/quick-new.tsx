import { router, type Href } from 'expo-router';
import { useState } from 'react';

import { quickNewItems, type QuickNewKey } from '@shared/quick-new';
import { useAuth } from '@/core/auth';
import { useT } from '@/core/i18n';
import { useApi } from '@/core/query';
import type { IconName } from './icon';
import { Picker } from './picker';
import { Sheet } from './sheet';
import { Button } from './ui';

const LOOK: Record<QuickNewKey, { icon: IconName; href?: Href }> = {
  sale: { icon: 'doc', href: '/belgeler/yeni?kind=sale' },
  collection: { icon: 'arrowDown' },
  expense: { icon: 'arrowUp', href: '/hesaplar/gider' },
  customer: { icon: 'userAdd', href: '/cariler/customer/form' },
  product: { icon: 'tag', href: '/urunler/yeni' },
};

/** Ana sayfadaki "Yeni": satış, tahsilat, gider, müşteri, ürün (web'deki üst çubuk düğmesiyle aynı yetkiler) */
export function QuickNew() {
  const t = useT();
  const { user } = useAuth();
  const items = user?.type === 'staff' ? quickNewItems(user) : [];
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const customers = useApi<{ id: string; name: string; phone?: string | null }[]>(picking ? '/api/customers' : null, { minimal: 'true' });
  if (!items.length) return null;
  return (
    <>
      <Button title={t('Yeni')} icon="plus" onPress={() => setOpen(true)} testID="quick-new" />
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('Ne ekleyeceksiniz?')}
        actions={items.map(i => {
          const { icon, href } = LOOK[i.key];
          return {
            label: t(i.label), icon, testID: `quick-new-${i.key}`,
            // iOS kapanan menünün üstünde ikinci pencere açamaz: müşteri seçimi menü kapandıktan sonra açılır
            onPress: () => { if (href) router.push(href); else setTimeout(() => setPicking(true), 350); },
          };
        })} />
      <Picker visible={picking} title={t('Hangi müşteriden?')} loading={customers.isLoading} onClose={() => setPicking(false)}
        items={(customers.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.phone ?? undefined }))}
        onPick={id => { setPicking(false); router.push(`/cariler/customer/${id}/hareket`); }} />
    </>
  );
}
