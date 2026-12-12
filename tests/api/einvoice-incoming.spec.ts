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
  expect(await s1.json()).toEqual({ fetched: 2, created: 2 });
  expect(await (await A.owner.post('/api/einvoice/incoming/sync', { data: {} })).json()).toEqual({ fetched: 2, created: 0 });
  expect(await prisma.incomingDocument.count({ where: { companyId: A.companyId } })).toBe(2);

  const all = await list();
  expect(all.docs.map((d: any) => d.documentNo).sort()).toEqual(['DNM2026000000101', 'ORN2026000000007']);
  expect(all.counts).toEqual({ NEW: 2 });
  expect(all.syncedAt).toBeTruthy();

  // B: sayfa açılışında otomatik eşitlenir (?sync=auto); A'nın belgelerini görmez
  const b = await list(B.owner, '?sync=auto');
  expect(b.docs.length).toBe(2);
  expect(b.docs.every((d: any) => !all.docs.some((x: any) => x.id === d.id))).toBe(true);
});

test('alış olarak kaydet: tedarikçi VKN ile açılır, tutar ve KDV doğru; ikinci bağlama 409; alış silinince fatura bekleyene döner', async () => {
  const doc = await byNo('DNM2026000000101');
  const r = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { create: true } });
  expect(r.status(), await r.text()).toBe(200);
  const { purchaseId } = await r.json();
  const p = await prisma.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { supplier: true } });
  expect(p).toMatchObject({ invoiceNo: 'DNM2026000000101', total: 1200, vatRate: 20, currency: 'TRY', isReturn: false });
  expect(p.supplier).toMatchObject({ taxId: '3333333330', name: 'Deneme Hammadde A.Ş.', currency: 'TRY' });
  expect((await byNo('DNM2026000000101')).status).toBe('LINKED');

  expect((await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { create: true } })).status()).toBe(409);
  // Alış detayı ve listede bağ görünür
  const det = await (await A.owner.get(`/api/purchases/${purchaseId}`)).json();
  expect(det.incomingDocument).toMatchObject({ documentNo: 'DNM2026000000101', payable: 1200 });
  expect((await list(A.owner, '?status=LINKED')).docs[0].purchase.id).toBe(purchaseId);
  // Bağlı fatura yok sayılamaz
  expect((await A.owner.post(`/api/einvoice/incoming/${doc.id}/ignore`, { data: { ignore: true } })).status()).toBe(409);

  expect((await A.owner.delete(`/api/purchases/${purchaseId}`)).status()).toBe(200);
  const back = await byNo('DNM2026000000101');
  expect(back).toMatchObject({ status: 'NEW', purchaseId: null });
});

test('mevcut alışa bağla: aday listesi tedarikçiye göre; döviz uyuşmazlığında yeni alış 422', async () => {
  const doc = await byNo('ORN2026000000007');
  // Aynı VKN ile TRY çalışan tedarikçi: USD faturadan otomatik alış açılmaz
  const sup = await prisma.supplier.create({ data: { companyId: A.companyId, name: `Örnek Kimya ${RUN}`, taxId: '3333333341', currency: 'TRY' } });
  const bad = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { create: true } });
  expect(bad.status()).toBe(422);

  const pr = await A.owner.post('/api/purchases', { data: { supplierId: sup.id, total: 19000, invoiceNo: `ELLE-${RUN}`, date: '2026-12-01' } });
  expect(pr.status(), await pr.text()).toBe(201);
  const purchase = await pr.json();
  const cand = await (await A.owner.get(`/api/einvoice/incoming/${doc.id}/candidates`)).json();
  expect(cand.matchedSupplier).toBe(true);
  expect(cand.purchases.map((p: any) => p.id)).toContain(purchase.id);

  const ok = await A.owner.post(`/api/einvoice/incoming/${doc.id}/link`, { data: { purchaseId: purchase.id } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect((await byNo('ORN2026000000007')).purchaseId).toBe(purchase.id);
  // Bağlı alış artık aday değil; başka faturaya bağlanamaz
  const other = await byNo('DNM2026000000101');
  expect((await (await A.owner.get(`/api/einvoice/incoming/${other.id}/candidates`)).json()).purchases.map((p: any) => p.id)).not.toContain(purchase.id);
  expect((await A.owner.post(`/api/einvoice/incoming/${other.id}/link`, { data: { purchaseId: purchase.id } })).status()).toBe(409);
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
  expect((await A.owner.post(`/api/einvoice/incoming/${tic.id}/link`, { data: { create: true } })).status()).toBe(409);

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
  expect((await (await A.owner.get(`/api/einvoice/incoming/${doc.id}/xml`)).text())).toContain('<UUID>');

  const editor = await loggedIn(await createUser(A.companyId, `inc-editor-${RUN}`, 'EDITOR', ['purchases']));
  const ev = await (await editor.get('/api/einvoice/incoming')).json();
  expect(ev.canManage).toBe(false);
  expect(ev.docs.length).toBe(2);
  expect((await editor.get(`/api/einvoice/incoming/${doc.id}/pdf`)).status()).toBe(200);
  for (const [p, body] of [['link', { create: true }], ['ignore', { ignore: true }], ['respond', { accept: true }]] as const) {
    expect((await editor.post(`/api/einvoice/incoming/${doc.id}/${p}`, { data: body })).status()).toBe(403);
  }

  for (const p of ['pdf', 'xml', 'candidates']) expect((await B.owner.get(`/api/einvoice/incoming/${doc.id}/${p}`)).status()).toBe(404);
  for (const p of ['link', 'ignore', 'respond']) expect((await B.owner.post(`/api/einvoice/incoming/${doc.id}/${p}`, { data: { create: true, accept: true } })).status()).toBe(404);

  const salesOnly = await loggedIn(await createUser(A.companyId, `inc-sales-${RUN}`, 'EDITOR', ['invoices']));
  expect((await salesOnly.get('/api/einvoice/incoming')).status()).toBe(403);
});
