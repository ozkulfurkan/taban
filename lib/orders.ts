import { prisma } from '@/lib/prisma';
import { sendMailSafe } from '@/lib/mail';
import { orderRecipients, pushToUsers } from '@/lib/push';
import { rejectForeignRefs } from '@/lib/tenant';
import { cleanQuantity, formatQty, isPairUnit, orderUnit } from '@/lib/order-units';
import { esc, itemsTableHtml } from '@/lib/order-email';
import { cleanShore, usesShore, variantText } from '@/lib/shore';
import { companyProfile } from '@/lib/company-profile';
import { hasSizes, isSized, sizeWord, sumSizes } from '@/lib/sizes';
import { cleanSizeDistribution } from '@/lib/fason';
import { documentYear, nextDocumentNumber } from '@/lib/doc-number';

// Satıcı firmada müşteri siparişi (SoleOrder) oluşturur ve üretim emri e-postasını gönderir.
// Portal müşterisi (/api/portal/me/orders) ve bağlı firma (/api/network/links/:id/orders) aynı mantığı kullanır.
export type CreateOrderOptions = {
  companyId: string;
  customerId: string;
  portalCustomerId?: string | null;
  linkId?: string | null;
  buyerUserId?: string | null;
  /** Portal müşterisi yoksa bilgi e-postasının gideceği kişi */
  contact?: { email: string; name?: string | null } | null;
};

type SoleOrderRow = Awaited<ReturnType<typeof prisma.soleOrder.create>>;
export type CreateOrderResult = { order: SoleOrderRow; error?: undefined; status?: undefined } | { error: string; status: number; order?: undefined };

export async function createSoleOrder(opts: CreateOrderOptions, body: any): Promise<CreateOrderResult> {
  const { productId, productCode, sizeDistribution, requestedDeliveryDate, colorPartials } = body;
  let { orderItems } = body;
  // Metin alanları sınırlı (e-posta, çıktı ve kayıtlar şişmesin)
  const color = cleanText(body.color, 200);
  const material = cleanText(body.material, 100);
  const notes = cleanText(body.notes, 1000);
  const partials = cleanColorPartials(colorPartials);
  if ('error' in partials) return { error: partials.error, status: 400 };
  const termin = cleanRequestedDate(requestedDeliveryDate);
  if ('error' in termin) return { error: termin.error, status: 400 };
  const foreign = await rejectForeignRefs(opts.companyId, {
    product: [productId, ...(Array.isArray(orderItems) ? orderItems.map((i: any) => i?.productId) : [])],
  });
  if (foreign) return { error: ((await foreign.json().catch(() => ({}))) as any).error ?? 'Geçersiz kayıt', status: foreign.status };

  // Numaralı çift dışındaki ürün (kg, metre, bedenli gömlek…) tek ürün olarak gelirse kalem gibi doğrulansın (paket yolu)
  if (!(Array.isArray(orderItems) && orderItems.length)) {
    const p = typeof productId === 'string' && productId
      ? await prisma.product.findFirst({ where: { id: productId, companyId: opts.companyId }, select: { unit: true, sized: true } })
      : null;
    // Birden çok parçanın rengi kalemde tek metinde durur: "Gövde: Beyaz, Yaka: Mavi"
    const itemColor = (partials.value?.length ?? 0) > 1 ? partials.value!.map(x => [x.name, x.color].filter(Boolean).join(': ')).join(', ') : body.color;
    const noQty = body.quantity === undefined || body.quantity === null || body.quantity === '';
    if (p && (!isPairUnit(p.unit) || !isSized(p))) {
      if (!isSized(p) && noQty && !(isPairUnit(p.unit) && hasSizes(sizeDistribution))) return { error: `Bu ürün ${orderUnit(p.unit)} ile sipariş edilir; miktar girin`, status: 400 };
      orderItems = [{ productId, quantity: body.quantity, sizeDistribution, color: itemColor, shoreLevel: body.shoreLevel, shoreValue: body.shoreValue }];
    } else if (!p && !productId && typeof productCode === 'string' && productCode.trim() && !isPairUnit(await sellerUnit(opts.companyId))) {
      // Katalogda olmayan ürün: çiftle çalışmayan satıcıda satıcının varsayılan birimiyle
      orderItems = [{ productCode, quantity: body.quantity, sizeDistribution, color: itemColor }];
    }
  }

  // --- Package order (multi-item) ---
  const isPackage = Array.isArray(orderItems) && orderItems.length > 0;

  let finalSizeDist: Record<string, number>;
  let finalTotalQty: number;
  let finalProductId: string | null;
  let finalProductCode: string | null;
  let finalUnit: string | null = null;
  let finalItems: any[] | undefined;

  if (isPackage) {
    const normalized = await normalizeOrderItems(opts.companyId, orderItems);
    if ('error' in normalized) return { error: normalized.error, status: 400 };
    finalItems = normalized.items;
    finalUnit = normalized.unit;
    // Beden dağılımı yalnızca çift birimli siparişte anlamlı
    finalSizeDist = {};
    finalTotalQty = 0;
    for (const item of finalItems) {
      finalTotalQty += item.totalQuantity;
      for (const [sz, qty] of Object.entries(item.sizeDistribution as Record<string, number>)) {
        finalSizeDist[sz] = (finalSizeDist[sz] || 0) + qty;
      }
    }
    finalTotalQty = Math.round(finalTotalQty * 1000) / 1000;
    finalProductId = finalItems[0]?.productId || null;
    finalProductCode = finalItems[0]?.productCode || null;
  } else {
    // Beden adetleri pozitif tam sayı; boş/0 olanlar atlanır
    const dist = cleanSizeDistribution(sizeDistribution);
    if ('error' in dist) return { error: dist.error === 'Numara dağılımı gerekli' ? 'Beden dağılımı gerekli' : dist.error, status: 400 };
    finalSizeDist = dist.sizes;
    finalTotalQty = dist.total;
    finalProductId = productId || null;
    finalProductCode = productCode || null;
  }

  const now = new Date();

  // Mükerrer gönderim: aynı müşteriden 60 sn içinde aynı içerikli sipariş. Denetim, numara ve kayıt tek işlemde ve
  // müşteri başına kilitle yapılır: aynı anda gelen iki istek (çift dokunma, iki sekme, ağ tekrarı) ikinci kaydı açamaz.
  const sig = (o: any) => JSON.stringify([o.productId ?? null, o.sizeDistribution ?? {}, o.orderItems ?? null, o.totalQuantity]);
  const mine = sig({ productId: finalProductId, sizeDistribution: finalSizeDist, orderItems: isPackage ? finalItems : null, totalQuantity: finalTotalQty });
  const created = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`order:${opts.companyId}:${opts.customerId}`}))`;
    const recent = await tx.soleOrder.findMany({
      where: {
        companyId: opts.companyId, customerId: opts.customerId, createdAt: { gte: new Date(Date.now() - 60_000) },
        ...(opts.portalCustomerId ? { portalCustomerId: opts.portalCustomerId } : {}), ...(opts.linkId ? { linkId: opts.linkId } : {}),
      },
      select: { productId: true, sizeDistribution: true, orderItems: true, totalQuantity: true },
    });
    if (recent.some(o => sig(o) === mine)) return null;

    // Sipariş numarası firmanın sıralı numarasından (çakışmaz)
    const orderNo = await nextDocumentNumber('order', opts.companyId, `SIP-${documentYear()}-`, { db: tx });

    return tx.soleOrder.create({
      data: {
        companyId: opts.companyId,
        customerId: opts.customerId,
        portalCustomerId: opts.portalCustomerId ?? null,
        linkId: opts.linkId ?? null,
        buyerUserId: opts.buyerUserId ?? null,
        orderNo,
        productId: finalProductId,
        productCode: finalProductCode,
        color: isPackage ? null : color,
        material: isPackage ? null : material,
        sizeDistribution: finalSizeDist,
        totalQuantity: finalTotalQty,
        unit: finalUnit,
        requestedDeliveryDate: termin.date,
        notes,
        colorPartials: isPackage ? null : (partials.value as any),
        orderItems: isPackage ? finalItems : undefined,
        status: 'ORDER_RECEIVED',
        statusHistory: {
          create: { status: 'ORDER_RECEIVED', note: 'Sipariş oluşturuldu' },
        },
      },
    });
  });
  if (!created) return { error: 'Bu sipariş az önce gönderildi. Siparişlerim listesini kontrol edin.', status: 409 };
  const order = created;
  const orderNo = order.orderNo;

  // Bildirim: firma yöneticilerine üretim emri, siparişi verene bilgi (portal müşterisi ya da bağlı firma kullanıcısı)
  const [portalCustomer, customer, product, adminUsers] = await Promise.all([
    opts.portalCustomerId
      ? prisma.portalCustomer.findUnique({ where: { id: opts.portalCustomerId }, select: { email: true, name: true } })
      : Promise.resolve(opts.contact ?? null),
    prisma.customer.findUnique({ where: { id: opts.customerId }, select: { name: true } }),
    productId ? prisma.product.findUnique({ where: { id: productId }, select: { name: true, code: true } }) : Promise.resolve(null),
    prisma.user.findMany({
      where: { companyId: opts.companyId, role: { in: ['ADMIN', 'COMPANY_OWNER'] } },
      select: { email: true },
    }),
  ]);

  const adminEmails = adminUsers.map(u => u.email).filter(Boolean);

  // Build size distribution table rows
  const sizeEntries = Object.entries(finalSizeDist).filter(([, qty]) => qty > 0);
  const sizeHeaderCells = sizeEntries.map(([sz]) => `<th style="padding:6px 12px;border:1px solid #E7E1D9;background:#FAF8F5;font-weight:600;color:#5E554C;">${esc(sz)}</th>`).join('');
  const sizeValueCells = sizeEntries.map(([, qty]) => `<td style="padding:6px 12px;border:1px solid #E7E1D9;text-align:center;font-weight:500;">${qty}</td>`).join('');

  const productionHtml = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:sans-serif;color:#342E28;max-width:680px;margin:0 auto;padding:24px;">
  <div style="border-bottom:2px solid #342E28;padding-bottom:16px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:flex-start;">
    <div>
      <p style="font-size:11px;color:#776D62;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Üretim Emri</p>
      <h1 style="font-size:24px;font-weight:700;margin:0;">${esc(orderNo)}</h1>
    </div>
    <div style="text-align:right;font-size:12px;color:#776D62;">
      <p style="margin:0;">Tarih: ${now.toLocaleDateString('tr-TR')}</p>
      ${requestedDeliveryDate ? `<p style="margin:4px 0 0;"><strong style="color:#342E28;">İstenen Termin: ${new Date(requestedDeliveryDate).toLocaleDateString('tr-TR')}</strong></p>` : ''}
    </div>
  </div>

  <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
    <tr>
      <td style="padding:8px 16px 8px 0;vertical-align:top;width:50%;">
        <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Müşteri</p>
        <p style="font-size:15px;font-weight:600;margin:0;">${esc(customer?.name ?? '—')}</p>
        ${portalCustomer ? `<p style="font-size:12px;color:#776D62;margin:2px 0 0;">${esc(portalCustomer.email)}</p>` : ''}
      </td>
      <td style="padding:8px 0 8px 16px;vertical-align:top;width:50%;">
        <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Toplam</p>
        <p style="font-size:15px;font-weight:600;margin:0;">${esc(formatQty(finalTotalQty, finalUnit))}</p>
        ${finalItems ? `<p style="font-size:12px;color:#776D62;margin:2px 0 0;">${finalItems.length} kalem</p>` : ''}
      </td>
    </tr>
  </table>

  ${finalItems ? itemsTableHtml(finalItems) : `
  <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
    <tr>
      <td style="padding:8px 16px 8px 0;vertical-align:top;width:50%;">
        <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Ürün</p>
        <p style="font-size:15px;font-weight:600;margin:0;">${esc(productCode || product?.code || '—')}</p>
        ${product?.name ? `<p style="font-size:12px;color:#776D62;margin:2px 0 0;">${esc(product.name)}</p>` : ''}
      </td>
      <td style="padding:8px 0 8px 16px;vertical-align:top;width:50%;">
        <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Renk / Malzeme</p>
        <p style="font-size:15px;font-weight:600;margin:0;">${esc(color || '—')} · ${esc(material || '—')}</p>
      </td>
    </tr>
  </table>
  <div style="margin-bottom:20px;">
    <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 8px;">Beden Dağılımı</p>
    <table style="border-collapse:collapse;width:100%;">
      <thead><tr>
        ${sizeHeaderCells}
        <th style="padding:6px 12px;border:1px solid #E7E1D9;background:#F5E4E7;color:#561524;font-weight:700;">Toplam</th>
      </tr></thead>
      <tbody><tr>
        ${sizeValueCells}
        <td style="padding:6px 12px;border:1px solid #E7E1D9;text-align:center;font-weight:700;color:#561524;background:#F5E4E7;">${esc(formatQty(finalTotalQty, finalUnit))}</td>
      </tr></tbody>
    </table>
  </div>`}

  ${notes ? `<div style="background:#FAF8F5;border-radius:8px;padding:12px 16px;margin-bottom:20px;">
    <p style="font-size:11px;color:#A89E92;text-transform:uppercase;letter-spacing:1px;margin:0 0 4px;">Notlar</p>
    <p style="margin:0;color:#5E554C;">${esc(notes)}</p>
  </div>` : ''}

  <div style="border-top:1px solid #E7E1D9;padding-top:16px;display:flex;gap:40px;">
    ${['Hazırlayan', 'Kontrol Eden', 'Onaylayan'].map(l => `
    <div style="flex:1;text-align:center;">
      <div style="border-bottom:1px solid #A89E92;height:40px;margin-bottom:4px;"></div>
      <p style="font-size:11px;color:#A89E92;margin:0;">${l}</p>
    </div>`).join('')}
  </div>
</body>
</html>`;

  // Send production sheet to company admins, CC portal customer
  if (adminEmails.length > 0) {
    await sendMailSafe({
      to: adminEmails,
      cc: portalCustomer?.email,
      subject: `Yeni Sipariş: ${orderNo} — ${customer?.name ?? ''}`,
      html: productionHtml,
      text: `Yeni sipariş alındı: ${orderNo}\nMüşteri: ${customer?.name}\n${finalItems
        ? finalItems.map(i => `- ${[i.productCode, i.productName].filter(Boolean).join(' ')}${variantText(i) ? ` (${variantText(i)})` : ''}: ${formatQty(i.totalQuantity, i.unit)}`).join('\n')
        : `Model: ${productCode || product?.code || '—'}\nRenk: ${color || '—'}`}\nToplam: ${formatQty(finalTotalQty, finalUnit)}`,
    });
  } else if (portalCustomer) {
    // Fallback: confirmation only to portal customer
    await sendMailSafe({
      to: portalCustomer.email,
      subject: `Siparişiniz alındı: ${orderNo}`,
      html: `<p>Merhaba ${portalCustomer.name ?? portalCustomer.email},</p><p><strong>${orderNo}</strong> numaralı siparişiniz alındı. Toplam: <strong>${formatQty(finalTotalQty, finalUnit)}</strong></p>`,
      text: `Siparişiniz alındı: ${orderNo}, Toplam: ${formatQty(finalTotalQty, finalUnit)}`,
    });
  }

  // Anlık bildirim: siparişleri görebilen firma kullanıcılarına (portal ya da bağlı SoleCost firmasından gelen sipariş).
  // Sunucusuz ortamda yanıt dönünce iş kesilebileceği için beklenir; hata siparişi etkilemez.
  await pushToUsers(await orderRecipients(opts.companyId).catch(() => []), {
    title: opts.linkId ? 'Yeni sipariş (SoleCost ağı)' : 'Yeni portal siparişi',
    body: `${customer?.name ?? 'Müşteri'} · ${orderNo} · ${formatQty(finalTotalQty, finalUnit)}`,
    url: `/siparis/gelen/${order.id}`,
  });

  return { order };
}

type ItemProduct = { id: string; code: string | null; name: string; unit: string; sized: boolean | null };

const sellerProfile = async (companyId: string) =>
  companyProfile((await prisma.company.findUnique({ where: { id: companyId }, select: { companyType: true } }))?.companyType);

/** Katalogda olmayan kalemin birimi: taban üreticisi ve hammaddecide bugünkü gibi çift, diğerlerinde firmanın varsayılanı */
async function sellerUnit(companyId: string) {
  const p = await sellerProfile(companyId);
  return p.productOptions ? p.defaultUnit : 'çift';
}

/**
 * Paket sipariş kalemlerini ürün birimine göre doğrular ve sunucuda yeniden kurar:
 * - bedenli ürün (çiftte varsayılan): beden adetleri pozitif tam sayı, toplam bedenlerden hesaplanır
 * - bedensiz ürün (kg, metre, adet...): tek miktar, birimin ondalık kuralına göre; shore yalnız taban ve hammaddecide
 * Ürün adı, kodu ve birimi veritabanından alınır. Bir siparişte tek birim olur.
 */
export async function normalizeOrderItems(companyId: string, raw: any[]):
  Promise<{ items: any[]; unit: string | null } | { error: string }> {
  const ids = raw.map(i => i?.productId).filter((x): x is string => typeof x === 'string');
  const products = new Map<string, ItemProduct>(
    (await prisma.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, code: true, name: true, unit: true, sized: true } }))
      .map(p => [p.id, p]),
  );

  const profile = await sellerProfile(companyId);
  const freeUnit = profile.productOptions ? profile.defaultUnit : 'çift';

  const items: any[] = [];
  for (const i of raw) {
    const p = typeof i?.productId === 'string' ? products.get(i.productId) : undefined;
    const unit = p ? orderUnit(p.unit) : freeUnit;
    // Katalogda olmayan kalemde beden yazıldıysa bedenli sayılır
    const sized = p ? isSized(p) : isPairUnit(unit) || hasSizes(i?.sizeDistribution);
    const color = typeof i?.color === 'string' ? i.color.trim().slice(0, 200) : '';
    const base = {
      productId: p?.id ?? null,
      productCode: p ? (p.code ?? '') : String(i?.productCode ?? '').slice(0, 100),
      productName: p ? p.name : String(i?.productName ?? '').slice(0, 200),
      unit,
      color,
    };
    if (sized) {
      const sizeDistribution: Record<string, number> = {};
      for (const [size, qty] of Object.entries(i?.sizeDistribution && typeof i.sizeDistribution === 'object' ? i.sizeDistribution : {})) {
        const n = Math.floor(Number(qty));
        if (Number.isFinite(n) && n > 0) sizeDistribution[String(size).slice(0, 10)] = n;
      }
      const totalQuantity = Object.values(sizeDistribution).reduce((a, b) => a + b, 0);
      if (!totalQuantity) return { error: `${base.productName || 'Kalem'}: ${isPairUnit(unit) ? 'en az 1 çift girin' : `${sizeWord(unit)} adetlerini girin`}` };
      items.push({ ...base, sizeDistribution, totalQuantity });
    } else {
      const quantity = cleanQuantity(i?.quantity ?? i?.totalQuantity ?? (sumSizes(i?.sizeDistribution) || undefined), unit);
      if (quantity === null) return { error: `${base.productName || base.productCode || 'Kalem'}: geçerli bir miktar (${unit}) girin` };
      if (!usesShore(unit, profile.type)) {
        items.push({ ...base, sizeDistribution: {}, quantity, totalQuantity: quantity });
        continue;
      }
      // Hammaddede renk yok; shore seviyesi (Yumuşak/Standart/Sert) ve değeri (varsayılan 65, ±2)
      const shore = cleanShore(i?.shoreLevel, i?.shoreValue);
      if ('error' in shore) return { error: `${base.productName}: ${shore.error}` };
      items.push({ ...base, color: '', ...shore, sizeDistribution: {}, quantity, totalQuantity: quantity });
    }
  }
  const units = Array.from(new Set(items.map(i => i.unit)));
  if (units.length > 1) return { error: `Farklı birimdeki ürünler (${units.join(', ')}) ayrı siparişlerde verilmeli` };
  return { items, unit: units[0] === 'çift' ? null : units[0] };
}


const cleanText = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

/** Parça renkleri: en fazla 20 satır [{ name, color }] */
export function cleanColorPartials(v: unknown): { value: Array<{ name: string; color: string }> | null } | { error: string } {
  if (v === undefined || v === null || v === '') return { value: null };
  if (!Array.isArray(v) || v.length > 20) return { error: 'Parça renkleri geçersiz' };
  const out: Array<{ name: string; color: string }> = [];
  for (const p of v) {
    if (!p || typeof p !== 'object') return { error: 'Parça renkleri geçersiz' };
    const name = cleanText((p as any).name, 100); const color = cleanText((p as any).color, 100);
    if (name || color) out.push({ name: name ?? '', color: color ?? '' });
  }
  return { value: out.length ? out : null };
}

/** İstenen termin: geçerli tarih ve bugünden önce değil (Türkiye günü) */
export function cleanRequestedDate(v: unknown): { date: Date | null } | { error: string } {
  if (v === undefined || v === null || v === '') return { date: null };
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return { error: 'Geçersiz termin tarihi' };
  const trDay = (x: Date) => x.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  if (trDay(d) < trDay(new Date())) return { error: 'İstenen termin bugünden önce olamaz' };
  return { date: d };
}
