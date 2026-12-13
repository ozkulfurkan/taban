import { test, expect } from '@playwright/test';
import { prisma, RUN, createCompany, cleanup } from './helpers';

// B-1: başlarken adımlarının durumu; firma ayrımı (başka firmanın kaydı sayılmaz).
test.afterAll(async () => { await cleanup(); });

test('yeni firmada hiçbir adım tamamlanmamış; kayıt eklendikçe işaretlenir', async () => {
  const A = await createCompany('onb-a');
  const B = await createCompany('onb-b');
  await prisma.company.update({ where: { id: A.companyId }, data: { usdToTry: 1, phone: null, address: null, taxId: null } });
  let s = (await (await A.owner.get('/api/onboarding')).json()).steps;
  expect(s).toEqual({ company: false, customer: false, material: false, product: false, invoice: false });
  await prisma.customer.create({ data: { companyId: B.companyId, name: `B ${RUN}` } }); // başka firma sayılmaz
  await prisma.customer.create({ data: { companyId: A.companyId, name: `A ${RUN}` } });
  await prisma.company.update({ where: { id: A.companyId }, data: { usdToTry: 42.3, phone: '0212 000 00 00' } });
  s = (await (await A.owner.get('/api/onboarding')).json()).steps;
  expect(s).toMatchObject({ company: true, customer: true, material: false });
});
