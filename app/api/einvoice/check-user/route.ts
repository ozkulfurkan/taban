export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { EInvoiceError, getProvider } from '@/lib/einvoice/provider';

// Müşterinin VKN/TCKN'si e-Fatura mükellefi mi? Sonuç müşteri kaydına önbelleklenir (fatura türü seçimi için).
export async function POST(req: NextRequest) {
  const session = await getAuthSession() as any;
  const user = session?.user;
  if (!user?.companyId || user.type === 'portal') return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const customer = typeof body?.customerId === 'string'
    ? await prisma.customer.findFirst({ where: { id: body.customerId, companyId: user.companyId }, select: { id: true, taxId: true } })
    : null;
  if (!customer) return NextResponse.json({ error: 'Müşteri bulunamadı' }, { status: 404 });
  const taxId = (customer.taxId ?? '').replace(/\s/g, '');
  if (!/^\d{10,11}$/.test(taxId)) return NextResponse.json({ error: 'Müşterinin VKN (10 hane) veya TCKN (11 hane) bilgisi yok' }, { status: 400 });
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  try {
    const r = await getProvider(s).checkUser(taxId);
    const updated = await prisma.customer.update({
      where: { id: customer.id },
      data: { einvoiceUser: r.isUser, einvoiceAlias: r.alias ?? null, einvoiceCheckedAt: new Date() },
      select: { einvoiceUser: true, einvoiceAlias: true, einvoiceCheckedAt: true },
    });
    return NextResponse.json(updated);
  } catch (e: any) {
    if (!(e instanceof EInvoiceError)) console.error('einvoice check-user', e);
    return NextResponse.json({ error: e instanceof EInvoiceError ? e.message : 'Sorgu yapılamadı' }, { status: 400 });
  }
}
