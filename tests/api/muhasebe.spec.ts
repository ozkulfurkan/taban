import { test, expect } from '@playwright/test';
import { prisma, createCompany, createUser, loggedIn, cleanup } from '../security/helpers';

// G-88: muhasebeciye ay sonu dosyasının verisi, belgeleri ve "Muhasebeci (salt okunur)" kullanıcısı. Sahte entegratör (EINVOICE_MOCK=1).
test.afterAll(async () => { await cleanup(); });
const at = (s: string) => new Date(`${s}+03:00`);

test('ayın kayıtları: ay sınırı, iade, tevkifat, bağlı fatura KDV’si, döviz, aktarım, taslak/iptal ve personel', async () => {
  const a = await createCompany('muh'), companyId = a.companyId;
  const [cust, sup, kasa, usd] = await Promise.all([
    prisma.customer.create({ data: { companyId, name: 'Alıcı', currency: 'TRY', taxId: '2222222220' } }),
    prisma.supplier.create({ data: { companyId, name: 'Satıcı', currency: 'TRY', taxId: '3333333330' } }),
    prisma.account.create({ data: { companyId, name: 'Kasa', balance: 1000 } }),
    prisma.account.create({ data: { companyId, name: 'Dolar', currency: 'USD', balance: 0 } }),
  ]);
  const inv = (invoiceNo: string, date: string, o: any = {}) => prisma.invoice.create({ data: { companyId, customerId: cust.id, invoiceNo, date: at(date), currency: 'TRY', subtotal: 100, vatRate: 20, vatAmount: 20, total: 120, ...o } });
  await inv('ILK', '2026-05-01T00:00:00');
  await inv('SON', '2026-05-31T23:59:59', { withholdingAmount: 10, withholdingRate: 5, einvoiceType: 'TEVKIFAT', total: 110 });
  await inv('ONCE', '2026-04-30T23:59:59'); await inv('SONRA', '2026-06-01T00:00:00');
  await inv('TASLAK', '2026-05-10T10:00:00', { status: 'DRAFT' }); await inv('IPTAL', '2026-05-10T10:00:00', { status: 'CANCELLED' });
  await inv('IADE', '2026-05-12T10:00:00', { isReturn: true, subtotal: -10, vatAmount: -2, total: -12 });
  await inv('DOVIZ', '2026-05-13T10:00:00', { currency: 'USD', subtotal: 50, vatRate: 0, vatAmount: 0, total: 50 });
  const pur = await prisma.purchase.create({ data: { companyId, supplierId: sup.id, invoiceNo: 'A-1', date: at('2026-05-05T10:00:00'), currency: 'TRY', total: 215, vatRate: 0 } });
  await prisma.incomingDocument.create({ data: { companyId, uuid: `muh-${companyId}`, documentNo: 'GLN1', issueDate: new Date('2026-05-05T00:00:00Z'), payable: 215, taxTotal: 15, purchaseId: pur.id, status: 'LINKED', senderTaxId: '3333333330' } });
  await prisma.purchase.create({ data: { companyId, supplierId: sup.id, invoiceNo: 'A-2', date: at('2026-05-06T10:00:00'), currency: 'TRY', total: 60, vatRate: 20, isReturn: true } });
  const pay = (o: any) => prisma.payment.create({ data: { companyId, type: 'RECEIVED', amount: 100, date: at('2026-05-20T10:00:00'), accountId: kasa.id, ...o } });
  await pay({ customerId: cust.id });
  await pay({ customerId: cust.id, amount: 400, originalAmount: 10, originalCurrency: 'USD', accountId: usd.id });
  await pay({ customerId: cust.id, method: 'Borç Fişi', accountId: null });
  await pay({ type: 'PAID', method: 'Transfer', amount: 30 }); await pay({ method: 'Transfer', amount: 30 });
  await pay({ type: 'PAID', method: 'Para Çıkışı', amount: 7, accountId: usd.id }); // eski kayıt: döviz TRY yazılmış
  await pay({ type: 'PAID', method: 'Para Çıkışı', amount: 80, expenseCategory: 'Kira' });
  const emp = await prisma.employee.create({ data: { companyId, name: 'Çalışan', department: 'Üretim', role: 'Usta', hireDate: new Date('2026-01-01') } as any });
  expect((await a.owner.post(`/api/personnel/${emp.id}/ledger`, { data: { type: 'Maaş', amount: 300, accountId: kasa.id, date: '2026-05-15' } })).ok()).toBe(true);
  await prisma.cek.create({ data: { companyId, customerId: cust.id, borclu: 'Borçlu', islemTarihi: at('2026-05-31T22:00:00'), vadesi: at('2026-08-01T00:00:00'), tutar: 500 } });

  const get = async (who = a.owner, month = '2026-05') => who.get(`/api/accountant?month=${month}`);
  const d = await (await get()).json();
  expect(d.sales.map((s: any) => s.no)).toEqual(['ILK', 'DOVIZ', 'SON']);
  expect(d.sales[2]).toMatchObject({ date: '2026-05-31', base: 100, vat: 20, withheld: 10, total: 110, note: 'Tevkifat 5/10', eStatus: null });
  expect(d.returns.map((r: any) => [r.side, r.no, r.base, r.vat, r.total])).toEqual([['purchase', 'A-2', 50, 10, 60], ['sale', 'IADE', 10, 2, 12]]);
  expect(d.purchases).toHaveLength(1);
  expect(d.purchases[0]).toMatchObject({ eNo: 'GLN1', base: 200, vat: 15, vatRate: null, total: 215 });
  expect(d.money.map((m: any) => [m.direction, m.kind, m.amount, m.currency]).sort()).toEqual([
    ['in', 'Hesaplar arası', 30, 'TRY'], ['in', 'Tahsilat', 10, 'USD'], ['in', 'Tahsilat', 100, 'TRY'],
    ['out', 'Diğer', 7, 'USD'], ['out', 'Hesaplar arası', 30, 'TRY'], ['out', 'Personel: Maaş', 300, 'TRY'],
  ].sort());
  expect(d.expenses).toEqual([{ date: '2026-05-20', category: 'Kira', amount: 80, currency: 'TRY', account: 'Kasa', notes: null }]);
  expect(d.cheques).toHaveLength(1);
  expect(d.hiddenPersonnel).toBe(0);
  for (const bad of ['', '2026-13', '2026-5', 'x']) expect((await get(a.owner, bad)).status(), bad).toBe(400);

  // Muhasebeci: dosyayı alır, maaşı görmez, başka hiçbir uca giremez ve yazamaz
  const muh = await loggedIn(await createUser(companyId, 'muhasebeci', 'VIEWER', ['accountant']));
  const m = await (await get(muh)).json();
  expect(m.hiddenPersonnel).toBe(1);
  expect(JSON.stringify(m)).not.toContain('Çalışan');
  expect(m.sales).toEqual(d.sales);
  for (const url of ['/api/customers', '/api/invoices', '/api/payments', '/api/accounts', '/api/expenses', '/api/personnel', '/api/reports/profit?month=2026-05', '/api/einvoice/incoming', '/api/dashboard']) {
    expect((await muh.get(url)).status(), url).toBe(403);
  }
  expect((await muh.post('/api/invoices', { data: {} })).status()).toBe(403);
  expect((await muh.delete(`/api/invoices/x`)).status()).toBe(403);
  // İzni olmayan görüntüleyici ve başka firma
  const other = await loggedIn(await createUser(companyId, 'muh-yok', 'VIEWER', ['invoices', 'accounts']));
  for (const url of ['/api/accountant?month=2026-05', '/api/accountant/documents?month=2026-05', '/api/accountant/document?dir=in&id=x']) expect((await other.get(url)).status(), url).toBe(403);
  const b = await createCompany('muh-b');
  expect((await (await get(b.owner)).json()).sales).toEqual([]);
});

test('belgeler: ayın giden ve gelen faturaları, dosyaları, irsaliye ve başka firma kapalı', async () => {
  const a = await createCompany('muh-doc'), b = await createCompany('muh-doc-b'), companyId = a.companyId;
  const cust = await prisma.customer.create({ data: { companyId, name: 'Alıcı', currency: 'TRY' } });
  const edoc = async (no: string, date: string, status: string, kind = 'EARSIV') => {
    const i = await prisma.invoice.create({ data: { companyId, customerId: cust.id, invoiceNo: no, date: at(date), currency: 'TRY', total: 10 } });
    return prisma.eDocument.create({ data: { companyId, kind, profile: 'EARSIVFATURA', invoiceId: i.id, uuid: `${companyId}-${no}`, documentNo: no, status } });
  };
  const ok = await edoc('ARS1', '2026-05-31T23:00:00', 'SENT');
  await edoc('ARS2', '2026-05-02T10:00:00', 'CANCELLED');
  const err = await edoc('ARS3', '2026-05-02T10:00:00', 'ERROR');
  await edoc('ARS4', '2026-06-01T00:10:00', 'SENT');
  // Entegratör ayarı yokken de kayıtlı belgeler listelenir
  const before = await (await a.owner.get('/api/accountant/documents?month=2026-05')).json();
  expect(before.error).toBeNull();
  expect(before.docs.map((d: any) => [d.no, d.dir, d.date, d.void])).toEqual([['ARS1', 'out', '2026-05-31', false], ['ARS2', 'out', '2026-05-02', true]]);

  expect((await a.owner.put('/api/settings/einvoice', { data: { integrator: { password: 'deneme', corporateCode: 'TSTFIRMA88' } } })).ok()).toBe(true);
  // Sahte entegratörün faturaları bugüne yakındır; muhasebeci isteyince (salt okunur kullanıcı) o ayın listesi yenilenir
  const muh = await loggedIn(await createUser(companyId, 'muh-doc-u', 'VIEWER', ['accountant']));
  const month = new Date(Date.now() - 2 * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 7);
  const list = await (await muh.get(`/api/accountant/documents?month=${month}`)).json();
  const inc = list.docs.find((d: any) => d.no === 'DNM2026000000101');
  expect(inc).toMatchObject({ dir: 'in', kind: 'EFATURA', amount: 1200, status: 'Alışa kaydedilmedi', void: false });
  // Eşitleme saati değişmez: "Gelen e-Belgeler" ekranı kendi eşitlemesini yapmaya devam eder
  expect((await prisma.eInvoiceSettings.findUniqueOrThrow({ where: { companyId } })).incomingSyncedAt).toBeNull();

  const file = (q: string, who = muh) => who.get(`/api/accountant/document?${q}`);
  const xml = await file(`dir=out&id=${ok.id}&type=xml`);
  expect([xml.status(), xml.headers()['content-type'], (await xml.text()).includes('ARS1')]).toEqual([200, 'application/xml', true]);
  expect((await (await file(`dir=in&id=${inc.id}&type=xml`)).text())).toContain('PU Granül Siyah');
  expect((await (await file(`dir=in&id=${inc.id}&type=pdf`)).body()).subarray(0, 4).toString()).toBe('%PDF');
  expect((await (await file(`dir=out&id=${ok.id}&type=pdf`)).body()).subarray(0, 4).toString()).toBe('%PDF');
  expect((await file(`dir=out&id=${err.id}&type=xml`)).status()).toBe(400);
  const irs = await prisma.incomingDocument.create({ data: { companyId, kind: 'EIRSALIYE', uuid: `irs-${companyId}`, documentNo: 'IRS1', issueDate: new Date() } });
  expect((await file(`dir=in&id=${irs.id}&type=xml`)).status()).toBe(404);
  for (const q of [`dir=out&id=${ok.id}`, `dir=in&id=${inc.id}`, 'dir=in', 'dir=out&id=yok']) expect((await file(q, b.owner)).status(), q).toBe(404);
});
