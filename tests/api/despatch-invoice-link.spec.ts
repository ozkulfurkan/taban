import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Gelen e-irsaliye ↔ e-fatura (G-34), sahte entegratör (EINVOICE_MOCK=1), uydurma gönderenler:
//  DNI2026000000031 irsaliyesi (400 kg PU granül) ve DNM2026000000101 faturası aynı gönderenin (3333333330);
//  fatura XML'i bu irsaliyeye atıf yapar. ORI2026000000004 başka gönderenin irsaliyesi.
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;

test.beforeAll(async () => {
  A = await createCompany('irsfat');
  B = await createCompany('irsfat-b');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA06' } } });
  expect(s.status(), await s.text()).toBe(200);
  const r = await (await A.owner.post('/api/einvoice/incoming/sync', { data: {} })).json();
  expect(r.despatches).toBe(2);
  editor = await loggedIn(await createUser(A.companyId, 'irsfat-ed', 'EDITOR', ['purchases']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

const byNo = (no: string) => prisma.incomingDocument.findFirstOrThrow({ where: { companyId: A.companyId, documentNo: no } });
const material = () => prisma.material.findFirstOrThrow({ where: { companyId: A.companyId, name: `PU Granül ${RUN}` } });
const receive = (id: string, who = A.owner, materialId?: string) => who.post(`/api/einvoice/incoming/${id}/receive`, {
  data: { createSupplier: true, lines: [materialId ? { i: 1, action: 'material', materialId, factor: 1 } : { i: 1, action: 'new', newName: `PU Granül ${RUN}`, newUnit: 'kg' }] },
});

test.describe.serial('irsaliyeyle mal kabul, faturaya bağlama', () => {
  test('irsaliye detayı kalemleri XML\'den okur; yetki ve firma ayrımı', async () => {
    const d = await byNo('DNI2026000000031');
    const v = await (await A.owner.get(`/api/einvoice/incoming/${d.id}/receive`)).json();
    expect(v.lines.map((l: any) => [l.name, l.qty, l.unitCode])).toEqual([['PU Granül Siyah', 400, 'KGM']]);
    expect(v.supplier).toBeNull();
    expect((await editor.post(`/api/einvoice/incoming/${d.id}/receive`, { data: { lines: [] } })).status()).toBe(403);
    expect((await B.owner.get(`/api/einvoice/incoming/${d.id}/receive`)).status()).toBe(404);
    expect((await receive(d.id, B.owner)).status()).toBe(404);
    // Tedarikçi yokken createSupplier verilmezse açılmaz
    const no = await A.owner.post(`/api/einvoice/incoming/${d.id}/receive`, { data: { lines: [{ i: 1, action: 'skip' }] } });
    expect(no.status()).toBe(409);
    expect((await no.json()).code).toBe('SUPPLIER_MISSING');
    expect((await byNo('DNI2026000000031')).stockAppliedAt).toBeNull();
  });

  test('mal kabul stoğu artırır, tedarikçiyi açar; ikinci kez yapılamaz; tedarikçide faturalaşmamış görünür', async () => {
    const d = await byNo('DNI2026000000031');
    const r = await receive(d.id);
    expect(r.status(), await r.text()).toBe(200);
    expect(await r.json()).toMatchObject({ stockLines: 1, skipped: 0, supplierCreated: true });
    expect((await material()).stock).toBe(400);
    const after = await byNo('DNI2026000000031');
    expect(after.stockAppliedAt).not.toBeNull();
    expect(after.status).toBe('LINKED');
    expect((await receive(d.id)).status()).toBe(409);

    const sup = await prisma.supplier.findFirstOrThrow({ where: { companyId: A.companyId, taxId: '3333333330' } });
    const un = await (await A.owner.get(`/api/suppliers/${sup.id}/despatches`)).json();
    expect(un.map((x: any) => [x.documentNo, x.lineCount, x.totalQty])).toEqual([['DNI2026000000031', 1, 400]]);
    expect((await B.owner.get(`/api/suppliers/${sup.id}/despatches`)).status()).toBe(404);
  });

  test('kayıt geri alınır ve yeniden yapılır (hafıza seçimi önerir)', async () => {
    const d = await byNo('DNI2026000000031');
    expect((await A.owner.delete(`/api/einvoice/incoming/${d.id}/receive`)).status()).toBe(200);
    expect((await material()).stock).toBe(0);
    expect((await byNo('DNI2026000000031')).status).toBe('NEW');
    const v = await (await A.owner.get(`/api/einvoice/incoming/${d.id}/receive`)).json();
    expect(v.lines[0].suggestion).toMatchObject({ action: 'material', materialId: (await material()).id, source: 'memory' });
    expect((await receive(d.id, A.owner, (await material()).id)).status()).toBe(200);
    expect((await material()).stock).toBe(400);
  });

  test('fatura listesinde bildirim; bağlanabilecek irsaliyeler XML atfıyla önceden seçili; başka gönderenin irsaliyesi bağlanamaz', async () => {
    const inv = await (await A.owner.get('/api/einvoice/incoming?status=NEW')).json();
    const dnm = inv.docs.find((x: any) => x.documentNo === 'DNM2026000000101');
    expect(dnm.openDespatches).toBe(1);
    expect(inv.docs.find((x: any) => x.documentNo === 'ORN2026000000007').openDespatches).toBe(1);

    const c = await (await A.owner.get(`/api/einvoice/incoming/${dnm.id}/despatches`)).json();
    expect(c.refs).toEqual(['DNI2026000000031']);
    expect(c.despatches.map((x: any) => [x.documentNo, x.received, x.suggested])).toEqual([['DNI2026000000031', true, true]]);

    const ori = await byNo('ORI2026000000004');
    const bad = await A.owner.post(`/api/einvoice/incoming/${dnm.id}/link`, { data: { despatchIds: [ori.id] } });
    expect(bad.status()).toBe(400);
    expect(await prisma.purchase.count({ where: { companyId: A.companyId } })).toBe(0);
  });

  test('stoğa alınmış irsaliyeyle kaydedilen faturada eşleştirme stoğu ikinci kez artırmaz', async () => {
    const dnm = await byNo('DNM2026000000101');
    const dni = await byNo('DNI2026000000031');
    const r = await A.owner.post(`/api/einvoice/incoming/${dnm.id}/link`, { data: { despatchIds: [dni.id] } });
    expect(r.status(), await r.text()).toBe(200);
    const out = await r.json();
    expect(out.despatches).toEqual(['DNI2026000000031']);
    const p = await prisma.purchase.findUniqueOrThrow({ where: { id: out.purchaseId } });
    expect(p.stockViaDespatch).toBe(true);
    expect(p.total).toBe(1200);
    expect(p.notes).toContain('İrsaliye: DNI2026000000031');
    expect((await byNo('DNI2026000000031')).invoiceDocId).toBe(dnm.id);

    const m = await material();
    const match = await A.owner.post(`/api/purchases/${p.id}/einvoice-lines`, {
      data: { lines: [{ i: 1, action: 'material', materialId: m.id, factor: 1 }, { i: 2, action: 'skip' }], updatePrices: false },
    });
    expect(match.status(), await match.text()).toBe(200);
    expect((await material()).stock).toBe(400);
    expect(await prisma.purchaseMaterial.count({ where: { purchaseId: p.id } })).toBe(1);

    // Faturalaşınca tedarikçinin faturalaşmamış listesinden düşer; bağlı irsaliye geri alınamaz / yok sayılamaz
    const sup = await prisma.supplier.findFirstOrThrow({ where: { companyId: A.companyId, taxId: '3333333330' } });
    expect(await (await A.owner.get(`/api/suppliers/${sup.id}/despatches`)).json()).toEqual([]);
    expect((await A.owner.delete(`/api/einvoice/incoming/${dni.id}/receive`)).status()).toBe(409);
    expect((await A.owner.post(`/api/einvoice/incoming/${dni.id}/ignore`, { data: { ignore: true } })).status()).toBe(409);

    // Alış detayı bağlı irsaliyeleri döndürür (Yazdır → e-İrsaliye yazdır)
    const pd = await (await A.owner.get(`/api/purchases/${p.id}`)).json();
    expect(pd.incomingDocument.despatches.map((x: any) => x.documentNo)).toEqual(['DNI2026000000031']);
    expect((await A.owner.get(`/api/einvoice/incoming/${dni.id}/pdf`)).headers()['content-type']).toBe('application/pdf');
  });

  test('bağ kaldırılınca stok faturanın kalemleriyle girer; yeniden bağlanınca düşer; alış silinince irsaliye stoğu kalır', async () => {
    const dnm = await byNo('DNM2026000000101');
    const dni = await byNo('DNI2026000000031');
    expect((await editor.put(`/api/einvoice/incoming/${dnm.id}/despatches`, { data: { despatchIds: [] } })).status()).toBe(403);
    const off = await A.owner.put(`/api/einvoice/incoming/${dnm.id}/despatches`, { data: { despatchIds: [] } });
    expect(off.status(), await off.text()).toBe(200);
    expect((await material()).stock).toBe(800);
    expect((await byNo('DNI2026000000031')).invoiceDocId).toBeNull();

    const on = await A.owner.put(`/api/einvoice/incoming/${dnm.id}/despatches`, { data: { despatchIds: [dni.id] } });
    expect(on.status()).toBe(200);
    expect((await material()).stock).toBe(400);

    const purchaseId = dnm.purchaseId!;
    expect((await A.owner.delete(`/api/purchases/${purchaseId}`)).status()).toBe(200);
    expect((await material()).stock).toBe(400);
    // Fatura yeniden bekleyene döner, irsaliye bağı korunur
    const again = await byNo('DNM2026000000101');
    expect(again.status).toBe('NEW');
    expect((await byNo('DNI2026000000031')).invoiceDocId).toBe(dnm.id);
  });

  test('stoğa alınmamış irsaliye faturaya bağlanınca stok faturadan girer ve irsaliye sonradan stoğa alınamaz', async () => {
    const orn = await byNo('ORN2026000000007');
    const ori = await byNo('ORI2026000000004');
    const r = await A.owner.post(`/api/einvoice/incoming/${orn.id}/link`, { data: { createSupplier: true, despatchIds: [ori.id] } });
    expect(r.status(), await r.text()).toBe(200);
    const p = await prisma.purchase.findUniqueOrThrow({ where: { id: (await r.json()).purchaseId } });
    expect(p.stockViaDespatch).toBe(false);
    const rec = await A.owner.post(`/api/einvoice/incoming/${ori.id}/receive`, { data: { lines: [{ i: 1, action: 'skip' }, { i: 2, action: 'skip' }] } });
    expect(rec.status()).toBe(409);
    expect((await byNo('ORI2026000000004')).status).toBe('LINKED');
  });
});

test('müşterinin faturalaşmamış irsaliyeleri: cariye işlenmemiş sevk fişleri', async () => {
  const cust = await prisma.customer.create({ data: { companyId: A.companyId, name: `Deneme Müşteri ${RUN}` } });
  const mk = (no: string, status: string) => prisma.dispatch.create({
    data: { companyId: A.companyId, customerId: cust.id, no, date: new Date(), lines: [], status, total: 150, subtotal: 125, currency: 'TRY' },
  });
  await mk(`SF-${RUN}-1`, 'DRAFT');
  await mk(`SF-${RUN}-2`, 'POSTED');
  await mk(`SF-${RUN}-3`, 'CANCELLED');
  const list = await (await A.owner.get(`/api/customers/${cust.id}/dispatches`)).json();
  expect(list.map((x: any) => x.no)).toEqual([`SF-${RUN}-1`]);
  expect(list[0]).toMatchObject({ total: 150, currency: 'TRY', edocument: null });
  expect((await B.owner.get(`/api/customers/${cust.id}/dispatches`)).status()).toBe(404);
});
