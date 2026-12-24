import { test, expect } from '@playwright/test';

// Cari ödemeler ve Makbuzlar sayfası: çek satırında vade; "İade et" çek iade makbuzu keser ve çeki siler (Borç Fişi yok);
// cari detayında makbuz kartı yok, "Makbuzlar" butonu makbuz sayfasını açar; makbuz silinince çek geri gelir ve
// makbuzu bekleyenlere düşer, satırdan makbuz kesilir; "Tüm makbuzlar" yalnız o cariyi listeler; tarih süzgeci; geri dönüş.
test('müşteri: çek iadesi, Makbuzlar sayfası, sil, bekleyenden makbuz kes, tarih süzgeci, geri', async ({ page }) => {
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
  // B'ye de iade makbuzu kes (A'nın listesinde görünmemeli)
  const cb = (await (await page.request.get(`/api/cek?customerId=${b}&all=true`)).json()).cekler[0];
  expect((await page.request.post('/api/cek/bulk', { data: { action: 'return', ids: [cb.id], date: '2026-12-02', note: `b ${RUN}` } })).ok()).toBeTruthy();

  await page.goto(`/customers/${a}`);
  await expect(page.getByTestId('party-receipts')).toHaveCount(0);
  const row = page.getByTestId('party-movements').getByTestId('cek-row').first();
  await expect(row.getByTestId('cek-vade')).toHaveText('Vade: 15.03.2027');
  await row.hover();
  await row.getByTestId('cek-return').click();
  await page.getByRole('button', { name: /İade et ve makbuz yazdır/ }).click();
  // Çek tahsilatlardan kalkar, Borç Fişi yazılmaz
  await expect(page.getByTestId('party-movements').getByTestId('cek-row')).toHaveCount(0);
  await expect(page.getByTestId('party-movements')).not.toContainText('Borç Fişi');

  // Makbuzlar butonu → makbuz sayfası
  await page.getByTestId('party-more').click();
  await page.getByTestId('receipt-open').click();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}/odemeler$`));
  await expect(page.getByRole('heading', { name: 'Makbuzlar', level: 1 })).toBeVisible();
  await expect(page.getByTestId('party-receipt-row')).toHaveCount(1);
  await expect(page.getByTestId('party-receipt-row')).toContainText('Çek iade');

  // Tüm makbuzlar: yalnız bu müşteri; geri dönüş
  await page.getByTestId('party-receipts-all').click();
  await expect(page).toHaveURL(new RegExp(`/makbuzlar\\?customerId=${a}`));
  await expect(page.getByTestId('party-filter')).toContainText(`Çekli ${RUN}`);
  await expect(page.locator('main')).not.toContainText(`Diğer ${RUN}`);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/customers/${a}/odemeler$`));

  // Makbuzu sil → çek geri gelir ve makbuzu bekleyenlere düşer
  await page.getByTestId('party-receipt-row').getByTestId('receipt-delete').click();
  await page.getByTestId('receipt-delete-confirm').click();
  await expect(page.getByTestId('party-receipt-row')).toHaveCount(0);
  await expect(page.getByTestId('party-movements').getByTestId('cek-row')).toHaveCount(1);
  const pending = page.getByTestId('receipt-pending').getByTestId('pending-row');
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText(`A${RUN}`);

  // Bekleyenden makbuz kes: kayıt seçili gelir
  await pending.getByTestId('pending-issue').click();
  await page.getByRole('button', { name: /Kes ve yazdır/ }).click();
  await expect(page.getByTestId('party-receipt-row')).toContainText('Tahsilat');
  await expect(page.getByTestId('receipt-pending').getByTestId('pending-row')).toHaveCount(0);

  // Tarih süzgeci: makbuz tarihinden sonrası boş
  await page.getByLabel('Başlangıç').fill('2099-01-01');
  await expect(page.getByTestId('party-receipt-row')).toHaveCount(0);
  await expect(page.getByTestId('party-movements').getByTestId('cek-row')).toHaveCount(0);

  // Geri dönüş butonu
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
  // Ödemenin tediye makbuzu bekleniyor
  await expect(page.getByTestId('receipt-pending').getByTestId('pending-row')).toHaveCount(1);
  await page.getByRole('link', { name: /Tedarikçi sayfasına dön/ }).click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${s.id}$`));
  await expect(page.getByTestId('party-receipts')).toHaveCount(0);
  await page.getByTestId('party-more').click();
  await page.getByTestId('receipt-open').click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${s.id}/odemeler$`));
});
