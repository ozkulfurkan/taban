import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOME_GROUPS, visibleGroups, type HomeAccess } from '../src/core/home-tiles';

const base: HomeAccess = { owner: false, pages: [], restricted: false, materialSupplier: false, moduleOff: () => false };
const ids = (a: Partial<HomeAccess>) => visibleGroups({ ...base, ...a }).flatMap(g => g.tiles.map(t => t.testID.replace('home-', '')));

test('firma sahibi tüm kutucukları görür', () => {
  assert.equal(ids({ owner: true }).length, HOME_GROUPS.flatMap(g => g.tiles).length);
});

test('usta ve nakliyeci yalnız izinli kutucuğu görür, boş başlık çıkmaz', () => {
  assert.deepEqual(ids({ restricted: true, pages: ['orders-view'] }), ['orders']);
  assert.deepEqual(ids({ restricted: true, pages: ['material-orders'], materialSupplier: true }), ['orders']);
  assert.deepEqual(ids({ restricted: true, pages: ['sevkiyat'] }), ['dispatch']);
  assert.equal(visibleGroups({ ...base, restricted: true, pages: ['sevkiyat'] }).length, 1);
});

test('izinsiz sayfanın kutucuğu görünmez; sipariş izni numune ve sevkiyatı da açar', () => {
  const none = ids({});
  for (const k of ['orders', 'dispatch', 'reports', 'samples', 'personnel', 'cost']) assert.ok(!none.includes(k), k);
  assert.ok(none.includes('customers') && none.includes('stock'));
  const orders = ids({ pages: ['orders'] });
  assert.ok(orders.includes('samples') && orders.includes('dispatch') && !orders.includes('personnel'));
});

test('maliyet: tabancıda Ürünler izniyle, hammaddecide herkese', () => {
  assert.ok(ids({ pages: ['products'] }).includes('cost'));
  assert.ok(ids({ materialSupplier: true }).includes('cost'));
});

test('kapalı modülün kutucuğu sahipte de gizlenir', () => {
  const r = ids({ owner: true, moduleOff: k => k === 'cek' || k === 'numune' });
  assert.ok(!r.includes('cekler') && !r.includes('samples') && r.includes('accounts'));
});

test('G-78: alım-satım firmasında Maliyet Hesaplama kutucuğu yok', () => {
  assert.ok(!ids({ owner: true, noCosting: true }).includes('cost'));
  assert.ok(ids({ owner: true, noCosting: true }).includes('products'));
});
