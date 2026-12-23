import { test, expect, Page } from '@playwright/test';

// Satış, iade ve alış ekranları (yeni ve düzenleme) aynı ortak belge ekranını kullanır.

const RUN0 = Date.now().toString(36);
let n = 0;

async function fixtures(page: Page) {
  const RUN = `${RUN0}${n++}`;
  const post = async (url: string, data: any) => {
    const r = await page.request.post(url, { data });
    expect(r.ok(), `${url} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const customer = await post('/api/customers', { name: `Belge Müşteri ${RUN}`, currency: 'USD' });
  const supplier = await post('/api/suppliers', { name: `Belge Tedarikçi ${RUN}`, currency: 'USD' });
  const product = await post('/api/products', { name: `Belge Taban ${RUN}`, code: `BT${RUN}`, unitPrice: 5, currency: 'USD', stock: 100 });
  const material = await post('/api/materials', { name: `Belge Kauçuk ${RUN}`, pricePerKg: 2, currency: 'USD' });
  return { customer, supplier, product, material, RUN };
}

async function expectSameLayout(page: Page) {
  await expect(page.getByRole('region', { name: 'Kalemler' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Serbest satır yaz' })).toBeVisible();
  await expect(page.getByText('Genel Toplam').last()).toBeVisible();
  await expect(page.getByRole('link', { name: /(Müşteri|Tedarikçi): .* sayfasına dön/ })).toBeVisible();
}

async function addFromSearch(page: Page, text: string, qty: string) {
  // Cari (USD) yüklenmeden seçilen kalemde fiyat eşleşmez ve ayrıntı penceresi açılır; önce para birimi gelsin
  await expect(page.getByText('USD', { exact: true }).first()).toBeVisible();
  await page.getByRole('textbox', { name: /arayın/ }).fill(text);
  const before = await page.locator('[data-testid^="line-qty-"]').count();
  await page.getByRole('listbox').getByRole('option').first().click();
  // Fiyatı bilinen kalem doğrudan satıra eklenir (B-7); miktar satırda girilir
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByTestId(`line-qty-${before}`).fill(qty);
}

test('satış, iade ve alış aynı ekran düzenini kullanır', async ({ page }) => {
  const f = await fixtures(page);
  for (const url of [`/invoices/new?customerId=${f.customer.id}`, `/invoices/return?customerId=${f.customer.id}`, `/purchases/new?supplierId=${f.supplier.id}`]) {
    await page.goto(url);
    await expectSameLayout(page);
  }
});

test('satış kaydı ve düzenleme aynı ekranda', async ({ page }) => {
  const f = await fixtures(page);
  const RUN = f.RUN;
  await page.goto(`/invoices/new?customerId=${f.customer.id}`);
  await addFromSearch(page, `BT${RUN}`, '3');
  await page.getByRole('button', { name: /^Diğer bilgiler/ }).click();
  await page.getByLabel('İrsaliye No').fill('IRS-UI');
  // Yeni fatura firmanın KDV oranıyla açılır (test raporu H-3); bu test tutarları KDV'siz karşılaştırır
  await expect(page.locator('#doc-vat')).not.toHaveValue('');
  await page.locator('#doc-vat').selectOption('0');
  await page.getByRole('button', { name: 'Satışı Kaydet' }).click();
  // Ürünün parça bilgisi yok ama stok yeterli: onay penceresi çıkmaz
  await expect(page).toHaveURL(/\/invoices\/(?!new)[^/]+$/);

  const list = await (await page.request.get(`/api/invoices?customerId=${f.customer.id}`)).json();
  expect(list).toHaveLength(1);
  expect(list[0].total).toBe(15);

  await page.goto(`/invoices/${list[0].id}`);
  await expect(page.getByText('IRS-UI')).toBeVisible();
  await page.getByTestId('invoice-more').click();
  await page.getByTestId('invoice-edit').click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${list[0].id}/edit`));
  await expectSameLayout(page);
  await page.getByTestId('line-qty-0').fill('4');
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet' }).click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${list[0].id}$`));
  const inv = await (await page.request.get(`/api/invoices/${list[0].id}`)).json();
  expect(inv.total).toBe(20);
  expect(inv.irsaliyeNo).toBe('IRS-UI');
});

test('alış tedarikçi sayfasından aynı ekranla açılır, kaydedilir ve düzenlenir', async ({ page }) => {
  const f = await fixtures(page);
  const RUN = f.RUN;
  await page.goto(`/suppliers/${f.supplier.id}`);
  await page.getByRole('link', { name: /Yeni Alış|New Purchase/ }).click();
  await expect(page).toHaveURL(/\/purchases\/new\?supplierId=/);
  await addFromSearch(page, `Belge Kauçuk ${RUN}`, '10');
  // Alışta da KDV seçilir, firmanın oranıyla açılır (test raporu H-7); bu test KDV'siz tutar karşılaştırır
  await expect(page.locator('#doc-vat')).toBeVisible();
  await page.locator('#doc-vat').selectOption('0');
  await page.getByRole('button', { name: 'Alışı Kaydet' }).click();
  await expect(page).toHaveURL(/\/purchases\/(?!new)[^/]+$/);

  const purchases = await (await page.request.get('/api/purchases')).json();
  const purchase = (purchases.items ?? purchases).find((p: any) => p.supplierId === f.supplier.id);
  expect(purchase.total).toBe(20);
  const mat = await (await page.request.get(`/api/materials/${f.material.id}`)).json();
  expect(mat.stock).toBe(10);

  await page.goto(`/purchases/${purchase.id}`);
  await page.getByTestId('purchase-more').click();
  await page.getByTestId('purchase-edit').click();
  await expectSameLayout(page);
  await addFromSearch(page, `BT${RUN}`, '2');
  await page.getByRole('button', { name: 'Değişiklikleri Kaydet' }).click();
  await expect(page).toHaveURL(new RegExp(`/purchases/${purchase.id}$`));
  const after = await (await page.request.get(`/api/purchases/${purchase.id}`)).json();
  expect(after.total).toBe(30); // 10 kg × 2 + 2 × 5
  expect(after.purchaseMaterials).toHaveLength(2);
});

test('tedarikçi sayfasından iade: aynı ekran, stok düşer, listede İade rozeti', async ({ page }) => {
  const f = await fixtures(page);
  const RUN = f.RUN;
  await page.request.post('/api/purchases', { data: { supplierId: f.supplier.id, items: [{ materialId: f.material.id, qty: 10, unitPrice: 2 }] } });

  await page.goto(`/suppliers/${f.supplier.id}`);
  await page.getByTestId('party-more').click();
  await page.getByTestId('party-return').click();
  await expect(page).toHaveURL(new RegExp(`/purchases/return\\?supplierId=${f.supplier.id}`));
  await expectSameLayout(page);
  await addFromSearch(page, `Belge Kauçuk ${RUN}`, '4');
  await page.locator('#doc-vat').selectOption('0'); // KDV'siz karşılaştırma (alış KDV'siz kaydedildi)
  await page.getByRole('button', { name: 'İadeyi Kaydet' }).click();
  await expect(page).toHaveURL(/\/purchases\/(?!return)[^/?]+$/);

  const mat = await (await page.request.get(`/api/materials/${f.material.id}`)).json();
  expect(mat.stock).toBe(6);
  const sup = await (await page.request.get(`/api/suppliers/${f.supplier.id}`)).json();
  expect(sup.balance).toBe(12); // 20 alış − 8 iade
  await page.goto(`/suppliers/${f.supplier.id}`);
  await expect(page.getByText('İade', { exact: true }).first()).toBeVisible();
});
