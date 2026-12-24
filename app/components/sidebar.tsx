'use client';

import { hiddenByModule } from '@/lib/modules';
import { useSession, signOut } from 'next-auth/react';
import { canSeePage } from '@/lib/access';
import { activeHref, buildNav, groupOf, navLinks, type NavItem, type NavLinkDef } from '@/lib/nav-groups';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Settings, Shield, Menu, X, ChevronLeft, ChevronRight,
  Users, Truck, BoxIcon, Receipt, Package, Landmark, ScrollText, ShoppingCart, Wallet,
  UserCog, Calculator, Globe, Factory, ClipboardList, UserCheck, LifeBuoy, LogOut, Send, BarChart3, PackageOpen, FileCheck, Clock, Download
} from '@/app/components/icons';
import { useEffect, useId, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useLanguage } from '@/lib/i18n/language-context';
import { BrandMark } from '@/app/components/brand-mark';

const GROUP_ICONS: Record<string, any> = {
  sales: Receipt, purchasing: ShoppingCart, production: BoxIcon, finance: Wallet, settings: Settings, admin: Shield,
};
// Doğrudan görünen satırların simgeleri (grup içindeki sayfalar simgesizdir; düz listede hepsi gerekir)
const LINK_ICONS: Record<string, any> = {
  '/dashboard': LayoutDashboard, '/customers': Users, '/invoices': Receipt, '/orders': ClipboardList, '/sevkiyat': Truck,
  '/samples': PackageOpen, '/portal-admin': Globe, '/suppliers': Truck, '/purchases': ShoppingCart, '/purchases/incoming': FileCheck,
  '/verilen-siparisler': Send, '/products': BoxIcon, '/hesaplayici': Calculator, '/materials': Package, '/maliyet': Calculator,
  '/subcontractors': Factory, '/subcontractor-orders': Factory, '/accounts': Landmark, '/geciken-alacaklar': Clock, '/giderler': Wallet, '/cek-portfolyo': ScrollText, '/makbuzlar': FileCheck, '/muhasebe': Download,
  '/personnel': UserCheck, '/raporlar': BarChart3, '/settings': Settings, '/settings/efatura': FileCheck, '/settings/users': UserCog,
  '/logs': ClipboardList, '/admin/destek': LifeBuoy, '/admin': Shield,
};
const COLLAPSED_KEY = 'sidebar_collapsed';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400';

type ContentProps = {
  main: NavItem[];
  footer: NavItem[];
  active: string | null;
  collapsed?: boolean;
  /** Telefondaki çekmece: satırlar daha yüksek, altta çıkış */
  mobile?: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  onToggleCollapsed?: () => void;
};

/** Grubun sayfaları: açık satırın altında ya da dar menünün yanındaki pencerede */
function SubLinks({ links, active, mobile, onNavigate }: { links: NavLinkDef[]; active: string | null; mobile?: boolean; onNavigate?: () => void }) {
  const { t } = useLanguage();
  return (
    <>
      {links.map(l => {
        const on = l.href === active;
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={onNavigate}
            aria-current={on ? 'page' : undefined}
            className={`relative block rounded-lg px-3 ${mobile ? 'py-2.5 text-sm' : 'py-1.5 text-[13px]'} transition-colors ${FOCUS} ${
              on
                ? 'bg-brand-50 text-brand-800 font-semibold before:absolute before:-left-[9px] before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-brand-700'
                : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
            }`}
          >
            {t('nav', l.label)}
          </Link>
        );
      })}
    </>
  );
}

function NavContent({ main, footer, active, collapsed = false, mobile = false, onNavigate, onClose, onToggleCollapsed }: ContentProps) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const uid = useId();
  const activeGroup = groupOf([...main, ...footer], active);
  // Bulunulan sayfanın grubu açık gelir; aynı anda tek grup açıktır
  const [open, setOpen] = useState<string | null>(activeGroup);
  useEffect(() => { setOpen(activeGroup); }, [activeGroup]);

  // Dar menü: grubun sayfaları yandaki pencerede. Liste kaydığı için konum ekrana göre verilir.
  const [fly, setFly] = useState<{ key: string; top?: number; bottom?: number } | null>(null);
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const flyButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { setFly(null); setTip(null); }, [collapsed, active]);
  useEffect(() => {
    if (!fly) return;
    flyRef.current?.querySelector('a')?.focus();
    const close = (e: MouseEvent) => {
      const el = e.target as Node;
      if (!flyRef.current?.contains(el) && !flyButton.current?.contains(el)) setFly(null);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setFly(null); flyButton.current?.focus(); } };
    const gone = () => setFly(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', gone);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', gone);
    };
  }, [fly]);

  const toggleGroup = (key: string, button: HTMLButtonElement) => {
    if (!collapsed) { setOpen(o => (o === key ? null : key)); return; }
    flyButton.current = button;
    setTip(null);
    const r = button.getBoundingClientRect();
    setFly(f => (f?.key === key ? null
      : r.top > window.innerHeight / 2 ? { key, bottom: window.innerHeight - r.bottom } : { key, top: r.top }));
  };
  const tipFor = (label: string) => collapsed ? {
    onMouseEnter: (e: React.MouseEvent) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label, top: r.top + r.height / 2 }); },
    onMouseLeave: () => setTip(null),
  } : {};

  const row = `relative w-full flex items-center gap-3 rounded-lg ${mobile ? 'py-3 text-[15px]' : 'py-2 text-[13.5px]'} transition-colors duration-150 ${FOCUS} ${collapsed ? 'justify-center px-0' : 'px-3'}`;
  const iconSize = mobile ? 'w-[22px] h-[22px]' : 'w-[19px] h-[19px]';

  const renderItem = (item: NavItem) => {
    if (item.type === 'link') {
      const Icon = LINK_ICONS[item.href] ?? ChevronRight;
      const on = item.href === active;
      const label = t('nav', item.label);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={on ? 'page' : undefined}
          aria-label={collapsed ? label : undefined}
          {...tipFor(label)}
          className={`${row} ${on ? 'bg-brand-50 text-brand-800 font-semibold' : 'text-ink-700 font-medium hover:bg-ink-100 hover:text-ink-900'}`}
        >
          <Icon className={`${iconSize} flex-shrink-0 ${on ? 'text-brand-700' : 'text-ink-500'}`} weight={on ? 'fill' : 'regular'} />
          {!collapsed && <span className="truncate">{label}</span>}
        </Link>
      );
    }
    const Icon = GROUP_ICONS[item.key] ?? BoxIcon;
    const has = item.key === activeGroup;
    const expanded = collapsed ? fly?.key === item.key : open === item.key;
    const label = t('nav', item.label);
    const panelId = `${uid}-${item.key}`;
    return (
      <div key={item.key}>
        <button
          type="button"
          data-testid={`nav-group-${item.key}`}
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          aria-label={collapsed ? label : undefined}
          onClick={e => toggleGroup(item.key, e.currentTarget)}
          {...tipFor(label)}
          className={`${row} ${has
            ? `text-brand-800 font-semibold hover:bg-brand-50 ${!expanded || collapsed ? 'bg-brand-50' : ''}`
            : `font-medium hover:bg-ink-100 hover:text-ink-900 ${expanded ? 'text-ink-900' : 'text-ink-700'} ${expanded && collapsed ? 'bg-ink-100' : ''}`}`}
        >
          <Icon className={`${iconSize} flex-shrink-0 ${has ? 'text-brand-700' : 'text-ink-500'}`} weight={has ? 'fill' : 'regular'} />
          {!collapsed && (
            <>
              <span className="flex-1 text-left truncate">{label}</span>
              <ChevronRight className={`w-3.5 h-3.5 flex-shrink-0 transition-transform duration-200 motion-reduce:transition-none ${has ? 'text-brand-400' : 'text-ink-400'} ${expanded ? 'rotate-90' : ''}`} />
            </>
          )}
        </button>
        {!collapsed && (
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                id={panelId}
                role="group"
                aria-label={label}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={reduce ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className={`${mobile ? 'ml-[22px]' : 'ml-[21px]'} my-1 pl-2 mr-0.5 border-l border-ink-200 space-y-0.5`}>
                  <SubLinks links={item.links} active={active} mobile={mobile} onNavigate={onNavigate} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    );
  };

  const flyGroup = collapsed && fly ? [...main, ...footer].find(i => i.type === 'group' && i.key === fly.key) : undefined;

  return (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className={`h-16 flex-shrink-0 flex items-center ${collapsed ? 'justify-center' : 'justify-between px-5'}`}>
        <Link href="/dashboard" onClick={onNavigate} aria-label="SoleCost" className={`flex items-center gap-2.5 rounded-lg ${FOCUS}`}>
          <BrandMark size={collapsed ? 36 : 34} />
          {!collapsed && <span className="font-display text-[22px] font-semibold text-ink-900 tracking-tight">SoleCost</span>}
        </Link>
        {onToggleCollapsed && !collapsed && (
          <button type="button" onClick={onToggleCollapsed} aria-label="Menüyü daralt" className={`p-1.5 -mr-1.5 rounded-lg text-ink-400 hover:text-ink-800 hover:bg-ink-100 transition-colors ${FOCUS}`}>
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Menüyü kapat" className={`p-2 -mr-2 rounded-lg text-ink-400 hover:text-ink-800 ${FOCUS}`}>
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="mx-4 flex-shrink-0 stitch text-ink-200" aria-hidden />
      <nav aria-label={t('nav', 'menu')} onScroll={() => { setFly(null); setTip(null); }} className="flex-1 min-h-0 overflow-y-auto sidebar-scroll px-3 py-3 space-y-1">
        {main.map(renderItem)}
      </nav>

      {/* Alt bölüm: ayarlar ve yönetim hep görünür */}
      <div className={`flex-shrink-0 max-h-[55%] overflow-y-auto sidebar-scroll border-t border-ink-200/80 px-3 py-2 space-y-1 ${!footer.length && !mobile && !collapsed ? 'hidden' : ''}`}>
        {footer.map(renderItem)}
        {mobile && (
          <button type="button" onClick={() => signOut({ callbackUrl: '/login' })} className={`${row} font-medium text-red-700 hover:bg-red-50`}>
            <LogOut className={`${iconSize} flex-shrink-0`} />
            <span>{t('nav', 'logout')}</span>
          </button>
        )}
        {onToggleCollapsed && collapsed && (
          <button type="button" onClick={onToggleCollapsed} aria-label="Menüyü genişlet" className={`${row} text-ink-400 hover:text-ink-800 hover:bg-ink-100`}>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {flyGroup?.type === 'group' && fly && (
        <motion.div
          ref={flyRef}
          id={`${uid}-${flyGroup.key}`}
          role="group"
          aria-label={t('nav', flyGroup.label)}
          data-testid="nav-flyout"
          initial={reduce ? false : { opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.15 }}
          style={{ top: fly.top, bottom: fly.bottom, left: 76 }}
          className="fixed z-50 w-56 bg-white rounded-xl border border-ink-200 shadow-pop p-2 pl-3 space-y-0.5"
        >
          <p className="px-3 pt-1 pb-1.5 text-xs font-semibold text-ink-500">{t('nav', flyGroup.label)}</p>
          <SubLinks links={flyGroup.links} active={active} onNavigate={() => { setFly(null); onNavigate?.(); }} />
        </motion.div>
      )}
      {collapsed && tip && !fly && (
        <span aria-hidden style={{ top: tip.top, left: 76 }} className="fixed z-50 -translate-y-1/2 bg-ink-900 text-ink-50 text-xs px-2 py-1 rounded-md whitespace-nowrap pointer-events-none shadow-lg">{tip.label}</span>
      )}
    </div>
  );
}

export default function Sidebar() {
  const { data: session } = useSession() || {};
  const pathname = usePathname();
  // Menü her sayfada yeniden kurulur; daraltma tercihi bu tarayıcıda saklanır
  const [collapsed, setCollapsed] = useState(() => {
    try { return typeof window !== 'undefined' && localStorage.getItem(COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useLanguage();
  const toggleCollapsed = () => {
    const next = !collapsed;
    try { localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0'); } catch {}
    setCollapsed(next);
  };

  const user = session?.user as any;
  const { main, footer } = buildNav(user);
  const content = { main, footer, active: activeHref(pathname, navLinks([...main, ...footer]).map(l => l.href)) };

  // Kapatılan modüller (Ayarlar → Kullandığım modüller) menüde görünmez; sayfa erişimi değişmez
  const canSee = (href: string) => canSeePage(user, href) && !hiddenByModule(user?.disabledModules, href);

  // Alt sekmeler (telefon): yalnız izinli sayfalar; kısıtlı profilde (usta, nakliyeci) kendi ekranları
  const bottomTabs = [
    { href: '/dashboard', label: t('nav', 'home'), icon: LayoutDashboard },
    { href: '/customers', label: t('nav', 'commercial'), icon: Users },
    { href: '/products', label: t('nav', 'mobileStock'), icon: BoxIcon },
    { href: '/accounts', label: t('nav', 'mobileAccounts'), icon: Landmark },
    { href: '/orders', label: t('nav', 'incomingOrders'), icon: ClipboardList },
    { href: '/verilen-siparisler', label: t('nav', 'networkOrders'), icon: Send },
    { href: '/sevkiyat', label: t('nav', 'dispatch'), icon: Truck },
  ].filter(tab => canSee(tab.href)).slice(0, 4);

  return (
    <>
      {/* Mobile bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur border-t border-ink-200 flex pb-[env(safe-area-inset-bottom)]">
        {bottomTabs.map(tab => {
          const active = pathname === tab.href || !!pathname?.startsWith(tab.href + '/');
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex-1 flex flex-col items-center py-2 gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-brand-700' : 'text-ink-500 hover:text-ink-800'
              }`}
            >
              <tab.icon className="w-5 h-5" weight={active ? 'fill' : 'regular'} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMobileOpen(true)}
          className="flex-1 flex flex-col items-center py-2 gap-0.5 text-[11px] font-medium text-ink-500 hover:text-ink-800 transition-colors"
        >
          <Menu className="w-5 h-5" />
          <span>{t('nav', 'menu')}</span>
        </button>
      </nav>

      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-ink-950/40 z-40 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Mobile sidebar drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.aside
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            transition={{ type: 'spring', damping: 25 }}
            className="fixed left-0 top-0 h-full w-[284px] bg-[#FDFCFA] border-r border-ink-200 z-50 lg:hidden shadow-pop"
          >
            <NavContent {...content} mobile onNavigate={() => setMobileOpen(false)} onClose={() => setMobileOpen(false)} />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <aside
        data-testid="sidebar"
        className={`hidden lg:block h-screen bg-[#FDFCFA] border-r border-ink-200 transition-[width] duration-300 motion-reduce:transition-none flex-shrink-0 ${
          collapsed ? 'w-[68px]' : 'w-[250px]'
        }`}
      >
        <NavContent {...content} collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </aside>
    </>
  );
}
