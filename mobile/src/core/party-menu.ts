import type { Href } from 'expo-router';
import type { IconName } from '@/components/icon';
import type { PartyKind } from './statement';

// Cari ekranı: her gün kullanılanlar düğme olarak kalır, geri kalanı sağ üstteki ☰ menüsünde gruplanır.

export type PartyAction = {
  id: string; label: string; icon: IconName; testID: string; destructive?: boolean;
  /** Açılacak ekran; yoksa ekran kendi işlemini yapar (link paylaşma, silme) */
  href?: Href;
};
export type PartyMenuGroup = { title: string; items: PartyAction[] };

export type PartyAccess = {
  kind: PartyKind; id: string;
  canWrite: boolean; canDelete: boolean; seesSamples: boolean;
  /** Firma ağı: bağlı tedarikçiye sipariş verilir */
  orderLink?: { id: string; name: string } | null;
  /** Firma ağı: karşı tarafın ekstresi */
  counterLinkId?: string | null;
};

const statement = (a: PartyAccess): PartyAction =>
  ({ id: 'statement', label: 'Ekstre', icon: 'doc', testID: 'party-statement', href: `/cariler/${a.kind}/${a.id}/ekstre` });

/** Ekranda kalan düğmeler (en çok 4; ilki vurgulu) */
export function partyMainActions(a: PartyAccess): PartyAction[] {
  if (!a.canWrite) return [statement(a)];
  const customer = a.kind === 'customer';
  const base = `/cariler/${a.kind}/${a.id}` as const;
  return [
    { id: 'payment', label: customer ? 'Tahsilat Al' : 'Ödeme Yap', icon: customer ? 'arrowDown' : 'arrowUp', testID: 'party-payment', href: `${base}/hareket` },
    { id: 'doc', label: customer ? 'Satış' : 'Alış', icon: 'plus', testID: 'party-new-doc', href: `${base}/yeni` },
    ...(customer ? [{ id: 'cek', label: 'Çek al', icon: 'cheque', testID: 'party-new-cek', href: `/cekler/yeni?customerId=${a.id}` } as PartyAction] : []),
    ...(!customer && a.orderLink ? [{
      id: 'network-order', label: 'Sipariş ver', icon: 'cart', testID: 'party-network-order',
      href: `/siparis/ver?linkId=${a.orderLink.id}&name=${encodeURIComponent(a.orderLink.name)}`,
    } as PartyAction] : []),
    statement(a),
  ];
}

/** ☰ menüsü; boş kalan grup çıkmaz */
export function partyMenu(a: PartyAccess): PartyMenuGroup[] {
  const customer = a.kind === 'customer';
  const base = `/cariler/${a.kind}/${a.id}` as const;
  const groups: { title: string; items: (PartyAction | false)[] }[] = [
    { title: 'İşlemler', items: [
      a.canWrite && customer && { id: 'order', label: 'Sipariş al', icon: 'orders', testID: 'party-new-order', href: `/siparis/yeni?customerId=${a.id}` },
      a.canWrite && { id: 'credit', label: 'Alacak fişi', icon: 'arrowDown', testID: 'pay-credit-note', href: `${base}/fis?tip=${encodeURIComponent('Alacak Fişi')}` },
      a.canWrite && { id: 'debit', label: 'Borç fişi', icon: 'arrowUp', testID: 'pay-debit-note', href: `${base}/fis?tip=${encodeURIComponent('Borç Fişi')}` },
    ] },
    { title: 'Belgeler', items: [
      customer && { id: 'proformas', label: 'Proformalar', icon: 'doc', testID: 'party-proformas', href: `/belgeler?tab=proforma&customerId=${a.id}` },
      { id: 'receipts', label: 'Makbuzlar', icon: 'doc', testID: 'party-receipts', href: `${base}/makbuzlar` },
      customer && a.seesSamples && { id: 'samples', label: 'Numuneler', icon: 'send', testID: 'party-samples', href: `/numune?customerId=${a.id}` },
      !!a.counterLinkId && { id: 'counter', label: 'Karşı ekstre', icon: 'transfer', testID: 'party-counter-statement', href: `${base}/ekstre?link=${a.counterLinkId}` },
    ] },
    { title: 'Paylaş', items: [
      { id: 'link', label: 'Ekstre linki gönder', icon: 'link', testID: 'party-link' },
      a.canWrite && customer && { id: 'portal', label: 'Portal / davet', icon: 'userAdd', testID: 'party-portal', href: `/cariler/customer/${a.id}/portal` },
    ] },
    { title: customer ? 'Müşteri kartı' : 'Tedarikçi kartı', items: [
      a.canWrite && { id: 'edit', label: 'Düzenle', icon: 'edit', testID: 'party-edit', href: `/cariler/${a.kind}/form?id=${a.id}` },
      a.canDelete && { id: 'delete', label: 'Sil', icon: 'trash', testID: 'party-delete', destructive: true },
    ] },
  ];
  return groups.map(g => ({ title: g.title, items: g.items.filter((i): i is PartyAction => !!i) })).filter(g => g.items.length);
}
