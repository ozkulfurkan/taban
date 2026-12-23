// Beden kuralları, firma tipine göre sipariş aşamaları ve sipariş formu gövdesi. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSizeList, compareSizes, defaultSizes, hasSizes, isSized, sizeWord, sumSizes } from '../../lib/sizes';
import { badgeLabel, hasSubStages, isProduced, orderSteps, statusLabel } from '../../lib/order-status';
import { usesShore, variantLabel } from '../../lib/shore';
import { buildOrderBody, newLine, productSizes } from '../../lib/order-entry';
import { companyProfile } from '../../lib/company-profile';
import { needsRecipe, productOptions } from '../../lib/product-options';
import { fasonUnit } from '../../lib/fason-unit';
import { koliLabelHtml, planBoxes, sortSizes } from '../../lib/koli';
import { validateSampleItems } from '../../lib/sample-rules';
import { stockImpact } from '../../app/components/document-editor/stock-confirm';

test('bedenli ürün: seçim yoksa çift bedenli, diğerleri bedensiz; seçim her zaman üstün', () => {
  assert.deepEqual([isSized({ unit: 'çift' }), isSized({ unit: 'adet' }), isSized({ unit: 'adet', sized: true }), isSized({ unit: 'çift', sized: false })], [true, false, true, false]);
  assert.equal(isSized({ unit: 'metre', sized: true }), false); // ondalık birimde beden olmaz
  assert.equal(defaultSizes('çift')[0], '36');
  assert.deepEqual(defaultSizes('adet'), ['S', 'M', 'L', 'XL']);
  assert.deepEqual([sizeWord('çift'), sizeWord('adet')], ['numara', 'beden']);
  assert.deepEqual(productSizes({ id: 'x', name: 'x', unit: 'adet', sizes: ['38/40'] }), ['38/40']);
});

test('beden sırası: sayılar küçükten büyüğe, harfler XS < S < M < L < XL < 2XL', () => {
  assert.deepEqual(['XXL', 'M', 'XS', '3XL', 'S', 'XL', 'L'].sort(compareSizes), ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL']);
  assert.deepEqual(['100', '38', 'M', '9'].sort(compareSizes), ['9', '38', '100', 'M']);
  assert.deepEqual(sortSizes(['37', '36.5', '36']), ['36', '36.5', '37']);
});

test('beden listesi temizlenir', () => {
  assert.deepEqual(cleanSizeList([' S ', 'S', '', null, 'M']), ['S', 'M']);
  assert.equal(cleanSizeList(Array.from({ length: 60 }, (_, i) => i)).length, 40);
  assert.equal(sumSizes({ S: 2, M: '3', L: -1, XL: 'x' }), 5);
  assert.deepEqual([hasSizes({}), hasSizes(null), hasSizes({ S: 0 }), hasSizes({ S: 1 })], [false, false, false, true]);
});

test('aşamalar: taban ve hammaddeci bugünkü gibi, yeni tiplerde kendi adları', () => {
  const labels = (u: string, t?: string) => orderSteps(u, t).map(s => s.label);
  const sole = ['Sipariş Alındı', 'Üretime Girdi', 'Kalıplama', 'Boya / Apre', 'Paketleme', 'Sevkiyata Hazır', 'Sevk Edildi'];
  const goods = ['Sipariş Alındı', 'Hazırlanıyor', 'Sevkiyata Hazır', 'Sevk Edildi'];
  for (const t of [undefined, 'SOLE_MANUFACTURER', 'MATERIAL_SUPPLIER']) {
    assert.deepEqual(labels('çift', t), sole);
    assert.deepEqual(labels('kg', t), goods);
  }
  assert.deepEqual(labels('çift', 'SHOE_MANUFACTURER').slice(2, 4), ['Kesim / Saya', 'Montaj']);
  assert.deepEqual(labels('adet', 'GENERAL_MANUFACTURER'), ['Sipariş Alındı', 'Üretimde', 'Sevkiyata Hazır', 'Sevk Edildi']);
  assert.deepEqual(labels('çift', 'GENERAL_MANUFACTURER'), labels('adet', 'GENERAL_MANUFACTURER'));
  assert.deepEqual(labels('çift', 'TRADE_SERVICE'), goods);
  assert.equal(statusLabel('MOLDING', 'çift', 'SHOE_MANUFACTURER'), 'Kesim / Saya');
  assert.equal(badgeLabel({ status: 'IN_PRODUCTION', unit: 'adet', sellerType: 'TRADE_SERVICE' }), 'Hazırlanıyor');
  assert.deepEqual([isProduced('adet', 'GENERAL_MANUFACTURER'), isProduced('adet', 'TRADE_SERVICE'), hasSubStages('adet', 'GENERAL_MANUFACTURER')], [true, false, false]);
});

test('shore yalnız taban üreticisi ve hammaddecide', () => {
  assert.deepEqual([usesShore('kg'), usesShore('kg', 'MATERIAL_SUPPLIER'), usesShore('çift'), usesShore('kg', 'TRADE_SERVICE')], [true, true, false, false]);
  assert.deepEqual([variantLabel('kg'), variantLabel('adet', 'GENERAL_MANUFACTURER')], ['Shore', 'Renk']);
});

test('sipariş formu: bedenli adet kalemli gider, bedensiz çift miktarla, renk korunur', () => {
  const P = [
    { id: 'g', code: 'G1', name: 'Gömlek', unit: 'adet', sized: true },
    { id: 'c', code: 'C1', name: 'Çorap', unit: 'çift', sized: false },
    { id: 'k', code: 'K1', name: 'Kumaş', unit: 'metre' },
  ];
  const body = (l: any) => { const r = buildOrderBody({ customerId: 'm', products: P, lines: [l] }); assert.ok('body' in r, JSON.stringify(r)); return r.body.orderItems; };
  assert.deepEqual(body({ ...newLine('g'), sizes: { S: '2', M: '3' } }), [{ productId: 'g', color: '', sizeDistribution: { S: 2, M: 3 } }]);
  assert.deepEqual(body({ ...newLine('c'), qty: '12', color: 'Gri' }), [{ productId: 'c', quantity: 12, color: 'Gri' }]);
  assert.deepEqual(body({ ...newLine('k'), qty: '2,5' }), [{ productId: 'k', quantity: 2.5 }]);
  const e = buildOrderBody({ customerId: 'm', products: P, lines: [newLine('g')] });
  assert.ok('error' in e && /beden adetlerini/.test(e.error));
});

test('ürün seçenekleri yalnız yeni tiplerde yazılır', () => {
  const b = { sized: true, trackStock: false };
  assert.deepEqual(productOptions(companyProfile('SOLE_MANUFACTURER'), b), {});
  assert.deepEqual(productOptions(companyProfile('MATERIAL_SUPPLIER'), b), {});
  assert.deepEqual(productOptions(companyProfile('TRADE_SERVICE'), b), b);
  assert.deepEqual(productOptions(companyProfile('TRADE_SERVICE'), { sized: 'x' }), {});
});

test('reçete uyarısı, fason birimi ve koli etiketi', () => {
  assert.deepEqual([needsRecipe({ unit: 'çift' }), needsRecipe({ unit: 'kg' }, 'MATERIAL_SUPPLIER'), needsRecipe({ unit: 'adet' }, 'GENERAL_MANUFACTURER'), needsRecipe({ unit: 'saat', trackStock: false }, 'GENERAL_MANUFACTURER'), needsRecipe({ unit: 'çift' }, 'TRADE_SERVICE')], [true, false, true, false, false]);
  assert.deepEqual([fasonUnit({ unit: 'adet' }), fasonUnit({ unit: 'adet' }, 'GENERAL_MANUFACTURER'), fasonUnit(null, 'GENERAL_MANUFACTURER')], ['çift', 'adet', 'adet']);
  const err = (u?: string) => { const r = planBoxes('mixed', [], 1, u); return 'error' in r ? r.error : ''; };
  assert.deepEqual([err(), err('adet')], ['En az bir numaraya adet girin', 'En az bir bedene adet girin']);
  const label = (unit: string) => koliLabelHtml([{ barcode: 'K1', productName: 'X', unit, sizes: { M: 5 }, totalQuantity: 5, boxIndex: 1, boxCount: 1 }], { companyName: 'F', date: '1', width: 100, height: 75, barcodeSvg: {} });
  assert.ok(label('çift').includes('class="nol">No'));
  assert.ok(!label('adet').includes('class="nol">No'));
});

test('numune: birim ürün kartından; ondalık birimde ondalık, sayılan birimde tam sayı', () => {
  const v = (unit: string, quantity: string) => validateSampleItems([{ description: 'X', unit, quantity }], false, 'adet');
  const ok = v('metre', '1,5');
  assert.ok(ok.ok && ok.items[0].quantity === 1.5 && ok.items[0].unit === 'metre');
  assert.equal(v('adet', '1,5').ok, false);
  const def = validateSampleItems([{ description: 'X', quantity: '3' }], false);
  assert.ok(def.ok && def.items[0].unit === 'çift');
});

test('stok takibi kapalı kalem yetersiz stok uyarısına girmez', () => {
  const line = (productId: string) => ({ productId, quantity: '5' }) as any;
  const r = stockImpact([line('a'), line('h')], [{ id: 'a', name: 'A', unit: 'adet', stock: 1 }, { id: 'h', name: 'Montaj', unit: 'saat', stock: 0, trackStock: false }], []);
  assert.deepEqual(r.shortages.map(s => s.name), ['A']);
});

test('hammadde üretim girişinde düşüyorsa satış onayında hammadde listelenmez', () => {
  const product = { id: 'g', name: 'Gömlek', unit: 'adet', stock: 5, parts: [{ id: 'p', name: 'Gövde', materialId: 'k', gramsPerPiece: 0, wasteRate: 0, quantity: 2 }] };
  const lines = [{ key: '1', itemType: 'product', productId: 'g', description: 'Gömlek', quantity: '6', unitPrice: '1', discount: '0', notes: '' }] as any;
  const materials = [{ id: 'k', name: 'Kumaş', unit: 'metre', stock: 1 }];
  assert.equal(stockImpact(lines, [product], materials).deductions[0].kgAmount, 12);
  const r = stockImpact(lines, [product], materials, false);
  assert.equal(r.deductions.length, 0);
  assert.equal(r.shortages.length, 1);
});
