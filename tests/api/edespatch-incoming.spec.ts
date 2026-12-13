import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// Gelen e-irsaliyeler (sahte entegratör, EINVOICE_MOCK=1): DNI2026000000031 ve ORI2026000000004 (uydurma gönderenler).
let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };
let editor: APIRequestContext;

test.beforeAll(async () => {
  A = await createCompany('inirs');
  B = await createCompany('inirs-b');
  const s = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: `p-${RUN}`, corporateCode: 'TSTFIRMA06' } } });
  expect(s.status(), await s.text()).toBe(200);
  editor = await loggedIn(await createUser(A.companyId, 'inirs-ed', 'EDITOR', ['purchases']));
});
test.afterAll(async () => { await editor.dispose(); await cleanup(); });

const list = async (q = '', who = A.owner) => (await who.get(`/api/einvoice/incoming${q}`)).json();
const byNo = (no: string) => prisma.incomingDocument.findFirstOrThrow({ where: { companyId: A.companyId, documentNo: no } });

test('eşitleme irsaliyeleri ayrı türle kaydeder; varsayılan liste yalnız faturalar', async () => {
  const r = await (await A.owner.post('/api/einvoice/incoming/sync', { data: {} })).json();
  expect(r).toMatchObject({ despatches: 2, despatchesCreated: 2, despatchError: null });
  const irs = await list('?kind=EIRSALIYE');
  expect(irs.docs.map((d: any) => d.documentNo).sort()).toEqual(['DNI2026000000031', 'ORI2026000000004']);
  expect(irs.docs.every((d: any) => d.kind === 'EIRSALIYE' && d.profile === 'TEMELIRSALIYE')).toBe(true);
  expect(irs.counts).toEqual({ NEW: 2 });
  expect(irs.newByKind).toEqual({ EFATURA: 2, EIRSALIYE: 2 });
  const inv = await list();
  expect(inv.docs.every((d: any) => d.kind === 'EFATURA')).toBe(true);
  expect(inv.docs.length).toBe(2);
});

test('irsaliye: PDF; alışa kaydedilemez; red gerekçe ister; kabul bir kez', async () => {
  const d = await byNo('DNI2026000000031');
  const pdf = await A.owner.get(`/api/einvoice/incoming/${d.id}/pdf`);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await A.owner.post(`/api/einvoice/incoming/${d.id}/link`, { data: { createSupplier: true } })).status()).toBe(400);
  expect(await prisma.purchase.count({ where: { companyId: A.companyId } })).toBe(0);

  expect((await editor.post(`/api/einvoice/incoming/${d.id}/respond`, { data: { accept: true } })).status()).toBe(403);
  expect((await A.owner.post(`/api/einvoice/incoming/${d.id}/respond`, { data: { accept: false } })).status()).toBe(400);
  const ok = await A.owner.post(`/api/einvoice/incoming/${d.id}/respond`, { data: { accept: true } });
  expect(ok.status(), await ok.text()).toBe(200);
  expect((await ok.json()).response).toBe('ACCEPTED');
  expect((await A.owner.post(`/api/einvoice/incoming/${d.id}/respond`, { data: { accept: false, note: 'x' } })).status()).toBe(409);

  const d2 = await byNo('ORI2026000000004');
  const rej = await A.owner.post(`/api/einvoice/incoming/${d2.id}/respond`, { data: { accept: false, note: 'Mal eksik geldi' } });
  expect((await rej.json()).response).toBe('REJECTED');
  const ig = await A.owner.post(`/api/einvoice/incoming/${d2.id}/ignore`, { data: { ignore: true } });
  expect(ig.status()).toBe(200);
  expect((await list('?kind=EIRSALIYE&status=IGNORED')).docs.map((x: any) => x.documentNo)).toEqual(['ORI2026000000004']);
});

test('firma ayrımı: başka firma irsaliyeyi göremez ve yanıtlayamaz', async () => {
  const d = await byNo('DNI2026000000031');
  expect((await B.owner.get(`/api/einvoice/incoming/${d.id}/pdf`)).status()).toBe(404);
  expect((await B.owner.post(`/api/einvoice/incoming/${d.id}/respond`, { data: { accept: true } })).status()).toBe(404);
  expect((await list('?kind=EIRSALIYE', B.owner)).docs ?? []).toEqual([]);
});
