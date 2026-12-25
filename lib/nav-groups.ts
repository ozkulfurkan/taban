// Yan menünün (web) içeriği. Saf fonksiyonlar: hangi satır, hangi grup, hangi sayfa seçili.
// Görünürlük erişim kurallarından gelir (lib/access.ts); burada yalnız düzen vardır.
import { canSeePage, type AccessUser } from './access';
import { hiddenByModule } from './modules';
import { buysProducts, companyProfile } from './company-profile';

/** label: translations.ts → nav anahtarı */
export type NavLinkDef = { href: string; label: string };
export type NavGroup = { key: string; label: string; links: NavLinkDef[] };
export type NavItem = ({ type: 'link' } & NavLinkDef) | ({ type: 'group' } & NavGroup);
export type NavUser = AccessUser & { companyType?: string; disabledModules?: string[]; hasMaterials?: boolean };

/** Bu kadar ya da daha az sayfa gören kullanıcıda (usta, nakliyeci) gruplama yapılmaz */
export const FLAT_LIMIT = 6;

const link = (href: string, label: string): NavItem => ({ type: 'link', href, label });
const group = (key: string, label: string, links: Array<[string, string] | false>): NavItem =>
  ({ type: 'group', key, label, links: links.filter((l): l is [string, string] => !!l).map(([href, l]) => ({ href, label: l })) });

export function buildNav(user: NavUser | null | undefined): { main: NavItem[]; footer: NavItem[] } {
  const isAdmin = user?.role === 'ADMIN';
  const manages = isAdmin || user?.role === 'COMPANY_OWNER';
  const profile = companyProfile(user?.companyType);

  const main: NavItem[] = [
    link('/dashboard', 'home'),
    group('sales', 'groupSales', [
      ['/customers', 'customers'],
      ['/invoices', 'sales'],
      // Müşterilerden (portal, bağlı SoleCost firmaları, elle) gelen siparişler
      ['/orders', 'incomingOrders'],
      ['/sevkiyat', 'dispatch'],
      ['/samples', 'samples'],
      manages && ['/portal-admin', 'customerPortal'],
    ]),
    group('purchasing', 'groupPurchasing', [
      ['/suppliers', 'suppliers'],
      ['/purchases', 'purchases'],
      ['/purchases/incoming', 'incomingInvoices'],
      // Bağlı SoleCost tedarikçilerine verilen siparişler
      ['/verilen-siparisler', 'networkOrders'],
    ]),
    !profile.recipe
      ? group('production', 'products', [
        ['/products', 'products'],
        // Hammaddeci alışını hammadde olarak girer; al-sat firmasında yalnız eskiden kalan hammadde varsa görünür
        (!buysProducts(profile.type) || !!user?.hasMaterials) && ['/materials', 'rawMaterials'],
        profile.calculator && ['/hesaplayici', 'calculator'],
        // Al-sat firması: fason modülü açıldıysa
        buysProducts(profile.type) && ['/subcontractors', 'subcontractors'],
        buysProducts(profile.type) && ['/subcontractor-orders', 'subcontractorOrders'],
      ])
      : group('production', 'groupProduction', [
        ['/products', 'products'],
        ['/materials', 'rawMaterials'],
        ['/maliyet', 'costCalc'],
        ['/subcontractors', 'subcontractors'],
        ['/subcontractor-orders', 'subcontractorOrders'],
      ]),
    group('finance', 'groupFinance', [
      ['/accounts', 'accounts'],
      ['/giderler', 'expenses'],
      ['/geciken-alacaklar', 'overdue'],
      ['/cek-portfolyo', 'checkPortfolio'],
      ['/makbuzlar', 'receipts'],
      ['/muhasebe', 'accountant'],
    ]),
    link('/personnel', 'personnel'),
    link('/raporlar', 'reports'),
  ];
  const footer: NavItem[] = [
    group('settings', 'settings', [
      ['/settings', 'generalSettings'],
      manages && ['/settings/efatura', 'einvoiceSettings'],
      manages && ['/settings/users', 'users'],
    ]),
    group('admin', 'groupAdmin', isAdmin ? [
      ['/logs', 'logs'],
      ['/admin/destek', 'supportAdmin'],
      ['/admin', 'admin'],
    ] : []),
  ];

  const disabled = user?.disabledModules ?? [];
  const canSee = (href: string) => canSeePage(user, href) && !hiddenByModule(disabled, href);
  const visible = (items: NavItem[]) => items.flatMap((item): NavItem[] => {
    if (item.type === 'link') return canSee(item.href) ? [item] : [];
    const links = item.links.filter(l => canSee(l.href));
    if (!links.length) return [];
    // Tek sayfa kalan grup açılır satır olmaz. Ayarlar tek kalınca adı "Ayarlar" olarak görünür.
    if (links.length === 1) return [{ type: 'link', href: links[0].href, label: links[0].href === '/settings' ? 'settings' : links[0].label }];
    return [{ ...item, links }];
  });

  const shown = { main: visible(main), footer: visible(footer) };
  if (navLinks([...shown.main, ...shown.footer]).length > FLAT_LIMIT) return shown;
  const flat = (items: NavItem[]) => navLinks(items).map((l): NavItem => ({ type: 'link', ...l }));
  return { main: flat(shown.main), footer: flat(shown.footer) };
}

export function navLinks(items: NavItem[]): NavLinkDef[] {
  return items.flatMap(i => (i.type === 'link' ? [{ href: i.href, label: i.label }] : i.links));
}

/** Bulunulan sayfaya en yakın (en uzun eşleşen) bağlantı: /settings/efatura'da yalnız E-Fatura Ayarları seçilidir */
export function activeHref(pathname: string | null | undefined, hrefs: string[]): string | null {
  if (!pathname) return null;
  return hrefs
    .filter(h => pathname === h || pathname.startsWith(h + '/'))
    .sort((a, b) => b.length - a.length)[0] ?? null;
}

export function groupOf(items: NavItem[], href: string | null): string | null {
  const hit = href ? items.find(i => i.type === 'group' && i.links.some(l => l.href === href)) : undefined;
  return hit?.type === 'group' ? hit.key : null;
}
