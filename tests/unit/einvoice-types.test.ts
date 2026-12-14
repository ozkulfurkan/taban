// e-Fatura türleri (G-33) ve GİB kod listeleri (G-35): ticari, istisna, ihraç kayıtlı, tevkifat. Çalıştırma: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoiceXml, computeTotals, type DocInput } from '../../lib/einvoice/invoice-doc';
import { legalNote, parseEInvoiceTax, taxTotals, withholdingAmount, normalizeGtip, EXPORT_REGISTERED_CODES, EXEMPTION_CODES, WITHHOLDING_CODES, ALL_TAX_CODES } from '../../lib/einvoice/codes';
import { validateInvoiceInput } from '../../lib/invoice-input';

// Sahte firma ve müşteri (gerçek kişi/kurum değildir)
const base: DocInput = {
  documentNo: 'FTR2026000000001',
  uuid: '0f0e0d0c-1111-4222-8333-444455556666',
  kind: 'EFATURA',
  isReturn: false,
  issuedAt: new Date('2026-12-10T08:30:00.000Z'),
  currency: 'TRY',
  vatRate: 20,
  alias: 'urn:mail:defaultpk@ornek.test',
  sender: { taxId: '1234567890', name: 'Deneme Taban A.Ş.', taxOffice: 'Merter', address: 'Deneme Sk. 1', city: 'İstanbul', district: 'Güngören' },
  receiver: { taxId: '1234567891', name: 'Örnek Ayakkabı Ltd.', taxOffice: 'Bayrampaşa', address: 'Örnek Cd. 5', city: 'İstanbul', district: 'Bayrampaşa' },
  lines: [
    { name: 'Saya dikimi', quantity: 100, unit: 'çift', unitPrice: 12.5 },
    { name: 'Taban montajı', quantity: 40, unit: 'çift', unitPrice: 7.35, discount: 10 },
  ],
};
const tag = (xml: string, t: string) => Array.from(xml.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, 'g'))).map(m => m[1]);
const items = [{ description: 'Saya dikimi', quantity: '100', unitPrice: '12.5' }];

test('tevkifat tutarı: KDV × oran/10 (5/10, 7/10, 9/10)', () => {
  assert.equal(withholdingAmount(250, 5), 125);
  assert.equal(withholdingAmount(100.01, 7), 70.01);
  assert.equal(withholdingAmount(33.33, 9), 30);
  assert.equal(withholdingAmount(250, null), 0);
});

test('ticari fatura: senaryo TICARIFATURA; e-Arşiv senaryosu değişmez', () => {
  assert.deepEqual(tag(buildInvoiceXml({ ...base, scenario: 'TICARI' }), 'Scenario'), ['TICARIFATURA']);
  assert.deepEqual(tag(buildInvoiceXml({ ...base, kind: 'EARSIV', scenario: 'TICARI' }), 'Scenario'), ['EARSIVFATURA']);
  assert.deepEqual(tag(buildInvoiceXml(base), 'Scenario'), ['TEMELFATURA']);
});

test('tevkifat 7/10 (609): ödenecek = KDV dahil − tevkifat; ikinci Taxes bloğu Withholding=true', () => {
  const d: DocInput = { ...base, type: 'TEVKIFAT', withholding: { code: '609', rate: 7 } };
  const t = computeTotals(d.lines, 20, 7);
  assert.equal(t.subtotal, 1514.6);
  assert.equal(t.vat, 302.92);
  assert.equal(t.withheld, 212.04);
  assert.equal(t.payable, 1605.48);
  const xml = buildInvoiceXml(d);
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['TEVKIFAT']);
  assert.deepEqual(tag(xml, 'Withholding'), ['false', 'true']);
  assert.ok(tag(xml, 'TaxTypeCode').includes('609'));
  assert.ok(tag(xml, 'Percent').includes('70'));
  const totals = xml.slice(xml.indexOf('<InvoiceTotals>'));
  assert.match(totals, /<TaxInclusiveAmount><Currency>TRY<\/Currency><Amount>1817.52<\/Amount>/);
  assert.match(totals, /<PayableAmount><Currency>TRY<\/Currency><Amount>1605.48<\/Amount>/);
  // Taxes blokları InvoiceTotals'tan önce
  assert.ok(xml.lastIndexOf('<Taxes>') < xml.indexOf('<InvoiceTotals>'));
});

test('istisna 301: KDV %0, muafiyet kodu ve yasal metin kalemde ve toplamda', () => {
  const xml = buildInvoiceXml({ ...base, vatRate: 20, type: 'ISTISNA', exemption: { code: '301', reason: 'Mal ihracatı istisnası' } });
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['ISTISNA']);
  assert.deepEqual(tag(xml, 'TaxExemptionReasonCode'), ['301', '301', '301']);
  assert.deepEqual(tag(xml, 'Percent'), ['0', '0', '0']);
  assert.match(xml, /<PayableAmount><Currency>TRY<\/Currency><Amount>1514.60<\/Amount>/);
  assert.doesNotMatch(xml, /<Withholding>true/);
});

test('ihraç kayıtlı 701: KDV hesaplanır ve yazılır, tahsil edilmez (örnek fatura: 2.000 kg × 142,75, %20)', () => {
  const note = legalNote({ einvoiceType: 'IHRACKAYITLI', exemptionCode: '701', withholdingCode: null, withholdingRate: null, exemptionNote: null });
  assert.equal(note, '3065 sayılı KDV Kanununun (11/1-c) maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden, KDV tahsil edilmemiştir.');
  const d: DocInput = {
    ...base, scenario: 'TICARI', type: 'IHRACKAYITLI', exemption: { code: '701', reason: note! },
    lines: [{ name: 'Termo granür', quantity: 2000, unit: 'kg', unitPrice: 142.75 }],
  };
  const xml = buildInvoiceXml(d);
  assert.deepEqual(tag(xml, 'Scenario'), ['TICARIFATURA']);
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['IHRACKAYITLI']);
  assert.deepEqual(tag(xml, 'Percent'), ['20', '20']);
  assert.deepEqual(tag(xml, 'TaxExemptionReasonCode'), ['701', '701']);
  assert.equal(tag(xml, 'TaxExemptionReason')[0], note);
  const totals = xml.slice(xml.indexOf('<InvoiceTotals>'));
  const amount = (t: string) => totals.match(new RegExp(`<${t}><Currency>TRY</Currency><Amount>([^<]+)`))?.[1];
  assert.equal(amount('TaxExclusiveAmount'), '285500.00');
  assert.equal(amount('TaxInclusiveAmount'), '342600.00'); // Vergiler dahil
  assert.equal(amount('PayableAmount'), '285500.00');      // Ödenecek = matrah
  assert.match(xml, /<Taxes><Withholding>false<\/Withholding><TaxAmount><Currency>TRY<\/Currency><Amount>57100.00<\/Amount>/);
  // Metin muafiyet sebebi olarak gider, nota tekrar yazılmaz (docInput); GTİP verilirse kalemde
  const withGtip = buildInvoiceXml({ ...d, lines: d.lines.map(l => ({ ...l, gtip: '390110100000' })) });
  assert.deepEqual(tag(withGtip, 'CommodityClassification'), ['390110100000']);
});

test('yasal metin önceliği: faturadaki → firmanın → kodun varsayılanı', () => {
  const t = { einvoiceType: 'IHRACKAYITLI' as const, exemptionCode: '701', withholdingCode: null, withholdingRate: null, exemptionNote: null };
  assert.equal(legalNote(t, { 701: 'Firma metni' }), 'Firma metni');
  assert.equal(legalNote({ ...t, exemptionNote: 'Bu fatura için' }, { 701: 'Firma metni' }), 'Bu fatura için');
  assert.equal(legalNote({ ...t, exemptionCode: null }), null);
  assert.match(legalNote({ einvoiceType: 'TEVKIFAT', exemptionCode: null, withholdingCode: '609', withholdingRate: 7, exemptionNote: null })!, /7\/10/);
  assert.ok(EXPORT_REGISTERED_CODES.every(c => c.note.length > 20));
});

test('girdi doğrulama: istisnada KDV %0, ihraç kayıtlıda KDV tahsil edilmez, tevkifatta toplam düşer', () => {
  const ex = validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'ISTISNA', exemptionCode: '301' });
  assert.ok(ex.ok);
  if (ex.ok) { assert.equal(ex.vatRate, 0); assert.equal(ex.total, 1250); assert.equal(ex.tax.exemptionCode, '301'); }

  const wh = validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'TEVKIFAT', withholdingCode: '609' });
  assert.ok(wh.ok);
  if (wh.ok) {
    assert.equal(wh.vatAmount, 250);
    assert.equal(wh.tax.withholdingRate, 7); // tek oranlı kodda otomatik
    assert.equal(wh.tax.withholdingAmount, 175);
    assert.equal(wh.total, 1325);
  }
  const wh5 = validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'TEVKIFAT', withholdingCode: '627' });
  assert.ok(wh5.ok && wh5.tax.withholdingRate === 5 && wh5.total === 1375);
  const full = validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'TEVKIFAT', withholdingCode: '825' });
  assert.ok(full.ok && full.tax.withholdingRate === 10 && full.total === 1250);

  assert.equal(validateInvoiceInput({ items, vatRate: 0, einvoiceType: 'TEVKIFAT', withholdingCode: '609' }).ok, false);
  assert.equal(validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'TEVKIFAT', withholdingCode: '609', withholdingRate: 9 }).ok, false);
  assert.equal(validateInvoiceInput({ items, einvoiceType: 'ISTISNA', exemptionCode: '701' }).ok, false);

  // İhraç kayıtlı: KDV saklanır, cariye matrah işlenir
  const ik = validateInvoiceInput({ items, vatRate: 20, einvoiceType: 'IHRACKAYITLI', exemptionCode: '701' });
  assert.ok(ik.ok);
  if (ik.ok) { assert.equal(ik.vatRate, 20); assert.equal(ik.vatAmount, 250); assert.equal(ik.total, 1250); }
  assert.equal(validateInvoiceInput({ items, vatRate: 0, einvoiceType: 'IHRACKAYITLI', exemptionCode: '701' }).ok, false);
  assert.equal(validateInvoiceInput({ items, einvoiceType: 'OZEL' }).ok, false);
});

test('düzenleme: gövdede tür yoksa mevcut fatura türü korunur; iade her zaman SATIS', () => {
  const r = validateInvoiceInput({ items, vatRate: 20 }, { taxFallback: { einvoiceType: 'TEVKIFAT', withholdingCode: '609', withholdingRate: 7 } });
  assert.ok(r.ok && r.tax.einvoiceType === 'TEVKIFAT' && r.total === 1325);
  // Eski (yanlış) oranla kayıtlı taslak: düzenlemede doğru oran istenir
  const old = validateInvoiceInput({ items, vatRate: 20 }, { taxFallback: { einvoiceType: 'TEVKIFAT', withholdingCode: '609', withholdingRate: 5 } });
  assert.ok(!old.ok && /7\/10/.test(old.error));
  const p = parseEInvoiceTax({ einvoiceType: 'ISTISNA', exemptionCode: '301' }, {}, true);
  assert.ok(p.ok && p.tax.einvoiceType === 'SATIS' && p.tax.exemptionCode === null);
});

test('GTİP: noktalı yazım temizlenir, geçersiz reddedilir', () => {
  assert.equal(normalizeGtip('6402.99.93.00.00'), '640299930000');
  assert.equal(normalizeGtip('abc'), null);
  assert.equal(normalizeGtip(''), null);
});

// GİB UBL-TR Kod Listeleri V1.43 / KDVGUT I/C-2.1.3 kısmi tevkifat oranları (pay/10)
const OFFICIAL_PARTIAL: Record<string, number> = {
  601: 4, 602: 9, 603: 7, 604: 5, 605: 5, 606: 9, 607: 9, 608: 9, 609: 7, 610: 9, 611: 9, 612: 9, 613: 9, 614: 5,
  615: 7, 616: 5, 617: 7, 618: 7, 619: 7, 620: 7, 621: 9, 622: 9, 623: 5, 624: 2, 625: 3, 626: 2, 627: 5,
};

test('GİB kod listesi: kısmi tevkifat oranları resmî tabloyla aynı, 801–825 tam (10/10), 650 yok', () => {
  const partial = WITHHOLDING_CODES.filter(c => c.code.startsWith('6'));
  assert.deepEqual(Object.fromEntries(partial.map(c => [c.code, c.rates])), Object.fromEntries(Object.entries(OFFICIAL_PARTIAL).map(([k, v]) => [k, [v]])));
  const full = WITHHOLDING_CODES.filter(c => c.code.startsWith('8'));
  assert.equal(full.length, 25);
  assert.deepEqual(full.map(c => c.code), Array.from({ length: 25 }, (_, i) => String(801 + i)));
  assert.ok(full.every(c => c.rates.length === 1 && c.rates[0] === 10));
  assert.equal(WITHHOLDING_CODES[0].code, '609'); // sektör için başta
  assert.ok(!ALL_TAX_CODES.some(c => c.code.startsWith('8') && c.group === 'Tevkifat')); // ayarlarda yalnız kısmi
  const r = parseEInvoiceTax({ einvoiceType: 'TEVKIFAT', withholdingCode: '650', withholdingRate: 7 });
  assert.ok(!r.ok);
});

test('GİB kod listesi: istisna 301–344 (308 ve 339 YTB\'ye ait), 350; ihraç kayıtlı 701–704', () => {
  const codes = EXEMPTION_CODES.map(c => c.code);
  const expected = Array.from({ length: 44 }, (_, i) => String(301 + i)).filter(c => c !== '308' && c !== '339').concat('350');
  assert.deepEqual(codes, expected);
  assert.ok(EXEMPTION_CODES.every(c => c.name && c.note));
  assert.deepEqual(EXPORT_REGISTERED_CODES.map(c => c.code), ['701', '702', '703', '704']);
  assert.ok(!parseEInvoiceTax({ einvoiceType: 'ISTISNA', exemptionCode: '308' }).ok);
  assert.ok(parseEInvoiceTax({ einvoiceType: 'IHRACKAYITLI', exemptionCode: '704' }).ok);
  assert.ok(parseEInvoiceTax({ einvoiceType: 'ISTISNA', exemptionCode: '338' }).ok);
});

test('satış ve iade faturasında KDV %0: muafiyet kodu 351 (İstisna olmayan diğer) yazılır; KDV\'li satışta yazılmaz', () => {
  const xml = buildInvoiceXml({ ...base, vatRate: 0 });
  assert.deepEqual(tag(xml, 'InvoiceTypeCode'), ['SATIS']);
  assert.deepEqual(tag(xml, 'TaxExemptionReasonCode'), ['351', '351', '351']);
  assert.deepEqual(tag(xml, 'TaxExemptionReason'), Array(3).fill('KDV İstisna Olmayan Diğer'));
  const iade = buildInvoiceXml({ ...base, vatRate: 0, isReturn: true, ref: { documentNo: 'FTR2026000000000', date: new Date('2026-12-01') } });
  assert.deepEqual(tag(iade, 'InvoiceTypeCode'), ['IADE']);
  assert.deepEqual(tag(iade, 'TaxExemptionReasonCode'), ['351', '351', '351']);
  assert.deepEqual(tag(buildInvoiceXml(base), 'TaxExemptionReasonCode'), []);
});

test('taxTotals: penceredeki tutar önizlemesi sunucudaki hesapla aynı (G-44)', () => {
  const none = { withholdingRate: null };
  assert.deepEqual(taxTotals(1000, 20, { einvoiceType: 'SATIS', ...none }), { vatRate: 20, vatAmount: 200, withheld: 0, total: 1200 });
  assert.deepEqual(taxTotals(1000, 20, { einvoiceType: 'ISTISNA', ...none }), { vatRate: 0, vatAmount: 0, withheld: 0, total: 1000 });
  assert.deepEqual(taxTotals(1000, 20, { einvoiceType: 'IHRACKAYITLI', ...none }), { vatRate: 20, vatAmount: 200, withheld: 0, total: 1000 });
  assert.deepEqual(taxTotals(1000, 20, { einvoiceType: 'TEVKIFAT', withholdingRate: 7 }), { vatRate: 20, vatAmount: 200, withheld: 140, total: 1060 });
  // validateInvoiceInput ile aynı sonuç
  for (const [type, rate] of [['SATIS', null], ['ISTISNA', null], ['IHRACKAYITLI', null], ['TEVKIFAT', 7]] as const) {
    const v = validateInvoiceInput({
      items: [{ description: 'Kalem', quantity: 3, unitPrice: 333.33 }], vatRate: 18, einvoiceType: type,
      exemptionCode: type === 'ISTISNA' ? '301' : type === 'IHRACKAYITLI' ? '701' : null,
      withholdingCode: type === 'TEVKIFAT' ? '609' : null, withholdingRate: rate,
    } as any, { defaultVatRate: 20 });
    assert.ok(v.ok, type);
    if (v.ok) assert.equal(taxTotals(v.subtotal, 18, { einvoiceType: type, withholdingRate: rate }).total, v.total, type);
  }
});
