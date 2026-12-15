// Sevk fişini e-İrsaliye olarak entegratöre gönderir (fiyatsız, elle düğmeyle).
// Akış: eksik kontrolü → alıcı posta kutusu (mükellef değilse entegratör sanal kullanıcıya iletir) → EDocument (QUEUED)
// → sağlayıcı → SENT ya da ERROR. Hata alan belge aynı UUID ve numarayla yeniden denenir.
import { FOREIGN_BUYER_VKN, isTurkey } from '@/lib/countries';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { logAction } from '@/lib/audit-logger';
import { sizesText } from '@/lib/shipment';
import type { DispatchLine } from '@/lib/dispatch';
import { buildDespatchUbl, type DespatchInput } from './despatch-doc';
import { invoiceLocked, LOCKING_STATUSES } from './lock';
import { docPrefix, nextDocNo, seqOf, sequenceFloor, seriesFor, trYear } from './numbering';
import { EInvoiceError, getProvider } from './provider';
import { credentials } from './settings';
import { isPlate, isTckn, normalizePlate } from './validators';
import type { Missing } from './send';
import { isPostalCode, suggestPostalCode } from './postal';

type User = { id: string; companyId: string; name?: string | null };
type Fail = { ok: false; status: number; error: string; missing?: Missing[] };

export const DESPATCH_LOCKED_MESSAGE = 'Bu sevk fişinin e-İrsaliyesi gönderildi; değiştirilemez. Silmek için önce belgeyi GİB portalında silin.';

export async function loadDispatchForSend(companyId: string, dispatchId: string) {
  return prisma.dispatch.findFirst({
    where: { id: dispatchId, companyId },
    include: { customer: true, company: true, edocument: true },
  });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadDispatchForSend>>>;

const blank = (v: unknown) => !(typeof v === 'string' && v.trim());
const linesOf = (d: { lines: unknown }) => (Array.isArray(d.lines) ? d.lines : []) as DispatchLine[];

/** Sevk fişinin e-İrsaliyesi kilitli mi (gönderildi ya da gönderiliyor) */
export function despatchLocked(doc: { status: string } | null | undefined) {
  return !!doc && (LOCKING_STATUSES as readonly string[]).includes(doc.status);
}

/** Gönderim öncesi eksikler (göndermez) */
export function missingDespatchFields(d: Loaded): Missing[] {
  const m: Missing[] = [];
  const c = d.customer, co = d.company;
  const cHref = `/customers/${c.id}`;
  const dHref = `/sevkiyat/${d.id}`;
  if (c.isForeign) {
    // Yurt dışı alıcı: VKN yerine 2222222222; il/ilçe/5 haneli posta kodu yerine şehir ve ülke
    if (isTurkey(c.country)) m.push({ key: 'customer.country', label: 'Yurt dışı müşterinin ülkesi', href: cHref });
    if (blank(c.address)) m.push({ key: 'customer.address', label: 'Müşterinin açık adresi (teslimat adresi)', href: cHref });
    if (blank(c.city)) m.push({ key: 'customer.city', label: 'Müşterinin şehri', href: cHref });
  } else {
  if (!/^\d{10,11}$/.test((c.taxId ?? '').replace(/\s/g, ''))) m.push({ key: 'customer.taxId', label: 'Müşterinin VKN (10 hane) ya da TCKN (11 hane) bilgisi', href: cHref });
  if (blank(c.address)) m.push({ key: 'customer.address', label: 'Müşterinin açık adresi (teslimat adresi)', href: cHref });
  if (blank(c.city)) m.push({ key: 'customer.city', label: 'Müşterinin ili', href: cHref });
  if (blank(c.district)) m.push({ key: 'customer.district', label: 'Müşterinin ilçesi', href: cHref });
  if (!isPostalCode((c.postalCode ?? '').trim())) m.push({ key: 'customer.postalCode', label: 'Müşterinin posta kodu (teslimat adresi, 5 hane)', href: cHref, suggest: suggestPostalCode(c.city) });
  }
  if (!/^\d{10,11}$/.test((co.taxId ?? '').replace(/\s/g, ''))) m.push({ key: 'company.taxId', label: 'Firmanızın VKN / TCKN bilgisi', href: '/settings' });
  if (blank(co.address)) m.push({ key: 'company.address', label: 'Firmanızın açık adresi', href: '/settings' });
  if (blank(co.taxOffice)) m.push({ key: 'company.taxOffice', label: 'Firmanızın vergi dairesi', href: '/settings/efatura?tab=firma' });
  if (blank(co.city)) m.push({ key: 'company.city', label: 'Firmanızın ili', href: '/settings/efatura?tab=firma' });
  if (blank(co.district)) m.push({ key: 'company.district', label: 'Firmanızın ilçesi', href: '/settings/efatura?tab=firma' });
  if (!isPlate(normalizePlate(d.vehiclePlate ?? ''))) m.push({ key: 'dispatch.vehiclePlate', label: 'Araç plakası (ör. 34ABC123)', href: dHref });
  if (blank(d.driverName)) m.push({ key: 'dispatch.driverName', label: 'Şoförün adı soyadı', href: dHref });
  if (!isTckn((d.driverTckn ?? '').replace(/\D/g, ''))) m.push({ key: 'dispatch.driverTckn', label: 'Şoförün TC Kimlik No\'su', href: dHref });
  const lines = linesOf(d);
  if (!lines.length) m.push({ key: 'dispatch.lines', label: 'Fişte en az bir kalem', href: dHref });
  else if (lines.some((l) => !(Number(l.qty) > 0))) m.push({ key: 'dispatch.lines', label: 'Tüm kalemlerin miktarı sıfırdan büyük olmalı', href: dHref });
  if (d.status === 'CANCELLED') m.push({ key: 'dispatch.status', label: 'İptal edilmiş fiş gönderilemez', href: dHref });
  return m;
}

/** UBL girdisi (veritabanından okunan fiş) */
export function despatchInput(d: Loaded, doc: { documentNo: string; uuid: string }, now = new Date()): DespatchInput {
  const c = d.customer, co = d.company;
  const lines = linesOf(d).map((l) => {
    const sz = sizesText(l.sizes as any);
    return {
      name: [l.name, l.color].filter(Boolean).join(' · '),
      code: l.code ?? null,
      quantity: Number(l.qty),
      unit: l.unit ?? 'çift',
      note: sz ? `Numaralar: ${sz}` : null,
    };
  });
  return {
    documentNo: doc.documentNo,
    uuid: doc.uuid,
    issuedAt: now,
    // Fiili sevk: fiş tarihi ileride ise o an, geçmişte ise gönderim anı
    despatchAt: d.date.getTime() > now.getTime() ? d.date : now,
    sender: {
      taxId: (co.taxId ?? '').replace(/\s/g, ''), name: co.name, taxOffice: co.taxOffice, address: co.address,
      city: co.city, district: co.district, postalCode: co.postalCode?.trim() || null, email: co.email, phone: co.phone, website: co.website,
    },
    receiver: {
      taxId: c.isForeign ? FOREIGN_BUYER_VKN : (c.taxId ?? '').replace(/\s/g, ''), name: c.name, taxOffice: c.isForeign ? null : c.taxOffice, address: c.address,
      city: c.city, district: c.district || (c.isForeign ? c.city : null), postalCode: (c.postalCode ?? '').trim(), country: c.country, email: c.email, phone: c.phone,
    },
    plate: normalizePlate(d.vehiclePlate ?? ''),
    trailerPlate: d.trailerPlate ? normalizePlate(d.trailerPlate) : null,
    // Taşıyıcı yalnız kimliği, unvanı, ili ve ilçesi tamsa yazılır (UBL-TR adres zorunlu)
    carrier: d.carrierTaxId && (d.carrierTitle || d.carrier) && d.carrierCity && d.carrierDistrict
      ? { taxId: d.carrierTaxId, name: (d.carrierTitle || d.carrier)!, city: d.carrierCity, district: d.carrierDistrict } : null,
    invoiceRef: d.invoiceRefNo && d.invoiceRefDate ? { no: d.invoiceRefNo, date: d.invoiceRefDate } : null,
    driver: { name: (d.driverName ?? '').trim().toLocaleUpperCase('tr-TR'), tckn: (d.driverTckn ?? '').replace(/\D/g, '') },
    lines,
    notes: [`Sevk fişi ${d.no}`, d.carrier ? `Taşıyan: ${d.carrier}` : '', d.notes ?? ''].filter(Boolean),
  };
}


/** Fişin ek taşıma bilgileri (pencereye) */
export function transportExtras(d: { carrierTaxId: string | null; carrierTitle: string | null; carrierCity: string | null; carrierDistrict: string | null; trailerPlate: string | null; invoiceRefNo: string | null; invoiceRefDate: Date | null }) {
  return {
    carrierTaxId: d.carrierTaxId, carrierTitle: d.carrierTitle, carrierCity: d.carrierCity, carrierDistrict: d.carrierDistrict,
    trailerPlate: d.trailerPlate, invoiceRefNo: d.invoiceRefNo, invoiceRefDate: d.invoiceRefDate,
  };
}

/** Satışın e-Faturası gönderildiyse numarası ve tarihi (pencerede "fatura bilgileri" önerisi) */
export async function invoiceRefFor(invoiceId: string | null) {
  if (!invoiceId) return null;
  const doc = await prisma.eDocument.findUnique({ where: { invoiceId }, select: { documentNo: true, status: true, sentAt: true, invoice: { select: { date: true } } } });
  if (!doc || !(LOCKING_STATUSES as readonly string[]).includes(doc.status)) return null;
  return { no: doc.documentNo, date: doc.invoice?.date ?? doc.sentAt };
}

/** Gönderilen e-İrsaliyedeki yeni plaka ve şoför kayıtlı listelere eklenir (sonraki gönderimde seçilir) */
export async function rememberTransport(companyId: string, plate: string | null, driver: { name: string | null; tckn: string | null }) {
  const s = await prisma.eInvoiceSettings.findUnique({ where: { companyId }, select: { vehiclePlates: true, drivers: true } });
  if (!s) return;
  const plates = s.vehiclePlates ?? [];
  const drivers = (Array.isArray(s.drivers) ? s.drivers : []) as { name: string; tckn: string }[];
  const p = plate ? normalizePlate(plate) : '';
  const tckn = (driver.tckn ?? '').replace(/\D/g, '');
  const name = (driver.name ?? '').trim().toLocaleUpperCase('tr-TR');
  const addPlate = isPlate(p) && !plates.includes(p) && plates.length < 50;
  const addDriver = name && isTckn(tckn) && !drivers.some(x => x.tckn === tckn) && drivers.length < 50;
  if (!addPlate && !addDriver) return;
  await prisma.eInvoiceSettings.update({
    where: { companyId },
    data: {
      ...(addPlate ? { vehiclePlates: [...plates, p] } : {}),
      ...(addDriver ? { drivers: [...drivers, { name, tckn }] as any } : {}),
    },
  });
}

/** Gönderim öncesi özet; entegratöre belge göndermez */
export async function previewDespatch(user: User, dispatchId: string) {
  const d = await loadDispatchForSend(user.companyId, dispatchId);
  if (!d) return null;
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  return {
    configured: process.env.EINVOICE_MOCK === '1' ? !!settings : !!credentials(settings),
    testMode: !!settings?.testMode,
    missing: missingDespatchFields(d),
    edocument: d.edocument,
    // e-İrsaliye penceresi için: fiş bilgileri, kalemler, kayıtlı plaka ve şoförler
    dispatch: {
      id: d.id, no: d.no, status: d.status, invoiceId: d.invoiceId, date: d.date, carrier: d.carrier, vehiclePlate: d.vehiclePlate,
      driverName: d.driverName, driverTckn: d.driverTckn, notes: d.notes, ...transportExtras(d),
    },
    invoiceRef: await invoiceRefFor(d.invoiceId),
    lines: linesOf(d).filter((l) => Number(l.qty) > 0).map((l) => ({ name: [l.code, l.name].filter(Boolean).join(' · '), quantity: Number(l.qty), unit: l.unit ?? 'çift' })),
    plates: settings?.vehiclePlates ?? [],
    drivers: Array.isArray(settings?.drivers) ? settings!.drivers : [],
  };
}

export async function sendDespatchDoc(user: User, dispatchId: string): Promise<{ ok: true; doc: any } | Fail> {
  const d = await loadDispatchForSend(user.companyId, dispatchId);
  if (!d) return { ok: false, status: 404, error: 'Sevk fişi bulunamadı' };
  const existing = d.edocument;
  if (despatchLocked(existing)) return { ok: false, status: 409, error: `Bu fişin e-İrsaliyesi zaten gönderildi (${existing!.documentNo})` };
  const settings = await prisma.eInvoiceSettings.findUnique({ where: { companyId: user.companyId } });
  if (process.env.EINVOICE_MOCK !== '1' && !credentials(settings)) {
    return { ok: false, status: 400, error: 'Entegratör bilgileri girilmemiş: Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri' };
  }
  const missing = missingDespatchFields(d);
  if (missing.length) return { ok: false, status: 422, error: 'e-İrsaliye için eksik bilgiler var', missing };

  const provider = getProvider(settings);
  let alias: string | null;
  try {
    if (d.customer.isForeign) alias = null;
    else {
      const r = await provider.despatchCheckUser((d.customer.taxId ?? '').replace(/\s/g, ''));
      alias = r.isUser ? r.alias ?? null : null;
    }
  } catch (e: any) {
    return { ok: false, status: 502, error: e instanceof EInvoiceError ? `Mükellef sorgusu yapılamadı: ${e.message}` : 'Mükellef sorgusu yapılamadı' };
  }

  // Sıradaki numara entegratördeki ve elle girilen son numaradan geriye gitmez (portaldan kesilen irsaliyeler, G-36)
  const now = new Date();
  const series = seriesFor('EIRSALIYE', settings);
  const year = trYear(now);
  const prefix = docPrefix(series, year);
  const floor = await sequenceFloor(provider, settings, 'EIRSALIYE', prefix);

  // Belge kaydı: hata almış kayıt aynı numarayla yeniden kuyruğa alınır (numarası entegratördeki son numaranın gerisinde
  // kaldıysa yenisini alır); reddedilmiş / silinmiş kayıt geçmişte kalır
  let doc: any;
  try {
    doc = await prisma.$transaction(async (tx) => {
      if (existing?.status === 'ERROR') {
        const n = await tx.eDocument.updateMany({ where: { id: existing.id, status: 'ERROR' }, data: { status: 'QUEUED' } });
        if (!n.count) throw new EInvoiceError('Belge şu an gönderiliyor', 'BUSY');
        const seq = seqOf(existing.documentNo, prefix);
        if (seq > 0 && seq <= floor) {
          return tx.eDocument.update({ where: { id: existing.id }, data: { documentNo: await nextDocNo(tx, user.companyId, series, year, floor) } });
        }
        return tx.eDocument.findUniqueOrThrow({ where: { id: existing.id } });
      }
      if (existing) await tx.eDocument.update({ where: { id: existing.id }, data: { dispatchId: null } });
      const documentNo = await nextDocNo(tx, user.companyId, series, year, floor);
      return tx.eDocument.create({
        data: {
          companyId: user.companyId, kind: 'EIRSALIYE', profile: 'TEMELIRSALIYE', dispatchId: d.id,
          uuid: randomUUID(), documentNo, status: 'QUEUED', createdById: user.id,
        },
      });
    });
  } catch (e: any) {
    if (e instanceof EInvoiceError) return { ok: false, status: 409, error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as any)?.target ?? '');
      return { ok: false, status: 409, error: target.includes('dispatchId') ? 'Bu fiş şu an gönderiliyor' : 'Belge numarası çakıştı; tekrar deneyin' };
    }
    throw e;
  }

  const input = despatchInput(d, doc, now);
  let status = 'SENT', code: string | null = null, message: string | null = null, providerNo: string | null = null;
  try {
    const r = await provider.sendDespatch(buildDespatchUbl(input), alias, input.receiver);
    code = r.code ?? null; message = r.message ?? null; providerNo = r.documentNo ?? null;
  } catch (e: any) {
    status = 'ERROR';
    code = e instanceof EInvoiceError ? e.code ?? null : 'INTERNAL';
    message = e instanceof EInvoiceError ? e.message : 'Beklenmeyen hata';
    if (!(e instanceof EInvoiceError)) console.error('edespatch send', e);
  }
  // Entegratör belgeye kendi numarasını verdiyse o geçerlidir
  const renumber = status === 'SENT' && providerNo && providerNo !== doc.documentNo ? providerNo : null;
  let saved = await prisma.eDocument.update({
    where: { id: doc.id },
    data: { status, providerCode: code, message, attempts: { increment: 1 }, sentAt: status === 'SENT' ? now : undefined },
  });
  if (renumber) saved = await prisma.eDocument.update({ where: { id: doc.id }, data: { documentNo: renumber } }).catch(() => saved);

  // Fiş cariye işlendiyse ve satışın e-Faturası henüz gönderilmediyse satıştaki irsaliye no e-İrsaliye numarası olur
  if (status === 'SENT' && d.invoiceId && !(await invoiceLocked(d.invoiceId))) {
    await prisma.invoice.update({ where: { id: d.invoiceId }, data: { irsaliyeNo: saved.documentNo, sevkTarihi: input.despatchAt } });
  }
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name ?? undefined,
    action: status === 'SENT' ? 'CREATE' : 'ERROR', entity: 'EDocument', entityId: saved.id,
    detail: `e-İrsaliye ${saved.documentNo} (sevk fişi ${d.no}): ${status}${message ? ` - ${message}` : ''}`,
  });
  return { ok: true, doc: saved };
}
