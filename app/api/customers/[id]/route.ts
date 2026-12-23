import { contactError } from '@/lib/contact-validate';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { logAction, getIp } from '@/lib/audit-logger';
import { customerBalance, parseRiskLimit, PENDING_CEK_DURUM, round2 } from '@/lib/money';
import { partyInputError } from '@/lib/party-input';
import { countryName } from '@/lib/countries';

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const [customer, cekler] = await Promise.all([
    prisma.customer.findFirst({
      where: { id: params.id, companyId: user.companyId },
      include: {
        invoices: {
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          include: {
            items: { include: { product: { select: { code: true } } } },
            createdBy: { select: { name: true } },
          },
        },
        payments: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], select: { amount: true, method: true, notes: true, id: true, date: true, currency: true, accountId: true, originalAmount: true, originalCurrency: true, exchangeRate: true, invoiceId: true, purchaseId: true } },
      },
    }),
    prisma.cek.findMany({
      where: { customerId: params.id, companyId: user.companyId, islem: 'Müşteriden Alınan Çek Kaydı' },
      orderBy: { islemTarihi: 'desc' },
    }),
  ]);
  if (!customer) return NextResponse.json({ error: 'Kayıt bulunamadı.' }, { status: 404 });

  const salesInvoices = customer.invoices.filter((inv: any) => !inv.isReturn);
  const returnInvoices = customer.invoices.filter((inv: any) => inv.isReturn);

  const { totalInvoiced, totalPaid, totalCek, balance } = customerBalance(customer.invoices as any, customer.payments as any, cekler as any);
  const pendingCheques = round2(cekler.filter(c => (PENDING_CEK_DURUM as readonly string[]).includes(c.durum as string)).reduce((s, c) => s + (c.customerAmount ?? c.tutar), 0));

  return NextResponse.json({
    ...customer,
    invoices: salesInvoices,
    returns: returnInvoices,
    totalInvoiced,
    totalPaid,
    totalCek,
    balance,
    // Risk: bakiye + tahsil edilmemiş çekler (portföyde / bankada)
    pendingCheques,
    risk: round2(balance + pendingCheques),
    // Mobil cari ekranı Ödemeler sekmesinde müşteriden alınan çekleri de listeler
    cekler: cekler.map(c => ({
      id: c.id, islemTarihi: c.islemTarihi, vadesi: c.vadesi, tutar: c.tutar, currency: c.currency,
      customerAmount: c.customerAmount, customerCurrency: c.customerCurrency,
      seriNo: c.seriNo, bankasi: c.bankasi, borclu: c.borclu, durum: c.durum, aciklama: c.aciklama,
    })),
  });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  const body = await req.json();
  const inputError = partyInputError(body, { requireName: false });
  if (inputError) return NextResponse.json({ error: inputError }, { status: 400 });
  const riskLimit = parseRiskLimit(body.riskLimit);
  if (body.riskLimit !== undefined && riskLimit === undefined) return NextResponse.json({ error: 'Risk limiti geçersiz' }, { status: 400 });
  try {
    // currency değiştirilmesine izin verme — oluşturulurken belirlenir, sonradan değişmez
    const contactErr = contactError(body);
    if (contactErr) return NextResponse.json({ error: contactErr }, { status: 400 });
    const customer = await prisma.customer.updateMany({
      where: { id: params.id, companyId: user.companyId },
      data: {
        name: body.name,
        taxId: typeof body.taxId === 'string' && body.taxId.trim() ? (body.isForeign === true ? body.taxId.trim() : body.taxId.replace(/\s/g, '')) : null,
        taxOffice: body.taxOffice || null,
        email: body.email || null,
        phone: body.phone || null,
        address: body.address || null,
        ...(body.city !== undefined ? { city: typeof body.city === 'string' && body.city.trim() ? body.city.trim().slice(0, 60) : null } : {}),
        ...(body.district !== undefined ? { district: typeof body.district === 'string' && body.district.trim() ? body.district.trim().slice(0, 60) : null } : {}),
        ...(body.postalCode !== undefined ? { postalCode: typeof body.postalCode === 'string' && body.postalCode.trim() ? (body.isForeign === true ? body.postalCode.trim() : body.postalCode.replace(/\s/g, '')) : null } : {}),
        ...(body.isForeign !== undefined ? { isForeign: body.isForeign === true, country: body.isForeign === true ? countryName(body.country) : 'Türkiye' } : {}),
        ...(body.isForeign === true ? { taxOffice: null } : {}),
        notes: body.notes || null,
        ...(body.riskLimit !== undefined ? { riskLimit } : {}),
      },
    });
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'UPDATE',
      entity: 'Customer',
      entityId: params.id,
      detail: `Müşteri güncellendi — ${body.name}`,
      ip: getIp(req),
    });
    return NextResponse.json(customer);
  } catch (err: any) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'ERROR',
      entity: 'Customer',
      entityId: params.id,
      detail: `Müşteri güncellenemedi: ${err?.message ?? 'Bilinmeyen hata'}`,
      meta: { input: { name: body.name } },
      ip: getIp(req),
    });
    return NextResponse.json({ error: 'Müşteri güncellenemedi' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const user = session.user as any;

  try {
    const customer = await prisma.customer.findFirst({
      where: { id: params.id, companyId: user.companyId },
      select: { name: true },
    });
    if (!customer) return NextResponse.json({ error: 'Müşteri bulunamadı' }, { status: 404 });

    await (prisma as any).customer.updateMany({
      where: { id: params.id, companyId: user.companyId },
      data: { status: 1 },
    });
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'DELETE',
      entity: 'Customer',
      entityId: params.id,
      detail: `Müşteri silindi (soft) — ${customer.name}`,
      ip: getIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    await logAction({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: 'ERROR',
      entity: 'Customer',
      entityId: params.id,
      detail: `Müşteri silinemedi: ${err?.message ?? 'Bilinmeyen hata'}`,
      ip: getIp(req),
    });
    return NextResponse.json({ error: 'Müşteri silinemedi' }, { status: 500 });
  }
}
