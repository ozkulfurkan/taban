import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cekRestorePlan, withChequeNotes, parseCekState } from '../../lib/cek-edit';

const cek = (o: Partial<Parameters<typeof cekRestorePlan>[1][number]>) => ({
  id: 'c1', durum: 'IADE', customerId: null, supplierId: null, paymentId: null, seriNo: 'A1', borclu: 'Borçlu', aciklama: null, ...o,
});

test('iade öncesi hal saklıysa çek aynen geri döner', () => {
  const r = { customerId: 'cu1', supplierId: null, cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'KARSILIKS', supplierId: null, paymentId: null, aciklama: 'eski' }] };
  const p = cekRestorePlan(r, [cek({ customerId: 'cu1', aciklama: 'eski | Müşteriye iade edildi' })]);
  assert.ok('updates' in p);
  assert.deepEqual(p.updates[0].data, { durum: 'KARSILIKS', supplierId: null, paymentId: null, aciklama: 'eski' });
});

test('tedarikçiden geri alınan müşteri çeki: tedarikçi ve ödeme bağı geri gelir', () => {
  const r = { customerId: null, supplierId: 's1', cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'TEDARIKCI_VERILDI', supplierId: 's1', paymentId: 'p9', aciklama: null }] };
  const p = cekRestorePlan(r, [cek({ customerId: 'cu1', durum: 'PORTFOY', supplierId: null })]);
  assert.ok('updates' in p);
  assert.deepEqual(p.updates[0].data, { durum: 'TEDARIKCI_VERILDI', supplierId: 's1', paymentId: 'p9', aciklama: null });
});

test('eski makbuz (hal saklanmamış): müşteri tarafı portföye, tedarikçi tarafı ödeme aranarak tedarikçiye', () => {
  const c = cekRestorePlan({ customerId: 'cu1', supplierId: null, cekIds: ['c1'] }, [cek({ customerId: 'cu1' })]);
  assert.ok('updates' in c);
  assert.deepEqual(c.updates[0].data, { durum: 'PORTFOY' });
  const s = cekRestorePlan({ customerId: null, supplierId: 's1', cekIds: ['c1'] }, [cek({ customerId: 'cu1', durum: 'PORTFOY' })]);
  assert.ok('updates' in s);
  assert.deepEqual(s.updates[0].data, { durum: 'TEDARIKCI_VERILDI', supplierId: 's1' });
  assert.deepEqual(s.updates[0].findSupplierPayment, { supplierId: 's1', seriNo: 'A1' });
});

test('iadeden sonra işlem gören çek iptali engeller', () => {
  // Geri alınan çek yeniden tedarikçiye verilmiş
  const p = cekRestorePlan({ customerId: null, supplierId: 's1', cekIds: ['c1'] }, [cek({ customerId: 'cu1', durum: 'TEDARIKCI_VERILDI', supplierId: 's2' })]);
  assert.ok('error' in p);
  assert.match(p.error, /A1/);
  // Müşteriye iade edilen çek artık İADE değil
  assert.ok('error' in cekRestorePlan({ customerId: 'cu1', supplierId: null, cekIds: ['c1'] }, [cek({ customerId: 'cu1', durum: 'PORTFOY' })]));
  // Çek silinmiş
  assert.ok('error' in cekRestorePlan({ customerId: 'cu1', supplierId: null, cekIds: ['c1'] }, []));
});

test('cekState doğrulaması', () => {
  assert.equal(parseCekState(null), null);
  assert.equal(parseCekState([{ foo: 1 }]), null);
  assert.equal(parseCekState([{ id: 'x', durum: 'PORTFOY' }])?.length, 1);
});

test('çekli ödeme notu: çek alanları yenilenir, diğer açıklama korunur', () => {
  const n = 'Çek No: 111 | Banka: Akbank | Vade: 01.02.2027 | Sahibi: Ali | peşin iskonto';
  assert.equal(withChequeNotes(n, { cekNo: '222', dueDate: '2027-03-15T09:00:00.000Z' }), 'Çek No: 222 | Banka: Akbank | Vade: 15.03.2027 | Sahibi: Ali | peşin iskonto');
  assert.equal(withChequeNotes(n, { bank: '' }), 'Çek No: 111 | Vade: 01.02.2027 | Sahibi: Ali | peşin iskonto');
  assert.equal(withChequeNotes(null, { cekNo: '5', bank: 'Ziraat' }), 'Çek No: 5 | Banka: Ziraat');
  assert.equal(withChequeNotes('', {}), null);
});

test('yeni iade: silinen müşteri çeki ve tedarikçi ödemesi aynı kayıtla geri oluşturulur', () => {
  const row = { id: 'c1', companyId: 'co', customerId: 'cu1', durum: 'PORTFOY', tutar: 100 };
  const c = cekRestorePlan({ customerId: 'cu1', supplierId: null, cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'PORTFOY', supplierId: null, paymentId: null, aciklama: null, row }] }, []);
  assert.ok('updates' in c);
  assert.deepEqual(c.updates[0].recreate, row);
  assert.equal(c.updates[0].payment, undefined);

  // Kendi çekimiz: hem çek hem ödeme silinmişti
  const pay = { id: 'p1', supplierId: 's1', amount: 50 };
  const own = cekRestorePlan({ customerId: null, supplierId: 's1', cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'TEDARIKCI_VERILDI', supplierId: 's1', paymentId: 'p1', aciklama: null, row: { id: 'c1', paymentId: 'p1' }, payment: pay }] }, []);
  assert.ok('updates' in own);
  assert.deepEqual(own.updates[0].payment, pay);

  // Ciro edilen müşteri çeki portföyde: ödeme geri gelir, çek yeniden bağlanır
  const back = cekRestorePlan({ customerId: null, supplierId: 's1', cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'TEDARIKCI_VERILDI', supplierId: 's1', paymentId: 'p1', aciklama: null, payment: pay }] },
    [cek({ customerId: 'cu1', durum: 'PORTFOY', supplierId: null })]);
  assert.ok('updates' in back);
  assert.deepEqual(back.updates[0].data, { durum: 'TEDARIKCI_VERILDI', supplierId: 's1', paymentId: 'p1', aciklama: null });
  assert.deepEqual(back.updates[0].payment, pay);
  assert.equal(back.updates[0].recreate, undefined);
});

test('silinen çek aynı id ile yeniden kayda girmişse makbuz silinmez', () => {
  const p = cekRestorePlan({ customerId: 'cu1', supplierId: null, cekIds: ['c1'], cekState: [{ id: 'c1', durum: 'PORTFOY', supplierId: null, paymentId: null, aciklama: null, row: { id: 'c1' } }] }, [cek({ customerId: 'cu1', durum: 'PORTFOY' })]);
  assert.ok('error' in p);
});
