import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Gelen e-faturalar → alış (sahte entegratör, EINVOICE_MOCK=1). Sahte sağlayıcı iki fatura döndürür:
// DNM2026000000101 (3333333330, 1200 TRY, KDV 200, ticari) ve ORN2026000000007 (3333333341, 590 USD, temel).

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => {
  A = await createCompany('incoming');
  B = await createCompany('incoming-b');
  for (const c of [A, B]) {
    const s = await c.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA03' } } });
    expect(s.status(), await s.text()).toBe(200);
  }
});
test.afterAll(async () => { await cleanup(); });

const list = async (who = A.owner, q = '') => (await who.get(`/api/einvoice/incoming${q}`)).json();
const byNo = async (no: string, companyId = A.companyId) => prisma.incomingDocument.findFirstOrThrow({ where: { companyId, documentNo: no } });

test('eşitleme: iki belge gelir, tekrar eşitleme kopya oluşturmaz; otomatik eşitleme saatte bir', async () => {
  const empty = await list();
  expect(empty).toMatchObject({ configured: true, canManage: true, docs: [] });

  const s1 = await A.owner.post('/api/einvoice/incoming/sync', { data: {} });
  expect(s1.status(), await s1.text()).toBe(200);
  expect(await s1.json()).toEqual({ fetched: 2, created: 2, despatches: 2, despatchesCreated: 2, despatchError: null });
  expect(await (await A.owner.post('/api/einvoice/incoming/sync', { data: {} })).json()).toMatchObject({ fetched: 2, created: 0, despatchesCreated: 0 });
  expect(await prisma.incomingDocument.count({ where: { companyId: A.companyId, kind: 'EFATURA' } })).toBe(2);

  const all = await list();
  expect(all.docs.map((d: any) => d.documentNo).sort()).toEqual(['DNM2026000000101', 'ORN2026000000007']);
  expect(all.counts).toEqual({ NEW: 2 });
  expect(all.syncedAt).toBeTruthy();

  // B: sayfa açılışında otomatik eşitlenir (?sync=auto); A'nın belgelerini görmez
  const b = await list(B.owner, '?sync=auto');
  expect(b.docs.length).toBe(2);
  expect(b.docs.every((d: any) => !all.docs.some((x: any) => x.id === d.id))).toBe(true);
});

test('VKN kayıtlı değil: önce SUPPLIER_MISSING; "Tedarikçi oluştur" faturanın dövizinde tedarikçi açar ve alışı oraya kaydeder; ikinci kayıt 409; alış silinince bekleyene döner', async () => {
  const doc = await byNo('DNM2026000000101');
  expect((await list()).docs.find((d: any) => d.id === doc.id).supplier).toBeNull();
  const miss = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(miss.status()).toBe(409);
  expect((await miss.json()).code).toBe('SUPPLIER_MISSING');
  expect(await prisma.supplier.count({ where: { companyId: A.companyId, taxId: '3333333330' } })).toBe(0);

  const r = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { createSupplier: true } });
  expect(r.status(), await r.text()).toBe(200);
  const { purchaseId, supplierCreated } = await r.json();
  expect(supplierCreated).toBe(true);
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { supplier: true } });
  expect(p).toMatchObject({ invoiceNo: 'DNM2026000000101', total: 1200, vatRate: 20, currency: 'TRY', isReturn: false });
  expect(p.supplier).toMatchObject({ taxId: '3333333330', name: 'Deneme Hammadde A.Ş.', currency: 'TRY' });
  expect((await byNo('DNM2026000000101')).status).toBe('LINKED');
  expect((await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { createSupplier: true } })).status()).toBe(409);

  const det = await (await A.owner.get(`/api/purchases/${purchaseId}`)).json();
  expect(det.incomingDocument).toMatchObject({ documentNo: 'DNM2026000000101', payable: 1200 });
  expect((await list(A.owner, '?status=LINKED')).docs[0].purchase.id).toBe(purchaseId);
  expect((await A.owner.post(`/api/einvoice/incoming/${doc.id}/ignore`, { data: { ignore: true } })).status()).toBe(409);

  expect((await A.owner.delete(`/api/purchases/${purchaseId}`)).status()).toBe(200);
  expect(await byNo('DNM2026000000101')).toMatchObject({ status: 'NEW', purchaseId: null });
  // Tedarikçi artık kayıtlı: listede görünür, düz "Alış olarak kaydet" yeni tedarikçi açmaz
  expect((await list()).docs.find((d: any) => d.id === doc.id).supplier).toMatchObject({ name: 'Deneme Hammadde A.Ş.', currency: 'TRY' });
  const again = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(again.status(), await again.text()).toBe(200);
  expect((await again.json()).supplierCreated).toBe(false);
  expect(await prisma.supplier.count({ where: { companyId: A.companyId, taxId: '3333333330' } })).toBe(1);
  await A.owner.delete(`/api/purchases/${(await again.json()).purchaseId}`);
});

test('kalemler: alışa kaydederken saklanır; eşleştirme stok ekler, toplamı değiştirmez; hafıza; silince geri alınır; iade ters yönde', async () => {
  const doc = await byNo('DNM2026000000101');
  const ln = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(ln.status(), await ln.text()).toBe(200);
  const { purchaseId, lines } = await ln.json();
  expect(lines).toBe(2);
  const url = `/api/purchases/${purchaseId}/einvoice-lines`;

  const v = await (await A.owner.get(url)).json();
  expect(v).toMatchObject({ documentNo: 'DNM2026000000101', currency: 'TRY', isReturn: false, matchedAt: null });
  expect(v.lines[0]).toMatchObject({ i: 1, name: 'PU Granül Siyah', code: 'PU-SYH-25', qty: 400, unit: 'kg', unitPrice: 2, suggestion: { action: 'new' } });
  expect(v.lines[1]).toMatchObject({ i: 2, name: 'Nakliye bedeli', suggestion: { action: 'skip', source: 'service' } });
  expect((await (await A.owner.get(`/api/purchases/${purchaseId}`)).json()).incomingDocument.lines).toHaveLength(2);

  // Her kalem için seçim zorunlu
  expect((await A.owner.post(url, { data: { lines: [{ i: 1, action: 'skip' }] } })).status()).toBe(400);
  const name = `PU Granül ${RUN}`;
  const ok = await A.owner.post(url, { data: { lines: [{ i: 1, action: 'new', newName: name }, { i: 2, action: 'skip' }], updatePrices: true } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect(await ok.json()).toEqual({ stockLines: 1, skipped: 1, createdMaterials: [name], createdProducts: [] });
  const m = await prisma.material.findFirstOrThrow({ where: { companyId: A.companyId, name } });
  expect(m).toMatchObject({ stock: 400, unit: 'kg', pricePerKg: 2, currency: 'TRY' });
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { purchaseMaterials: true } });
  expect(p.total).toBe(1200);
  expect(p.purchaseMaterials.map(x => [x.materialId, x.kgAmount])).toEqual([[m.id, 400]]);

  // Tekrar eşleştirme stoğu ikiye katlamaz; fiyat güncellenir
  await prisma.material.update({ where: { id: m.id }, data: { pricePerKg: 1.5 } });
  const re = await A.owner.post(url, { data: { lines: [{ i: 1, action: 'material', materialId: m.id }, { i: 2, action: 'skip' }], updatePrices: true } });
  expect(re.status(), await re.text()).toBe(200);
  expect(await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ stock: 400, pricePerKg: 2 });
  expect(await prisma.purchaseMaterial.count({ where: { purchaseId } })).toBe(1);
  const saved = await (await A.owner.get(url)).json();
  expect(saved.matchedAt).toBeTruthy();
  expect(saved.lines[0].suggestion).toMatchObject({ source: 'saved', action: 'material', materialId: m.id });

  // Yetki ve firma ayrımı
  const editor = await loggedIn(await createUser(A.companyId, `inc-lines-${RUN}`, 'EDITOR', ['purchases']));
  expect((await editor.get(url)).status()).toBe(200);
  expect((await editor.post(url, { data: { lines: [] } })).status()).toBe(403);
  expect((await B.owner.get(url)).status()).toBe(404);
  expect((await B.owner.post(url, { data: { lines: [{ i: 1, action: 'skip' }, { i: 2, action: 'skip' }] } })).status()).toBe(404);

  // Alış silinince stok geri alınır, fatura kalemleriyle bekleyene döner
  expect((await A.owner.delete(`/api/purchases/${purchaseId}`)).status()).toBe(200);
  expect((await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(0);
  const back = await byNo('DNM2026000000101');
  expect(back).toMatchObject({ status: 'NEW', purchaseId: null, matchedAt: null });
  expect(back.lines).toHaveLength(2);

  // Yeniden kayıtta seçimler tedarikçi hafızasından gelir; iade faturasında stok düşer
  const again = await (await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} })).json();
  const url2 = `/api/purchases/${again.purchaseId}/einvoice-lines`;
  const mem = await (await A.owner.get(url2)).json();
  expect(mem.lines[0].suggestion).toMatchObject({ source: 'memory', action: 'material', materialId: m.id, factor: 1 });
  expect(mem.lines[1].suggestion).toMatchObject({ source: 'memory', action: 'skip' });
  await prisma.purchase.update({ where: { id: again.purchaseId }, data: { isReturn: true } });
  const ret = await A.owner.post(url2, { data: { lines: [{ i: 1, action: 'material', materialId: m.id }, { i: 2, action: 'skip' }], updatePrices: true } });
  expect(ret.status(), await ret.text()).toBe(200);
  expect(await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).toMatchObject({ stock: -400, pricePerKg: 2 });
  expect((await A.owner.delete(`/api/purchases/${again.purchaseId}`)).status()).toBe(200);
  expect((await prisma.material.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(0);
});

test('USD fatura TL çalışan tedarikçiye Ödenecek Tutar (TL) ile kaydedilir; kalem fiyatları TL\'ye çevrilir', async () => {
  const doc = await byNo('ORN2026000000007');
  const sup = await prisma.supplier.create({ data: { companyId: A.companyId, name: `Örnek Kimya ${RUN}`, taxId: '3333333341', currency: 'TRY' } });
  expect((await list()).docs.find((d: any) => d.id === doc.id).supplier).toMatchObject({ id: sup.id, currency: 'TRY' });
  const ln = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(ln.status(), await ln.text()).toBe(200);
  const out = await ln.json();
  expect(out).toMatchObject({ supplierId: sup.id, supplierCreated: false, exchangeRate: 34.5, currency: 'TRY', total: 20355 });
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: out.purchaseId } });
  // 590 USD × 34,5 = 20.355 TL; KDV oranı döviz tutarlarından (500 + 90)
  expect(p).toMatchObject({ currency: 'TRY', total: 20355, vatRate: 18, supplierId: sup.id });
  expect(p.notes).toContain('590,00 USD × 34,5000 = 20.355,00 TL');

  // Kalemler fatura dövizinde gösterilir; eşleştirmede birim fiyat TL'ye çevrilir
  const url = `/api/purchases/${out.purchaseId}/einvoice-lines`;
  const v = await (await A.owner.get(url)).json();
  expect(v).toMatchObject({ currency: 'TRY', docCurrency: 'USD' });
  expect(v.lines[1]).toMatchObject({ i: 2, qty: 10, net: 50 });
  const name = `Kalıp ayırıcı ${RUN}`;
  const ok = await A.owner.post(url, { data: { lines: [{ i: 1, action: 'skip' }, { i: 2, action: 'new', newName: name, newUnit: 'adet' }] } });
  expect(ok.status(), await ok.text()).toBe(200);
  const m = await prisma.material.findFirstOrThrow({ where: { companyId: A.companyId, name } });
  expect(m).toMatchObject({ stock: 10, currency: 'TRY', pricePerKg: 172.5 }); // 5 USD × 34,5
  const pm = await prisma.purchaseMaterial.findFirstOrThrow({ where: { purchaseId: p.id } });
  expect(pm.pricePerKg).toBeCloseTo(172.5, 4);

  // Alış silinir (stok geri alınır); EUR çalışan tedarikçiye USD fatura hâlâ kaydedilmez
  expect((await A.owner.delete(`/api/purchases/${p.id}`)).status()).toBe(200);
  await prisma.supplier.update({ where: { id: sup.id }, data: { currency: 'EUR' } });
  const eur = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(eur.status()).toBe(422);
  expect((await eur.json()).error).toContain('EUR çalışıyor');
  await prisma.supplier.delete({ where: { id: sup.id } });
});

test('USD fatura: yeni tedarikçi USD açılır; elle girilmiş aynı numaralı alışa bağlanır', async () => {
  const doc = await byNo('ORN2026000000007');

  // Elle girilmiş (aynı numara, aynı tedarikçi) alış varsa yenisi açılmaz
  const usd = await prisma.supplier.create({ data: { companyId: A.companyId, name: `Örnek Kimya USD ${RUN}`, taxId: '3333333341', currency: 'USD' } });
  const pr = await A.owner.post('/api/purchases', { data: { supplierId: usd.id, total: 590, invoiceNo: 'ORN2026000000007', date: '2026-12-08' } });
  expect(pr.status(), await pr.text()).toBe(201);
  const manual = await pr.json();
  const ok = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: {} });
  expect(ok.status(), await ok.text()).toBe(200);
  expect((await ok.json()).purchaseId).toBe(manual.id);
  expect(await prisma.purchase.count({ where: { companyId: A.companyId, invoiceNo: 'ORN2026000000007' } })).toBe(1);

  // Tedarikçi yoksa USD tedarikçi açılır
  await A.owner.delete(`/api/purchases/${manual.id}`);
  await prisma.supplier.delete({ where: { id: usd.id } });
  const cr = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { createSupplier: true } });
  expect(cr.status(), await cr.text()).toBe(200);
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: (await cr.json()).purchaseId }, include: { supplier: true } });
  expect(p).toMatchObject({ currency: 'USD', total: 590 });
  expect(p.supplier).toMatchObject({ taxId: '3333333341', currency: 'USD' });
});

test('kabul/red: yalnız ticari faturada, gerekçe zorunlu, tek yanıt; reddedilen alışa bağlanamaz; yok say / geri al', async () => {
  const tic = await byNo('DNM2026000000101');
  const temel = await byNo('ORN2026000000007');
  expect((await A.owner.post(`/api/einvoice/incoming/${temel.id}/respond`, { data: { accept: true } })).status()).toBe(400);
  expect((await A.owner.post(`/api/einvoice/incoming/${tic.id}/respond`, { data: { accept: false } })).status()).toBe(400);
  const rej = await A.owner.post(`/api/einvoice/incoming/${tic.id}/respond`, { data: { accept: false, note: 'Fiyat hatalı (deneme)' } });
  expect(rej.status(), await rej.text()).toBe(200);
  expect((await rej.json()).response).toBe('REJECTED');
  expect((await A.owner.post(`/api/einvoice/incoming/${tic.id}/respond`, { data: { accept: true } })).status()).toBe(409);
  expect((await A.owner.post(`/api/einvoice/incoming/${tic.id}/link`, { data: { createSupplier: true } })).status()).toBe(409);

  expect((await A.owner.post(`/api/einvoice/incoming/${tic.id}/ignore`, { data: { ignore: true } })).status()).toBe(200);
  expect((await list(A.owner, '?status=IGNORED')).docs.map((d: any) => d.id)).toEqual([tic.id]);
  await A.owner.post(`/api/einvoice/incoming/${tic.id}/ignore`, { data: { ignore: false } });
  expect((await byNo('DNM2026000000101')).status).toBe('NEW');
});

test('PDF/XML; yetki: düzenleyici görür ama işleyemez; başka firma 404; alış izni olmayan göremez', async () => {
  const doc = await byNo('DNM2026000000101');
  const pdf = await A.owner.get(`/api/einvoice/incoming/${doc.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect((await (await A.owner.get(`/api/einvoice/incoming/${doc.id}/xml`)).text())).toContain('UUID>0f3c2a10');

  const editor = await loggedIn(await createUser(A.companyId, `inc-editor-${RUN}`, 'EDITOR', ['purchases']));
  const ev = await (await editor.get('/api/einvoice/incoming')).json();
  expect(ev.canManage).toBe(false);
  expect(ev.docs.length).toBe(2);
  expect((await editor.get(`/api/einvoice/incoming/${doc.id}/pdf`)).status()).toBe(200);
  for (const [p, body] of [['link', { createSupplier: true }], ['ignore', { ignore: true }], ['respond', { accept: true }]] as const) {
    expect((await editor.post(`/api/einvoice/incoming/${doc.id}/${p}`, { data: body })).status()).toBe(403);
  }

  for (const p of ['pdf', 'xml']) expect((await B.owner.get(`/api/einvoice/incoming/${doc.id}/${p}`)).status()).toBe(404);
  for (const p of ['link', 'ignore', 'respond']) expect((await B.owner.post(`/api/einvoice/incoming/${doc.id}/${p}`, { data: { createSupplier: true, accept: true } })).status()).toBe(404);

  const salesOnly = await loggedIn(await createUser(A.companyId, `inc-sales-${RUN}`, 'EDITOR', ['invoices']));
  expect((await salesOnly.get('/api/einvoice/incoming')).status()).toBe(403);
});

test('al-sat firması: faturadaki yeni kalem hammadde değil ürün olarak açılır; silince stok geri alınır', async () => {
  const T = await createCompany('incoming-trade');
  await T.owner.put('/api/company', { data: { companyType: 'TRADE_SERVICE' } });
  await T.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA03' } } });
  await T.owner.post('/api/einvoice/incoming/sync', { data: {} });
  const doc = await byNo('DNM2026000000101', T.companyId);
  const { purchaseId } = await (await T.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { createSupplier: true } })).json();
  const url = `/api/purchases/${purchaseId}/einvoice-lines`;
  const v = await (await T.owner.get(url)).json();
  expect([v.trade, v.lines[0].suggestion.action]).toEqual([true, 'newProduct']);
  const lines = (over: object) => ({ data: { lines: [{ i: 1, action: 'newProduct', newName: 'Granül', newUnit: 'kg', ...over }, { i: 2, action: 'skip' }] } });
  expect((await T.owner.post(url, lines({ newName: ' ' }))).status()).toBe(400);
  expect((await T.owner.post(url, lines({ newUnit: 'furlong' }))).status()).toBe(400);
  const ok = await T.owner.post(url, lines({}));
  expect(await ok.json()).toEqual({ stockLines: 1, skipped: 1, createdMaterials: [], createdProducts: ['Granül'] });
  const p = await prisma.product.findFirstOrThrow({ where: { companyId: T.companyId } });
  expect(p).toMatchObject({ name: 'Granül', unit: 'kg', stock: 400, code: 'PU-SYH-25' });
  expect(await prisma.material.count({ where: { companyId: T.companyId } })).toBe(0);
  // Yeniden açınca ürün seçili gelir; alış silinince stok sıfırlanır
  expect((await (await T.owner.get(url)).json()).lines[0].suggestion).toMatchObject({ action: 'product', productId: p.id });
  expect((await T.owner.delete(`/api/purchases/${purchaseId}`)).ok()).toBeTruthy();
  expect((await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(0);
});
