import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, openDebts } from '../../lib/reports/allocation';
import { daysBetween, noteDueDate, overdueOf, overdueReport, reminderText, type DebitIn } from '../../lib/overdue';

const D = (s: string) => new Date(`${s}T10:00:00+03:00`);
const now = D('2026-12-24');
const inv = (id: string, date: string, amount: number, due?: string): DebitIn => ({ id, kind: 'invoice', no: id, date: D(date), dueDate: due ? new Date(`${due}T00:00:00+03:00`) : null, amount });
const party = { id: 'c', name: 'Yıldız', phone: null, currency: 'TRY' };

test('G-85: kalanlar en yeni borçlarda; toplamı bakiyeye eşit', () => {
  const debts = [inv('b', '2026-02-01', 200), inv('a', '2026-01-01', 100), inv('c', '2026-03-01', 50.55)];
  const r = openDebts(debts, 230.55);
  assert.deepEqual(r.map(d => [d.id, d.remaining]), [['b', 180], ['c', 50.55]]);
  assert.deepEqual(openDebts(debts, 350.55).map(d => d.remaining), [100, 200, 50.55]);
  for (const b of [0, -40]) assert.deepEqual(openDebts(debts, b), []);
});

test('G-85: rastgele kayıtlarda kalan = bakiye ve kapanan belgeler eski hesapla (allocate) aynı', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) {
    const debts = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, i) => inv(`d${i}`, `2026-0${1 + Math.floor(rnd() * 9)}-1${Math.floor(rnd() * 9)}`, Math.ceil(rnd() * 100000) / 100));
    const total = debts.reduce((s, d) => s + d.amount, 0);
    const paid = Math.floor(rnd() * total * 110) / 100;
    const balance = Math.round((total - paid) * 100) / 100;
    const open = openDebts(debts, balance);
    assert.equal(Math.round(open.reduce((s, d) => s + d.remaining, 0) * 100), Math.max(0, Math.round(balance * 100)));
    for (const d of open) assert.ok(d.remaining > 0 && d.remaining <= d.amount + 0.001);
    const old = allocate(debts.map(d => ({ id: d.id, partyId: 'c', date: d.date, dueDate: null, total: d.amount, isReturn: false })), new Map([['c', paid]]), now);
    // allocate yarım kuruşa kadar farkı kapalı sayar; kuruşlu tutarlarda ikisi aynıdır
    assert.deepEqual(open.map(d => d.id).sort(), Array.from(old).filter(([, s]) => s !== 'paid').map(([id]) => id).sort());
  }
});

test('G-85: vade günü gecikme değildir; vadesiz satış ayrı sayılır', () => {
  const c = overdueOf(party, [inv('a', '2026-10-01', 100, '2026-11-24'), inv('b', '2026-11-01', 50, '2026-12-24'), inv('c', '2026-11-14', 30), inv('d', '2026-12-01', 20, '2027-01-03')], 180, now)!;
  assert.deepEqual([c.overdue, c.oldestLate, c.noDue, c.oldestOpen], [80, 30, 30, 40]);
  assert.deepEqual(c.docs.map(d => [d.id, d.remaining, d.lateDays]), [['a', 80, 30], ['b', 50, 0], ['c', 30, null], ['d', 20, -10]]);
  assert.equal(overdueOf(party, [inv('a', '2026-10-01', 100)], 0, now), null);
  // Gece yarısı sınırı İstanbul'a göre
  assert.equal(daysBetween(new Date('2026-12-23T21:00:00Z'), new Date('2026-12-24T20:59:00Z')), 0);
  assert.equal(daysBetween(new Date('2026-12-23T21:00:00Z'), new Date('2026-12-24T21:00:00Z')), 1);
});

test('G-85: borç fişinin vadesi nottan okunur', () => {
  assert.equal(noteDueDate('Vade:2026-05-01 | devir')?.toISOString(), '2026-04-30T21:00:00.000Z');
  assert.equal(noteDueDate('Vade:2026-05-01')?.toISOString(), '2026-04-30T21:00:00.000Z');
  for (const n of [null, 'devir', '+ | açılış', 'Vade:bozuk | x']) assert.equal(noteDueDate(n), null);
});

test('G-85: dövizler toplanmaz; en eski gecikme üstte; hatırlatma metni', () => {
  const mk = (name: string, currency: string, due: string) => overdueOf({ ...party, id: name, name, currency }, [inv('x', '2026-01-01', 1234.5, due)], 1234.5, now)!;
  const r = overdueReport([mk('B', 'USD', '2026-12-20'), mk('A', 'TRY', '2026-12-01'), mk('C', 'TRY', '2026-12-10')]);
  assert.deepEqual(r.customers.map(c => c.name), ['A', 'C', 'B']);
  assert.deepEqual(r.totals.map(t => [t.currency, t.overdue]), [['TRY', 2469], ['USD', 1234.5]]);
  const text = reminderText(r.customers[0], 'https://x.test/e');
  assert.match(text, /Sayın A, hesabınızda vadesi geçmiş 1\.234,50 TRY ödeme görünüyor \(23 gün\)\./);
  assert.match(text, /https:\/\/x\.test\/e/);
  assert.ok(!reminderText(r.customers[0]).includes('ekstre'));
});
