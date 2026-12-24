import { fasonUnit } from '@/lib/fason-unit';
import { compareSizes, sizeWord } from '@/lib/sizes';
import { partNeed, partUnit } from '@/lib/material-needs';
import { NextRequest, NextResponse } from 'next/server';
import { esc } from '@/lib/order-email';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { partMaterialIds, withPartMaterials } from '@/lib/fason';
import { prisma } from '@/lib/prisma';
import { sendMail } from '@/lib/mail';

export async function POST(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;
  if (user.role === 'VIEWER') return NextResponse.json({ error: 'Bu işlem için yetkiniz yok.' }, { status: 403 });

  const order = await prisma.subcontractorOrder.findFirst({
    where: { id: params.id, companyId: user.companyId },
    include: {
      subcontractor: true,
      product: {
        include: {
          parts: {
            include: {
              material: { select: { id: true, name: true, unit: true } },
            },
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
    },
  });

  if (!order) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });
  if (!order.subcontractor.email) {
    return NextResponse.json({ error: 'Fasoncunun e-posta adresi yok' }, { status: 400 });
  }

  const unit = fasonUnit(order.product, user.companyType);
  const word = sizeWord(unit) === 'beden' ? 'Beden' : 'Numara';
  const sizeRows = Object.entries(order.sizeDistribution as Record<string, number>)
    .filter(([, qty]) => qty > 0)
    .sort(([a], [b]) => compareSizes(a, b))
    .map(([size, qty]) => `<tr><td style="padding:4px 12px;border:1px solid #E7E1D9;">${esc(size)}</td><td style="padding:4px 12px;border:1px solid #E7E1D9;text-align:right;">${esc(qty)} ${esc(unit)}</td></tr>`)
    .join('');

  const chosen = await prisma.material.findMany({ where: { id: { in: partMaterialIds(order.partMaterials) }, companyId: user.companyId }, select: { id: true, name: true, unit: true } });
  const bomRows = order.product && withPartMaterials(order.product.parts, order.partMaterials, chosen).map(part => {
    const kgRequired = partNeed(part, order.totalPairs);
    return `<tr>
      <td style="padding:4px 12px;border:1px solid #E7E1D9;">${esc(part.name)}</td>
      <td style="padding:4px 12px;border:1px solid #E7E1D9;">${esc(part.material?.name ?? '—')}</td>
      <td style="padding:4px 12px;border:1px solid #E7E1D9;text-align:right;">${kgRequired.toFixed(3)} ${esc(partUnit(part, part.material))}</td>
    </tr>`;
  }).join('') || '';

  const dueDateStr = order.dueDate
    ? new Date(order.dueDate).toLocaleDateString('tr-TR')
    : 'Belirtilmedi';

  const baseUrl = process.env.NEXTAUTH_URL ?? 'http://localhost:3000';

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#6B1A2C;padding:20px 24px;">
        <h2 style="color:#fff;margin:0;">Fason Sipariş Bildirimi</h2>
        <p style="color:#F6EDE4;margin:4px 0 0;">Sipariş No: <strong>${esc(order.orderNo)}</strong></p>
      </div>
      <div style="padding:24px;background:#fff;">
        <p>Sayın <strong>${esc(order.subcontractor.name)}</strong>,</p>
        <p>Aşağıdaki fason siparişi sisteminize tanımlanmıştır.</p>
        <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
          <tr><td style="padding:6px 12px;background:#FAF8F5;font-weight:600;">Sipariş No</td><td style="padding:6px 12px;">${esc(order.orderNo)}</td></tr>
          <tr><td style="padding:6px 12px;background:#FAF8F5;font-weight:600;">Ürün</td><td style="padding:6px 12px;">${esc(order.product?.name ?? '—')} ${order.product?.code ? `(${esc(order.product.code)})` : ''}</td></tr>
          <tr><td style="padding:6px 12px;background:#FAF8F5;font-weight:600;">Toplam Adet</td><td style="padding:6px 12px;">${order.totalPairs.toLocaleString('tr-TR')} ${esc(unit)}</td></tr>
          <tr><td style="padding:6px 12px;background:#FAF8F5;font-weight:600;">Termin</td><td style="padding:6px 12px;">${dueDateStr}</td></tr>
        </table>
        ${sizeRows ? `<h3 style="color:#374151;border-bottom:1px solid #e5e7eb;padding-bottom:8px;">${word} Dağılımı</h3>
        <table style="border-collapse:collapse;margin-bottom:16px;">
          <thead><tr><th style="padding:6px 12px;background:#F3EFEA;border:1px solid #E7E1D9;text-align:left;">${word}</th><th style="padding:6px 12px;background:#F3EFEA;border:1px solid #E7E1D9;">Adet</th></tr></thead>
          <tbody>${sizeRows}</tbody>
        </table>` : ''}
        ${bomRows ? `
        <h3 style="color:#374151;border-bottom:1px solid #e5e7eb;padding-bottom:8px;">Gerekli Hammaddeler (BOM)</h3>
        <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
          <thead><tr>
            <th style="padding:6px 12px;background:#F3EFEA;border:1px solid #E7E1D9;text-align:left;">Parça</th>
            <th style="padding:6px 12px;background:#F3EFEA;border:1px solid #E7E1D9;text-align:left;">Hammadde</th>
            <th style="padding:6px 12px;background:#F3EFEA;border:1px solid #E7E1D9;">Gereken</th>
          </tr></thead>
          <tbody>${bomRows}</tbody>
        </table>
        ` : ''}
        ${order.notes ? `<p style="background:#fef9c3;padding:12px;border-radius:6px;"><strong>Not:</strong> ${esc(order.notes)}</p>` : ''}
        <p style="margin-top:24px;">
          <a href="${baseUrl}/portal/fason/orders/${encodeURIComponent(order.id)}" style="background:#6B1A2C;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;">Siparişi Portal'da Görüntüle</a>
        </p>
      </div>
    </div>
  `;

  try {
    await sendMail({
      to: order.subcontractor.email,
      subject: `Fason Sipariş — ${order.orderNo} | ${order.product?.name ?? ''} | Termin: ${dueDateStr}`,
      html,
    });
  } catch (e) {
    console.error('fason e-posta gönderilemedi:', e);
    return NextResponse.json({ error: 'E-posta gönderilemedi. E-posta ayarlarını kontrol edip tekrar deneyin.' }, { status: 502 });
  }

  await prisma.subcontractorOrder.update({
    where: { id: params.id },
    data: { emailSentAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
