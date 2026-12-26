import { test, expect, APIRequestContext } from '@playwright/test';
import { prisma, RUN, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// E-Fatura Ayarları: yalnız yönetici; entegratör bilgileri veritabanında şifreli, ekrana çözülmüş döner, başka
// yanıtlara ve işlem kaydına girmez. Mükellef sorgusu (sahte entegratör, EINVOICE_MOCK=1) müşteriye yazılır.

let A: { companyId: string; owner: APIRequestContext };
let B: { companyId: string; owner: APIRequestContext };

test.beforeAll(async () => { A = await createCompany('efatura'); B = await createCompany('efatura-b'); });
test.afterAll(async () => { await cleanup(); });

const PASSWORD = `Ws-${RUN}-gizli`;

test('kaydedilen ayarlar geri okunur; şifre ve firma kodu veritabanında düz metin değildir', async () => {
  const r = await A.owner.put('/api/settings/einvoice', {
    data: {
      invoiceFooterText: 'İrsaliye yerine geçer.',
      notifyEmails: ['muhasebe@ornek.test', 'MUHASEBE@ornek.test'],
      showBalance: true, showProductCode: false,
      vehiclePlates: ['34 tst 101', '06tst202'],
      drivers: [{ name: 'Deneme Şoför', tckn: '10000000146' }],
      company: { email: 'info@ornek.test', phone: '02120000000', website: 'ornek.test', taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Esenyurt' },
      integrator: { password: PASSWORD, corporateCode: 'tstfirma01' },
    },
  });
  expect(r.status(), await r.text()).toBe(200);
  const v = await r.json();
  expect(v.notifyEmails).toEqual(['muhasebe@ornek.test']);
  expect(v.vehiclePlates).toEqual(['34TST101', '06TST202']);
  expect(v.drivers).toEqual([{ name: 'DENEME ŞOFÖR', tckn: '10000000146' }]);
  expect(v.integrator).toMatchObject({ username: 'wsadminuser', password: PASSWORD, corporateCode: 'tstfirma01', configured: true });
  expect(v.showBalance).toBe(true);
  expect(v.showProductCode).toBe(false);

  const again = await (await A.owner.get('/api/settings/einvoice')).json();
  expect(again.integrator.password).toBe(PASSWORD);
  expect(again.company).toMatchObject({ taxOffice: 'Deneme VD', city: 'İstanbul', district: 'Esenyurt', email: 'info@ornek.test' });

  const row = await prisma.eInvoiceSettings.findUniqueOrThrow({ where: { companyId: A.companyId } });
  expect(JSON.stringify(row)).not.toContain(PASSWORD);
  expect(JSON.stringify(row)).not.toContain('TSTFIRMA01');

  // Firma bilgisi ve işlem kaydında entegratör bilgisi yok
  const company = await (await A.owner.get('/api/company')).text();
  expect(company).not.toContain(PASSWORD);
  const logs = await prisma.auditLog.findMany({ where: { companyId: A.companyId, entity: 'EInvoiceSettings' } });
  expect(logs.length).toBeGreaterThan(0);
  expect(JSON.stringify(logs)).not.toContain(PASSWORD);

  // Bağlantı denemesi (sahte entegratör)
  const t = await A.owner.post('/api/settings/einvoice/test');
  expect(t.status(), await t.text()).toBe(200);

  // Başka firma kendi (boş) ayarını görür
  const other = await (await B.owner.get('/api/settings/einvoice')).json();
  expect(other.integrator.password).toBe('');
  expect(other.vehiclePlates).toEqual([]);
});

test('geçersiz girdi 400', async () => {
  for (const data of [
    { notifyEmails: ['olmaz'] },
    { vehiclePlates: ['XYZ'] },
    { drivers: [{ name: 'Ad', tckn: '12345678901' }] },
  ]) {
    const r = await A.owner.put('/api/settings/einvoice', { data });
    expect(r.status(), JSON.stringify(data)).toBe(400);
  }
});

test('düzenleyici ve görüntüleyici ayarları göremez ve değiştiremez', async () => {
  const editor = await loggedIn(await createUser(A.companyId, `ef-editor-${RUN}`, 'EDITOR', ['settings', 'customers', 'orders']));
  const viewer = await loggedIn(await createUser(A.companyId, `ef-viewer-${RUN}`, 'VIEWER', ['settings']));
  for (const u of [editor, viewer]) {
    expect((await u.get('/api/settings/einvoice')).status()).toBe(403);
    expect((await u.put('/api/settings/einvoice', { data: { integrator: { password: 'x' } } })).status()).toBe(403);
    expect((await u.post('/api/settings/einvoice/test')).status()).toBe(403);
  }
  // Sevk fişi formu için plaka ve şoför listesi firma kullanıcılarına açık
  const veh = await (await editor.get('/api/dispatches/vehicles')).json();
  expect(veh.plates).toContain('34TST101');
  expect(JSON.stringify(veh)).not.toContain(PASSWORD);
});

test('mükellef sorgusu müşteriye yazılır; başka firmanın müşterisi 404; VKN yoksa 400', async () => {
  const mk = async (taxId?: string) => (await (await A.owner.post('/api/customers', { data: { name: `EF Müşteri ${RUN} ${Math.random().toString(36).slice(2, 6)}`, taxId, city: 'Ankara', district: 'Çankaya' } })).json());
  const user = await mk('1234567890'); // sahte entegratör: son hane çift → mükellef
  const notUser = await mk('1234567891');
  const noTax = await mk();
  expect(user.city).toBe('Ankara');

  const r1 = await A.owner.post('/api/einvoice/check-user', { data: { customerId: user.id } });
  expect(r1.status(), await r1.text()).toBe(200);
  expect((await r1.json()).einvoiceUser).toBe(true);
  const r2 = await (await A.owner.post('/api/einvoice/check-user', { data: { customerId: notUser.id } })).json();
  expect(r2.einvoiceUser).toBe(false);
  const db = await prisma.customer.findUniqueOrThrow({ where: { id: user.id } });
  expect(db.einvoiceUser).toBe(true);
  expect(db.einvoiceCheckedAt).toBeTruthy();

  expect((await A.owner.post('/api/einvoice/check-user', { data: { customerId: noTax.id } })).status()).toBe(400);
  expect((await B.owner.post('/api/einvoice/check-user', { data: { customerId: user.id } })).status()).toBe(404);

  // Müşteri düzenlemesi il/ilçe göndermezse eski değer korunur (mobil düzenleme)
  await A.owner.put(`/api/customers/${user.id}`, { data: { name: 'EF Müşteri değişti ' + RUN } });
  expect((await prisma.customer.findUniqueOrThrow({ where: { id: user.id } })).city).toBe('Ankara');
});

test('sevk fişinde şoför TCKN: geçerli olan kaydedilir, geçersiz 400', async () => {
  const cust = (await prisma.customer.create({ data: { companyId: A.companyId, name: `EF Sevk ${RUN}`, currency: 'TRY' } })).id;
  const prod = (await prisma.product.create({ data: { companyId: A.companyId, name: `EF Ürün ${RUN}`, code: `EF-${RUN}`, unitPrice: 10, currency: 'TRY', unit: 'çift', stock: 100 } })).id;
  const base = { customerId: cust, post: false, vehiclePlate: '34TST101', driverName: 'DENEME ŞOFÖR', lines: [{ productId: prod, name: 'EF Ürün', qty: 2 }] };
  const bad = await A.owner.post('/api/dispatches', { data: { ...base, driverTckn: '12345678901' } });
  expect(bad.status()).toBe(400);
  const ok = await A.owner.post('/api/dispatches', { data: { ...base, driverTckn: '10000000146' } });
  expect(ok.status(), await ok.text()).toBeLessThan(300);
  const d = await prisma.dispatch.findUniqueOrThrow({ where: { id: (await ok.json()).id } });
  expect(d.driverTckn).toBe('10000000146');
});

test('entegratör alanlarında biçim kısıtı yok: firma kodu girildiği gibi saklanır', async () => {
  for (const code of ['OZKUL', 'Firma-Kodu_01 x', 'abc.def/123']) {
    const r = await A.owner.put('/api/settings/einvoice', { data: { integrator: { password: 'p@ss w0rd!*', corporateCode: `  ${code} ` } } });
    expect(r.status(), await r.text()).toBe(200);
    const v = await r.json();
    expect(v.integrator.corporateCode).toBe(code);
    expect(v.integrator.password).toBe('p@ss w0rd!*');
  }
});

test('Uyumsoft: entegratör seçimi saklanır; firma kodu istenmez, kullanıcı adı zorunlu; n11faturam\'a geri dönülebilir', async () => {
  const bad = await B.owner.put('/api/settings/einvoice', { data: { integrator: { provider: 'uyumsoft', password: 'x' } } });
  expect(bad.status()).toBe(400);

  const r = await B.owner.put('/api/settings/einvoice', { data: { integrator: { provider: 'uyumsoft', username: `tst-${RUN}`, password: PASSWORD } } });
  expect(r.status(), await r.text()).toBe(200);
  const v = await r.json();
  expect(v.integrator).toMatchObject({ provider: 'uyumsoft', username: `tst-${RUN}`, corporateCode: '', configured: true });
  expect(v.integrator.serviceUrl).toContain('uyum.com.tr');
  expect(v.integrator.despatchTestUrl).toContain('DespatchIntegration');
  const row = await prisma.eInvoiceSettings.findUniqueOrThrow({ where: { companyId: B.companyId } });
  expect(row.provider).toBe('uyumsoft');
  expect(JSON.stringify(row)).not.toContain(PASSWORD);

  const back = await (await B.owner.put('/api/settings/einvoice', { data: { integrator: { provider: 'n11faturam', password: 'y', corporateCode: 'TST01' } } })).json();
  expect(back.integrator).toMatchObject({ provider: 'n11faturam', username: 'wsadminuser', configured: true });
  expect(back.integrator.serviceUrl).toContain('n11faturam.com');
});

test('diğer entegratörler: API anahtarlıda kullanıcı adı istenmez, SOAP olanlarda zorunlu', async () => {
  const put = (integrator: object) => B.owner.put('/api/settings/einvoice', { data: { integrator } });
  for (const provider of ['nilvera', 'nes']) {
    const r = await put({ provider, password: `anahtar-${RUN}` });
    expect(r.status(), await r.text()).toBe(200);
    expect((await r.json()).integrator).toMatchObject({ provider, configured: true });
  }
  for (const provider of ['izibiz', 'qnb', 'edm']) {
    expect((await put({ provider, username: '', password: PASSWORD })).status()).toBe(400);
    const r = await put({ provider, username: `u-${RUN}`, password: PASSWORD });
    expect(r.status(), await r.text()).toBe(200);
    expect((await r.json()).integrator).toMatchObject({ provider, username: `u-${RUN}`, configured: true });
  }
  expect((await put({ provider: 'n11faturam', password: 'y', corporateCode: 'TST01' })).status()).toBe(200);
});
