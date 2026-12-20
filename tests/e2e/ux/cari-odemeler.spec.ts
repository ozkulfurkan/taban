import { test, expect } from '@playwright/test';

// Cari ödemeler: çek satırında vade; "İade et" çek iade makbuzu keser; "Tüm makbuzlar" yalnız o cariyi listeler;
// "Tümünü gör" sayfası tüm hareketleri ve makbuzları gösterir, geri dönüş cari detayına gider.
test('müşteri: çek vadesi, iade makbuzu, cariye özel makbuz listesi, tümünü gör ve geri', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const mk = async (name: string) => (await (await page.request.post('/api/customers', { data: { name, currency: 'TRY' } })).json()).id as string;
  const a = await mk(`Çekli ${RUN}`);
  const b = await mk(`Diğer ${RUN}`);
  for (const [id, no] of [[a, `A${RUN}`], [b, `B${RUN}`]]) {
    const r = await page.request.post('/api/cek', { data: {
      lineNo: no, customerId: id, borclu: 'Test', cekSahibi: 'Keşideci', islem: 'Müşteriden Alınan Çek Kaydı',
      islemTarihi: '2026-12-01', vadesi: '2027-03-15', tutar: 1250, currency: 'TRY', seriNo: no,
    } });
    expect(r.ok()).toBeTruthy();
  }
  // B'ye de iade makbuzu kes (listede görünmemeli)
  const cb = (await (await page.request.get(`/api/cek?customerId=${b}&all=true`)).json()).cekler[0];
  expect((await page.request.post('/api/cek/bulk', { data: { action: 'return', ids: [cb.id], date: '2026-12-02', note: `b ${RUN}` } })).ok()).toBeTruthy();

  await page.goto(`/customers/${a}`);
  const row = page.getByTestId('party-movements').getByTestId('cek-row').first();
  await expect(row.getByTestId('cek-vade')).toHaveText('Vade: 15.03.2027');
  await row.hover();
  await row.getByTestId('cek-return').click();
  await page.getByRole('button', { name: /İade et ve makbuz yazdır/ }).click();
  await expect(page.getByTestId('party-receipt-row').first()).toContainText('Çek iade');
  await expect(page.getByTestId('party-movements')).toContainText('Borç Fişi');

  // Tüm makbuzlar: yalnız bu müşteri
  await page.getByTestId('party-receipts-all').click();
  await expect(page).toHaveURL(new RegExp(`/makbuzlar\\?customerId=${a}`));
  await expect(page.getByTestId('party-filter')).toContainText(`Çekli ${RUN}`);
  await expect(page.locator('main')).not.toContainText(`Diğer ${RUN}`);
  await page.getByTestId('back-to-party').click();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}$`));

  // Tümünü gör → tam liste + makbuzlar; tarayıcı geri ve dönüş butonu cari detayına gider
  await page.getByTestId('movements-all').click();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}/odemeler$`));
  await expect(page.getByTestId('party-receipts')).toContainText('Çek iade');
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}$`));
  await page.getByTestId('movements-all').click();
  await page.getByRole('link', { name: /Müşteri sayfasına dön/ }).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}$`));
});

test('tedarikçi: alımlar ve ödemeler için tümünü gör, geri dönüş', async ({ page }) => {
  const RUN = Date.now().toString(36);
  const s = await (await page.request.post('/api/suppliers', { data: { name: `Tdr ${RUN}`, currency: 'TRY' } })).json();
  expect((await page.request.post('/api/payments', { data: { supplierId: s.id, amount: 100, currency: 'TRY', method: 'Çek', date: '2026-12-03', notes: 'Çek No: K1 | Vade: 20.04.2027' } })).ok()).toBeTruthy();
  await page.goto(`/suppliers/${s.id}`);
  await expect(page.getByTestId('party-movements').getByTestId('cek-vade')).toHaveText('Vade: 20.04.2027');
  await page.getByTestId('movements-all').click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${s.id}/odemeler$`));
  await expect(page.getByTestId('party-movements')).toContainText('100,00');
  await page.getByRole('link', { name: /Tedarikçi sayfasına dön/ }).click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${s.id}$`));
});
