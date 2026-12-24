import assert from 'node:assert/strict';
import { test } from 'node:test';
import { koliLabelHtml, koliRows, orderKoliSources, type KoliLabel } from '../../lib/koli';
import { code128Modules, code128Svg } from '../src/core/code128';

test('Code 128: web etiketindeki kitaplıkla (jsbarcode, CODE128B) aynı çizgiler', () => {
  assert.equal(code128Modules('K261224-0007'),
    '11010010000101100011101100111001011001110100100111001101100111001011001110010110010011101001101110010011101100100111011001001110110011101101110100001101001100011101011');
  assert.throws(() => code128Modules('Çift'));
  assert.throws(() => code128Modules(''));
});

test('barkod SVG etikette aynen yer alır', () => {
  const svg = code128Svg('K261224-0007');
  const label: KoliLabel = { barcode: 'K261224-0007', productName: 'Taban', unit: 'çift', sizes: { '37': 40 }, totalQuantity: 40, boxIndex: 1, boxCount: 2 };
  const html = koliLabelHtml([label], { companyName: 'Örnek', date: '24.12.2026', width: 100, height: 75, barcodeSvg: { [label.barcode]: svg } });
  assert.ok(html.includes(svg) && html.includes('Koli 1/2'));
});

test('koli satırları: sipariş adetleri dolu gelir; numara yoksa birimin varsayılanı', () => {
  const [src] = orderKoliSources({ productId: 'p', productCode: 'T1', unit: 'çift', color: 'Siyah', product: { name: 'Taban', sizes: ['38', '37'] }, sizeDistribution: { '37': 12, '39': 6, '40': 0 } });
  assert.deepEqual(koliRows(src), [{ size: '37', qty: '12', boxes: '1' }, { size: '38', qty: '', boxes: '1' }, { size: '39', qty: '6', boxes: '1' }]);
  assert.equal(koliRows({ key: 'a', label: '', productName: 'x', sizes: [], unit: 'çift' }).length, 10);
  assert.deepEqual(koliRows({ key: 'a', label: '', productName: 'x', sizes: [], unit: 'adet' }).map(r => r.size), ['S', 'M', 'L', 'XL']);
  const many = orderKoliSources({ orderItems: [{ productId: 'a', productName: 'A' }, { productId: 'b', color: 'Mavi' }], itemProducts: [{ id: 'b', name: 'B', code: 'B1', sizes: ['M'] }] });
  assert.deepEqual(many.map(m => [m.key, m.productName, m.productCode, m.sizes]), [['0', 'A', null, []], ['1', 'B', 'B1', ['M']]]);
});
