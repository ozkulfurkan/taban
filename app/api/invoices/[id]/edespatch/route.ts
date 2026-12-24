export const dynamic = 'force-dynamic';

// G-37: satış ekranından e-İrsaliye. GET: modal için özet (bağlı fiş, e-İrsaliye, eksik müşteri/firma bilgileri,
// kayıtlı plaka ve şoförler). POST: eksik bilgileri kaydeder, satıştan sevk fişi açar ve e-İrsaliye olarak gönderir.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthSession } from '@/lib/helpers';
import { hasFullAccess } from '@/lib/access';
import { dispatchFromInvoice } from '@/lib/dispatch';
import { invoiceRefFor, loadDispatchForSend, missingDespatchFields, rememberTransport, sendDespatchDoc } from '@/lib/einvoice/despatch-send';
import { invoiceLocked } from '@/lib/einvoice/lock';
import { saveMissingFields } from '@/lib/einvoice/missing-save';
import { credentials } from '@/lib/einvoice/settings';

async function staff() {
  const session = await getAuthSession() as any;
  const user = session?.user;
  return user?.companyId && user.type !== 'portal' ? user : null;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  const inv = await prisma.invoice.findFirst({
    where: { id: params.id, companyId: user.companyId },
    select: {
      id: true, isReturn: true, irsaliyeNo: true, customerId: true,
      items: { select: { description: true, quantity: true, unit: true, product: { select: { code: true } } } },
      customer: true, company: true,
      dispatch: { select: { id: true, no: true, fromInvoice: true, carrier: true, carrierTaxId: true, carrierTitle: true, carrierCity: true, carrierDistrict: true, vehiclePlate: true, trailerPlate: true, driverName: true, driverTckn: true, invoiceRefNo: true, invoiceRefDate: true, edocument: { select: { id: true, documentNo: true, status: true, message: true, sentAt: true, uuid: true } } } },
    },
  });
  if (!inv) return NextResponse.json({ error: 'Satış bulunamadı' }, { status: 404 });
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  // Müşteri ve firma eksikleri: fişten bağımsız alanlar (taşıma bilgileri modalda girilir)
  const probe = { id: inv.dispatch?.id ?? '', status: 'POSTED', lines: [{ qty: 1 }], vehiclePlate: '34A1', driverName: 'x', driverTckn: '10000000146', customer: inv.customer, company: inv.company } as any;
  const missing = missingDespatchFields(probe).filter(m => m.key.startsWith('customer.') || m.key.startsWith('company.'));
  return NextResponse.json({
    configured: process.env.EINVOICE_MOCK === '1' ? !!settings : !!credentials(settings),
    testMode: !!settings?.testMode,
    canSend: hasFullAccess(user),
    isReturn: inv.isReturn,
    // Satışın e-Faturası gönderildiyse irsaliye faturaya bağlanamaz (yine de kesilebilir)
    invoiceLocked: await invoiceLocked(inv.id),
    irsaliyeNo: inv.irsaliyeNo,
    dispatch: inv.dispatch,
    // Satışın e-Faturası gönderildiyse irsaliyeye fatura bilgisi olarak önerilir
    invoiceRef: await invoiceRefFor(inv.id),
    missing,
    lines: inv.items.filter(i => i.quantity > 0).map(i => ({ name: [i.product?.code, i.description].filter(Boolean).join(' · '), quantity: i.quantity, unit: i.unit ?? 'çift' })),
    plates: settings?.vehiclePlates ?? [],
    drivers: Array.isArray(settings?.drivers) ? settings!.drivers : [],
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await staff();
  if (!user) return NextResponse.json({ error: 'Oturumunuz sona ermiş. Yeniden giriş yapın.' }, { status: 401 });
  if (!hasFullAccess(user)) return NextResponse.json({ error: 'e-İrsaliyeyi yalnız firma yöneticisi gönderebilir' }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Geçersiz istek' }, { status: 400 });
  const inv = await prisma.invoice.findFirst({ where: { id: params.id, companyId: user.companyId }, select: { id: true, customerId: true, isReturn: true } });
  if (!inv) return NextResponse.json({ error: 'Satış bulunamadı' }, { status: 404 });
  if (inv.isReturn) return NextResponse.json({ error: 'İade faturası için e-İrsaliye kesilmez' }, { status: 400 });

  const saved = await saveMissingFields(user.companyId, inv.customerId, { customer: body.customer, company: body.company });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });

  // Eksik varsa fiş açılmadan bildirilir (müşteri/firma bilgileri ve taşıma bilgileri modalda tamamlanır)
  const t = body.transport ?? {};
  const fresh = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id }, select: { customer: true, company: true } });
  const probe = {
    id: '', status: 'POSTED', lines: [{ qty: 1 }], customer: fresh.customer, company: fresh.company,
    vehiclePlate: typeof t.vehiclePlate === 'string' ? t.vehiclePlate : '', driverName: typeof t.driverName === 'string' ? t.driverName : '',
    driverTckn: typeof t.driverTckn === 'string' ? t.driverTckn : '',
  } as any;
  const missing = missingDespatchFields(probe).filter(m => m.key !== 'dispatch.lines' && m.key !== 'dispatch.status');
  if (missing.length) return NextResponse.json({ error: 'e-İrsaliye için eksik bilgiler var', missing }, { status: 422 });

  const d = await dispatchFromInvoice(user, inv.id, t);
  if (!d.ok) return NextResponse.json({ error: d.error, code: d.code, dispatchId: (d as any).dispatchId }, { status: d.status });

  const r = await sendDespatchDoc(user, d.dispatch.id);
  if (!r.ok) {
    // Eksik taşıma bilgisi (plaka, şoför) modalda; müşteri/firma eksikleri modalda doldurulur
    const loaded = r.status === 422 ? await loadDispatchForSend(user.companyId, d.dispatch.id) : null;
    return NextResponse.json({ error: r.error, missing: loaded ? missingDespatchFields(loaded) : r.missing, dispatchId: d.dispatch.id }, { status: r.status });
  }
  if (r.doc.status !== 'ERROR') await rememberTransport(user.companyId, t.vehiclePlate ?? null, { name: t.driverName ?? null, tckn: t.driverTckn ?? null }).catch(() => {});
  return NextResponse.json({ ...r.doc, dispatchId: d.dispatch.id, dispatchNo: d.dispatch.no }, { status: r.doc.status === 'ERROR' ? 502 : 200 });
}
