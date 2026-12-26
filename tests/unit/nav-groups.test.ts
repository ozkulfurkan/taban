// Yan menü düzeni: gruplama hiçbir sayfayı kaybetmez, yetkiyi değiştirmez. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeHref, buildNav, groupOf, navLinks, type NavUser } from '../../lib/nav-groups';
import { translations } from '../../lib/i18n/translations';

const hrefs = (u: NavUser) => { const n = buildNav(u); return navLinks([...n.main, ...n.footer]).map(l => l.href).sort(); };
const COMMON = ['/dashboard', '/customers', '/suppliers', '/invoices', '/purchases', '/purchases/incoming', '/raporlar', '/orders', '/sevkiyat',
  '/verilen-siparisler', '/samples', '/products', '/accounts', '/giderler', '/geciken-alacaklar', '/cek-portfolyo', '/makbuzlar', '/muhasebe', '/personnel', '/settings'];
const PRODUCER = ['/maliyet', '/materials', '/subcontractors', '/subcontractor-orders'];
const MANAGER = ['/portal-admin', '/settings/efatura', '/settings/users'];
const owner: NavUser = { role: 'COMPANY_OWNER' };

test('firma, hammaddeci ve ADMIN eski menüdeki her sayfayı görür; hammaddeci Hammaddeler’i de', () => {
  assert.deepEqual(hrefs(owner), [...COMMON, ...PRODUCER, ...MANAGER].sort());
  assert.deepEqual(hrefs({ ...owner, companyType: 'MATERIAL_SUPPLIER' }), [...COMMON, '/hesaplayici', '/materials', ...MANAGER].sort());
  const group = buildNav({ ...owner, companyType: 'MATERIAL_SUPPLIER' }).main.find(i => i.type === 'group' && i.key === 'production');
  assert.deepEqual(group?.type === 'group' && group.links.map(l => l.href), ['/products', '/materials', '/hesaplayici']);
  assert.deepEqual(hrefs({ role: 'ADMIN' }), [...COMMON, ...PRODUCER, ...MANAGER, '/logs', '/admin', '/admin/destek'].sort());
});

test('yönetici olmayan kullanıcı yönetim sayfalarını, portal kullanıcısı hiçbir sayfayı görmez', () => {
  const editor = hrefs({ role: 'EDITOR', allowedPages: ['dashboard', 'customers', 'invoices', 'products', 'materials', 'accounts', 'settings', 'orders'] });
  for (const h of [...MANAGER, '/admin', '/logs', '/personnel', '/suppliers']) assert.ok(!editor.includes(h), h);
  assert.ok(editor.includes('/customers'));
  assert.deepEqual(hrefs({ type: 'portal' }), []);
  assert.deepEqual(buildNav(undefined), { main: [], footer: [] });
});

test('kapalı modül kalkar; grupta tek sayfa kalırsa doğrudan görünür', () => {
  const nav = buildNav({ role: 'EDITOR', allowedPages: ['dashboard', 'customers', 'invoices', 'orders', 'products', 'accounts', 'settings'], disabledModules: ['numune', 'sevkiyat'] });
  const all = navLinks(nav.main).map(l => l.href);
  assert.ok(!all.includes('/samples') && !all.includes('/sevkiyat'));
  assert.ok(nav.footer.every(i => i.type === 'link' && i.label === 'settings'));
  assert.ok(!hrefs({ ...owner, disabledModules: ['fason'] }).includes('/subcontractors'));
});

test('az sayfa gören kullanıcıda (usta) menü düzdür', () => {
  const nav = buildNav({ role: 'VIEWER', allowedPages: ['orders-view', 'material-orders', 'sevkiyat'] });
  assert.ok(nav.main.length > 1);
  assert.ok([...nav.main, ...nav.footer].every(i => i.type === 'link'));
});

test('seçili sayfa: en uzun eşleşen bağlantı ve onun grubu', () => {
  const nav = buildNav({ role: 'ADMIN' });
  const items = [...nav.main, ...nav.footer];
  const all = navLinks(items).map(l => l.href);
  const cases: Array<[string, string | null, string | null]> = [
    ['/settings/efatura', '/settings/efatura', 'settings'], ['/settings/yazdirma', '/settings', 'settings'],
    ['/purchases/incoming/x', '/purchases/incoming', 'purchasing'], ['/purchases/new', '/purchases', 'purchasing'],
    ['/invoices/proforma/1', '/invoices', 'sales'], ['/subcontractor-orders/1', '/subcontractor-orders', 'production'],
    ['/admin/destek', '/admin/destek', 'admin'], ['/dashboard', '/dashboard', null], ['/bildirimler', null, null],
  ];
  for (const [path, href, key] of cases) {
    assert.equal(activeHref(path, all), href, path);
    assert.equal(groupOf(items, href), key, path);
  }
});

test('menüdeki her adın Türkçesi ve İngilizcesi var', () => {
  for (const u of [{ role: 'ADMIN' }, { role: 'ADMIN', companyType: 'MATERIAL_SUPPLIER' }] as NavUser[]) {
    const nav = buildNav(u);
    for (const i of [...nav.main, ...nav.footer]) {
      for (const label of [i.label, ...(i.type === 'group' ? i.links.map(l => l.label) : [])]) {
        assert.ok((translations.tr.nav as any)[label], `tr ${label}`);
        assert.ok((translations.en.nav as any)[label], `en ${label}`);
      }
    }
  }
});
