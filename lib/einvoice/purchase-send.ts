// Tedarikçiye iade e-belgeleri: iade faturası (e-Fatura / e-Arşiv, tip IADE, alıcı tedarikçi) ve e-İrsaliye (alıcı
// tedarikçi). Akış satıştakiyle aynıdır: eksik kontrolü → EDocument (QUEUED) → sağlayıcı → SENT ya da ERROR; hata alan
// belge aynı UUID ve numarayla yeniden denenir. Gönderilmiş belgesi olan iade değiştirilemez ve silinemez.
import { shownLine } from '@/lib/pack';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { logAction } from '@/lib/audit-logger';
import { rateOn } from '@/lib/exchange-rates';
import { purchaseLineUnit } from '@/lib/material-units';
import { transportData, type Transport } from '@/lib/dispatch';
import { buildDespatchUbl, type DespatchInput } from './despatch-doc';
import type { DocInput } from './invoice-doc';
import { LOCKING_STATUSES } from './lock';
import { docPrefix, nextDocNo, seqOf, sequenceFloor, seriesFor, trYear } from './numbering';
import { isPostalCode, suggestPostalCode } from './postal';
import { EInvoiceError, getProvider, type DocKind } from './provider';
import { credentials } from './settings';
import { parseRef, type Missing } from './send';
import { isPlate, isTckn, normalizePlate } from './validators';

type User = { id: string; companyId: string; name?: string | null };
type Fail = { ok: false; status: number; error: string; missing?: Missing[] };

export const PURCHASE_LOCKED_MESSAGE = 'Bu iadenin e-belgesi gönderildi; değiştirilemez ve silinemez. Silmek için önce belgeyi GİB portalında silin.';

const CHECK_TTL = 30 * 24 * 3600_000;
const blank = (v: unknown) => !(typeof v === 'string' && v.trim());
const locking = (doc: { status: string } | null | undefined) => !!doc && (LOCKING_STATUSES as readonly string[]).includes(doc.status);

/** İadenin gönderilmiş (ya da gönderilmekte olan) e-belgesi var mı */
export async function purchaseLocked(purchaseId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const n = await db.eDocument.count({
    where: { OR: [{ purchaseId }, { purchaseDespatchId: purchaseId }], status: { in: [...LOCKING_STATUSES] } },
  });
  return n > 0;
}

export async function loadPurchaseForSend(companyId: string, purchaseId: string) {
  return prisma.purchase.findFirst({
    where: { id: purchaseId, companyId },
    include: {
      supplier: true, company: true, edocument: true, edespatch: true,
      purchaseMaterials: {
        orderBy: { createdAt: 'asc' },
        include: { material: { select: { name: true, unit: true } }, product: { select: { name: true, code: true, unit: true } } },
      },
    },
  });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadPurchaseForSend>>>;
type Party = { id: string; taxId: string | null; taxOffice: string | null; address: string | null; city: string | null; district: string | null; postalCode: string | null };
type Company = { taxId: string | null; taxOffice: string | null; address: string | null; city: string | null; district: string | null };

/** Tedarikçi (alıcı) eksikleri. Fatura: VKN'de vergi dairesi; e-İrsaliye: teslimat adresi posta kodu. */
export function supplierMissing(s: Party, doc: 'invoice' | 'despatch'): Missing[] {
  const m: Missing[] = [];
  const href = `/suppliers/${s.id}`;
  const taxId = (s.taxId ?? '').replace(/\s/g, '');
  if (!/^\d{10,11}$/.test(taxId)) m.push({ key: 'supplier.taxId', label: 'Tedarikçinin VKN (10 hane) ya da TCKN (11 hane) bilgisi', href });
  if (doc === 'invoice' && /^\d{10}$/.test(taxId) && blank(s.taxOffice)) m.push({ key: 'supplier.taxOffice', label: 'Tedarikçinin vergi dairesi', href });
  if (blank(s.address)) m.push({ key: 'supplier.address', label: doc === 'despatch' ? 'Tedarikçinin açık adresi (teslimat adresi)' : 'Tedarikçinin açık adresi', href });
  if (blank(s.city)) m.push({ key: 'supplier.city', label: 'Tedarikçinin ili', href });
  if (blank(s.district)) m.push({ key: 'supplier.district', label: 'Tedarikçinin ilçesi', href });
  if (doc === 'despatch' && !isPostalCode((s.postalCode ?? '').trim())) m.push({ key: 'supplier.postalCode', label: 'Tedarikçinin posta kodu (teslimat adresi, 5 hane)', href, suggest: suggestPostalCode(s.city) });
  return m;
}

function companyMissing(co: Company): Missing[] {
  const m: Missing[] = [];
  if (!/^\d{10,11}$/.test((co.taxId ?? '').replace(/\s/g, ''))) m.push({ key: 'company.taxId', label: 'Firmanızın VKN / TCKN bilgisi', href: '/settings' });
  if (blank(co.address)) m.push({ key: 'company.address', label: 'Firmanızın açık adresi', href: '/settings' });
  if (blank(co.taxOffice)) m.push({ key: 'company.taxOffice', label: 'Firmanızın vergi dairesi', href: '/settings/efatura?tab=firma' });
  if (blank(co.city)) m.push({ key: 'company.city', label: 'Firmanızın ili', href: '/settings/efatura?tab=firma' });
  if (blank(co.district)) m.push({ key: 'company.district', label: 'Firmanızın ilçesi', href: '/settings/efatura?tab=firma' });
  return m;
}

function commonMissing(p: Loaded): Missing[] {
  const m: Missing[] = [];
  const href = `/purchases/${p.id}/edit`;
  if (!p.isReturn) m.push({ key: 'purchase.isReturn', label: 'e-Belge yalnız tedarikçiye iade için kesilir', href: `/purchases/${p.id}` });
  if (!p.purchaseMaterials.length) m.push({ key: 'purchase.items', label: 'İadede en az bir kalem', href });
  else if (p.purchaseMaterials.some(pm => !(pm.kgAmount > 0))) m.push({ key: 'purchase.items', label: 'Tüm kalemlerin miktarı sıfırdan büyük olmalı', href });
  return m;
}

/** İade faturası eksikleri (göndermez) */
export function missingReturnInvoice(p: Loaded, ref?: { documentNo?: string | null; date?: Date | null } | null): Missing[] {
  const m = [...supplierMissing(p.supplier, 'invoice'), ...companyMissing(p.company), ...commonMissing(p)];
  const href = `/purchases/${p.id}/edit`;
  if (!(p.vatRate > 0)) m.push({ key: 'purchase.vatRate', label: 'İade faturasında KDV oranı olmalı: iadeyi düzenleyip KDV oranını seçin', href });
  if (p.date.getTime() > Date.now() + 24 * 3600_000) m.push({ key: 'purchase.date', label: 'İade tarihi ileri bir tarih olamaz', href });
  if (ref !== undefined && (!ref?.documentNo || !ref?.date)) m.push({ key: 'ref', label: 'İade edilen faturanın numarası ve tarihi', href: `/purchases/${p.id}` });
  return m;
}

/** e-İrsaliye eksikleri; taşıma bilgileri (plaka, şoför) verilirse onlar da denetlenir */
export function missingReturnDespatch(p: Loaded, t?: { vehiclePlate: string | null; driverName: string | null; driverTckn: string | null }): Missing[] {
  const m = [...supplierMissing(p.supplier, 'despatch'), ...companyMissing(p.company), ...commonMissing(p)];
  if (t) {
    const href = `/purchases/${p.id}`;
    if (!isPlate(normalizePlate(t.vehiclePlate ?? ''))) m.push({ key: 'dispatch.vehiclePlate', label: 'Araç plakası (ör. 34ABC123)', href });
    if (blank(t.driverName)) m.push({ key: 'dispatch.driverName', label: 'Şoförün adı soyadı', href });
    if (!isTckn((t.driverTckn ?? '').replace(/\D/g, ''))) m.push({ key: 'dispatch.driverTckn', label: 'Şoförün TC Kimlik No\'su', href });
  }
  return m;
}

/** Tedarikçi e-Fatura mükellefi mi (30 günlük önbellek; eskiyse entegratöre sorulur) */
async function resolveKind(p: Loaded, settings: any): Promise<{ kind: DocKind; alias: string | null }> {
  const s = p.supplier;
  const fresh = s.einvoiceCheckedAt && Date.now() - s.einvoiceCheckedAt.getTime() < CHECK_TTL && s.einvoiceUser !== null;
  let isUser = !!s.einvoiceUser, alias = s.einvoiceAlias;
  if (!fresh) {
    const r = await getProvider(settings).checkUser((s.taxId ?? '').replace(/\s/g, ''));
    isUser = r.isUser; alias = r.alias ?? null;
    await prisma.supplier.update({ where: { id: s.id }, data: { einvoiceUser: isUser, einvoiceAlias: alias, einvoiceCheckedAt: new Date() } });
  }
  return isUser ? { kind: 'EFATURA', alias } : { kind: 'EARSIV', alias: null };
}

const sender = (co: Loaded['company']) => ({
  taxId: (co.taxId ?? '').replace(/\s/g, ''), name: co.name, taxOffice: co.taxOffice, address: co.address,
  city: co.city, district: co.district, postalCode: co.postalCode?.trim() || null, email: co.email, phone: co.phone, website: co.website,
});
const receiver = (s: Loaded['supplier']) => ({
  taxId: (s.taxId ?? '').replace(/\s/g, ''), name: s.name, taxOffice: s.taxOffice, address: s.address,
  city: s.city, district: s.district, postalCode: (s.postalCode ?? '').trim() || null, email: s.email, phone: s.phone,
});
const lineName = (pm: Loaded['purchaseMaterials'][number]) => pm.product?.name ?? pm.material?.name ?? 'Kalem';

/** İade faturasının XML girdisi */
export async function returnInvoiceInput(p: Loaded, settings: any, doc: { kind: DocKind; documentNo: string; uuid: string; alias: string | null; refDocumentNo: string | null; refDate: Date | null }): Promise<DocInput> {
  let exchangeRate: number | null = null;
  if (p.currency !== 'TRY') {
    exchangeRate = await rateOn(p.currency, p.date.toISOString().slice(0, 10)).catch(() => null);
    if (!exchangeRate) exchangeRate = p.currency === 'EUR' ? p.company.eurToTry : p.company.usdToTry;
  }
  const notes = [settings?.invoiceFooterText ?? '', (settings?.showSaleNote ?? true) ? p.notes ?? '' : ''].filter(Boolean);
  const showCode = settings?.showProductCode ?? true;
  return {
    documentNo: doc.documentNo, uuid: doc.uuid, kind: doc.kind as DocInput['kind'], isReturn: true, issuedAt: p.date,
    currency: p.currency, exchangeRate, vatRate: p.vatRate, alias: doc.alias, scenario: 'TEMEL', type: 'SATIS',
    sender: sender(p.company), receiver: receiver(p.supplier),
    lines: p.purchaseMaterials.map(pm => shownLine({
      name: lineName(pm), code: showCode ? pm.product?.code ?? null : null,
      quantity: pm.kgAmount, unit: purchaseLineUnit(pm), unitPrice: pm.pricePerKg ?? 0, entered: pm.entered,
    })),
    notes,
    ref: doc.refDocumentNo && doc.refDate ? { documentNo: doc.refDocumentNo, date: doc.refDate } : null,
    despatch: locking(p.edespatch) ? { no: p.edespatch!.documentNo, date: p.edespatch!.sentAt ?? p.date } : null,
  };
}

async function loadSettings(companyId: string) {
  return prisma.eInvoiceSettings.findUnique({ where: { companyId } });
}
const isConfigured = (settings: any) => (process.env.EINVOICE_MOCK === '1' ? !!settings : !!credentials(settings));
const NOT_CONFIGURED = 'Entegratör bilgileri girilmemiş: Ayarlar → E-Fatura Ayarları → Entegratör Bilgileri';

/** İade faturası penceresi özeti (satıştaki GET /api/invoices/[id]/einvoice ile aynı biçim) */
export async function previewReturnInvoice(user: User, purchaseId: string) {
  const p = await loadPurchaseForSend(user.companyId, purchaseId);
  if (!p) return null;
  const settings = await loadSettings(user.companyId);
  const s = p.supplier;
  return {
    configured: isConfigured(settings),
    kind: (s.einvoiceUser === true ? 'EFATURA' : s.einvoiceUser === false ? 'EARSIV' : null) as DocKind | null,
    checkedAt: s.einvoiceCheckedAt,
    missing: missingReturnInvoice(p),
    needsRef: true,
    edocument: p.edocument,
    testMode: !!settings?.testMode,
    irsaliyeNo: locking(p.edespatch) ? p.edespatch!.documentNo : null,
    warnNoDespatch: false,
  };
}

export async function sendReturnInvoice(user: User, purchaseId: string, body: any): Promise<{ ok: true; doc: any } | Fail> {
  const p = await loadPurchaseForSend(user.companyId, purchaseId);
  if (!p) return { ok: false, status: 404, error: 'İade bulunamadı' };
  const existing = p.edocument;
  if (locking(existing)) return { ok: false, status: 409, error: `Bu iadenin faturası zaten gönderildi (${existing!.documentNo})` };
  const settings = await loadSettings(user.companyId);
  if (!isConfigured(settings)) return { ok: false, status: 400, error: NOT_CONFIGURED };
  const bodyRef = parseRef(body);
  const ref = { documentNo: bodyRef.documentNo ?? existing?.refDocumentNo ?? null, date: bodyRef.date ?? existing?.refDate ?? null };
  const missing = missingReturnInvoice(p, ref);
  if (missing.length) return { ok: false, status: 422, error: 'e-Belge için eksik bilgiler var', missing };

  let kind: DocKind, alias: string | null;
  try {
    if (existing?.status === 'ERROR') {
      kind = existing.kind as DocKind;
      alias = kind === 'EFATURA' ? (await resolveKind(p, settings)).alias ?? p.supplier.einvoiceAlias : null;
    } else {
      ({ kind, alias } = await resolveKind(p, settings));
    }
  } catch (e: any) {
    return { ok: false, status: 502, error: e instanceof EInvoiceError ? `Mükellef sorgusu yapılamadı: ${e.message}` : 'Mükellef sorgusu yapılamadı' };
  }

  const series = seriesFor(kind, settings);
  const year = trYear(p.date);
  const prefix = docPrefix(series, year);
  const floor = await sequenceFloor(getProvider(settings), settings, kind, prefix);

  let doc: any;
  try {
    doc = await prisma.$transaction(async (tx) => {
      if (existing?.status === 'ERROR') {
        const n = await tx.eDocument.updateMany({ where: { id: existing.id, status: 'ERROR' }, data: { status: 'QUEUED', refDocumentNo: ref.documentNo, refDate: ref.date } });
        if (!n.count) throw new EInvoiceError('Belge şu an gönderiliyor', 'BUSY');
        const seq = existing.kind === kind ? seqOf(existing.documentNo, prefix) : 0;
        if (seq > 0 && seq <= floor) {
          return tx.eDocument.update({ where: { id: existing.id }, data: { documentNo: await nextDocNo(tx, user.companyId, series, year, floor) } });
        }
        return tx.eDocument.findUniqueOrThrow({ where: { id: existing.id } });
      }
      if (existing) await tx.eDocument.update({ where: { id: existing.id }, data: { purchaseId: null } });
      return tx.eDocument.create({
        data: {
          companyId: user.companyId, kind, profile: kind === 'EARSIV' ? 'EARSIVFATURA' : 'TEMELFATURA', purchaseId: p.id,
          uuid: randomUUID(), documentNo: await nextDocNo(tx, user.companyId, series, year, floor), status: 'QUEUED', createdById: user.id,
          refDocumentNo: ref.documentNo, refDate: ref.date,
        },
      });
    });
  } catch (e: any) {
    if (e instanceof EInvoiceError) return { ok: false, status: 409, error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as any)?.target ?? '');
      return { ok: false, status: 409, error: target.includes('purchaseId') ? 'Bu iade şu an gönderiliyor' : 'Belge numarası çakıştı; tekrar deneyin' };
    }
    throw e;
  }

  let status = 'SENT', code: string | null = null, message: string | null = null;
  try {
    const input = await returnInvoiceInput(p, settings, { kind, documentNo: doc.documentNo, uuid: doc.uuid, alias, refDocumentNo: doc.refDocumentNo, refDate: doc.refDate });
    const r = await getProvider(settings).send(kind, input, { alias });
    code = r.code ?? null; message = r.message ?? null;
  } catch (e: any) {
    status = 'ERROR';
    code = e instanceof EInvoiceError ? e.code ?? null : 'INTERNAL';
    message = e instanceof EInvoiceError ? e.message : 'Beklenmeyen hata';
    if (!(e instanceof EInvoiceError)) console.error('purchase return einvoice send', e);
  }
  const saved = await prisma.eDocument.update({
    where: { id: doc.id },
    data: { status, providerCode: code, message, attempts: { increment: 1 }, sentAt: status === 'SENT' ? new Date() : undefined },
  });
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name ?? undefined,
    action: status === 'SENT' ? 'CREATE' : 'ERROR', entity: 'EDocument', entityId: saved.id,
    detail: `İade ${kind === 'EFATURA' ? 'e-Faturası' : 'e-Arşivi'} ${saved.documentNo} (tedarikçiye iade ${p.invoiceNo ?? p.id}): ${status}${message ? ` - ${message}` : ''}`,
  });
  return { ok: true, doc: saved };
}

type DespatchInfo = {
  date?: string | null; carrier: string | null; vehiclePlate: string | null; driverName: string | null; driverTckn: string | null; notes: string | null;
  carrierTaxId: string | null; carrierTitle: string | null; carrierCity: string | null; carrierDistrict: string | null; trailerPlate: string | null;
  invoiceRefNo: string | null; invoiceRefDate: string | null;
};
const infoOf = (p: { despatchInfo: unknown }) => (p.despatchInfo && typeof p.despatchInfo === 'object' ? p.despatchInfo : null) as DespatchInfo | null;

/** İade faturası gönderildiyse numarası ve tarihi (e-İrsaliyede fatura bilgisi önerisi) */
const invoiceRefOf = (p: Loaded) => (locking(p.edocument) ? { no: p.edocument!.documentNo, date: p.date } : null);

/** e-İrsaliye penceresi özeti (satıştaki GET /api/invoices/[id]/edespatch ile aynı biçim) */
export async function previewReturnDespatch(user: User, purchaseId: string) {
  const p = await loadPurchaseForSend(user.companyId, purchaseId);
  if (!p) return null;
  const settings = await loadSettings(user.companyId);
  const info = infoOf(p);
  return {
    configured: isConfigured(settings),
    testMode: !!settings?.testMode,
    isReturn: false,
    invoiceLocked: false,
    irsaliyeNo: null,
    // Pencere önceki denemenin taşıma bilgileriyle dolar
    dispatch: { id: p.id, no: p.invoiceNo ?? '', fromInvoice: true, ...(info ?? {}), edocument: p.edespatch },
    invoiceRef: invoiceRefOf(p),
    missing: missingReturnDespatch(p).filter(m => m.key.startsWith('supplier.') || m.key.startsWith('company.')),
    blocking: missingReturnDespatch(p).filter(m => !m.key.startsWith('supplier.') && !m.key.startsWith('company.')),
    lines: p.purchaseMaterials.filter(pm => pm.kgAmount > 0).map(pm => ({ name: [pm.product?.code, lineName(pm)].filter(Boolean).join(' · '), quantity: pm.kgAmount, unit: purchaseLineUnit(pm) })),
    plates: settings?.vehiclePlates ?? [],
    drivers: Array.isArray(settings?.drivers) ? settings!.drivers : [],
  };
}

export async function sendReturnDespatch(user: User, purchaseId: string, transport: Transport): Promise<{ ok: true; doc: any } | Fail> {
  const t = transportData(transport ?? {});
  if ('error' in t) return { ok: false, status: 400, error: t.error };
  const p = await loadPurchaseForSend(user.companyId, purchaseId);
  if (!p) return { ok: false, status: 404, error: 'İade bulunamadı' };
  const existing = p.edespatch;
  if (locking(existing)) return { ok: false, status: 409, error: `Bu iadenin e-İrsaliyesi zaten gönderildi (${existing!.documentNo})` };
  const settings = await loadSettings(user.companyId);
  if (!isConfigured(settings)) return { ok: false, status: 400, error: NOT_CONFIGURED };

  // Taşıma bilgileri iadeye yazılır (hata sonrası yeniden denemede pencere dolu gelir)
  const { date, ...rest } = t.data;
  const info: DespatchInfo = { ...rest, date: date ? date.toISOString() : null, invoiceRefDate: rest.invoiceRefDate ? rest.invoiceRefDate.toISOString() : null };
  await prisma.purchase.update({ where: { id: p.id }, data: { despatchInfo: info as any } });

  const missing = missingReturnDespatch(p, t.data);
  if (missing.length) return { ok: false, status: 422, error: 'e-İrsaliye için eksik bilgiler var', missing };

  const provider = getProvider(settings);
  let alias: string | null;
  try {
    const r = await provider.despatchCheckUser((p.supplier.taxId ?? '').replace(/\s/g, ''));
    alias = r.isUser ? r.alias ?? null : null;
  } catch (e: any) {
    return { ok: false, status: 502, error: e instanceof EInvoiceError ? `Mükellef sorgusu yapılamadı: ${e.message}` : 'Mükellef sorgusu yapılamadı' };
  }

  const now = new Date();
  const series = seriesFor('EIRSALIYE', settings);
  const year = trYear(now);
  const prefix = docPrefix(series, year);
  const floor = await sequenceFloor(provider, settings, 'EIRSALIYE', prefix);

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
      if (existing) await tx.eDocument.update({ where: { id: existing.id }, data: { purchaseDespatchId: null } });
      return tx.eDocument.create({
        data: {
          companyId: user.companyId, kind: 'EIRSALIYE', profile: 'TEMELIRSALIYE', purchaseDespatchId: p.id,
          uuid: randomUUID(), documentNo: await nextDocNo(tx, user.companyId, series, year, floor), status: 'QUEUED', createdById: user.id,
        },
      });
    });
  } catch (e: any) {
    if (e instanceof EInvoiceError) return { ok: false, status: 409, error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = String((e.meta as any)?.target ?? '');
      return { ok: false, status: 409, error: target.includes('purchaseDespatchId') ? 'Bu iade şu an gönderiliyor' : 'Belge numarası çakıştı; tekrar deneyin' };
    }
    throw e;
  }

  const d = t.data;
  const input: DespatchInput = {
    documentNo: doc.documentNo, uuid: doc.uuid, issuedAt: now,
    despatchAt: d.date && d.date.getTime() > now.getTime() ? d.date : now,
    sender: sender(p.company), receiver: { ...receiver(p.supplier), postalCode: (p.supplier.postalCode ?? '').trim() },
    plate: normalizePlate(d.vehiclePlate ?? ''),
    trailerPlate: d.trailerPlate,
    carrier: d.carrierTaxId && d.carrierTitle && d.carrierCity && d.carrierDistrict
      ? { taxId: d.carrierTaxId, name: d.carrierTitle, city: d.carrierCity, district: d.carrierDistrict } : null,
    invoiceRef: d.invoiceRefNo && d.invoiceRefDate ? { no: d.invoiceRefNo, date: d.invoiceRefDate } : null,
    driver: { name: (d.driverName ?? '').trim().toLocaleUpperCase('tr-TR'), tckn: (d.driverTckn ?? '').replace(/\D/g, '') },
    lines: p.purchaseMaterials.map(pm => ({ name: lineName(pm), code: pm.product?.code ?? null, quantity: pm.kgAmount, unit: purchaseLineUnit(pm), note: null })),
    notes: [`Tedarikçiye iade${p.invoiceNo ? ` ${p.invoiceNo}` : ''}`, d.carrier ? `Taşıyan: ${d.carrier}` : '', d.notes ?? ''].filter(Boolean),
  };
  let status = 'SENT', code: string | null = null, message: string | null = null, providerNo: string | null = null;
  try {
    const r = await provider.sendDespatch(buildDespatchUbl(input), alias, input.receiver);
    code = r.code ?? null; message = r.message ?? null; providerNo = r.documentNo ?? null;
  } catch (e: any) {
    status = 'ERROR';
    code = e instanceof EInvoiceError ? e.code ?? null : 'INTERNAL';
    message = e instanceof EInvoiceError ? e.message : 'Beklenmeyen hata';
    if (!(e instanceof EInvoiceError)) console.error('purchase return edespatch send', e);
  }
  const renumber = status === 'SENT' && providerNo && providerNo !== doc.documentNo ? providerNo : null;
  let saved = await prisma.eDocument.update({
    where: { id: doc.id },
    data: { status, providerCode: code, message, attempts: { increment: 1 }, sentAt: status === 'SENT' ? now : undefined },
  });
  if (renumber) saved = await prisma.eDocument.update({ where: { id: doc.id }, data: { documentNo: renumber } }).catch(() => saved);
  await logAction({
    companyId: user.companyId, userId: user.id, userName: user.name ?? undefined,
    action: status === 'SENT' ? 'CREATE' : 'ERROR', entity: 'EDocument', entityId: saved.id,
    detail: `İade e-İrsaliyesi ${saved.documentNo} (tedarikçiye iade ${p.invoiceNo ?? p.id}): ${status}${message ? ` - ${message}` : ''}`,
  });
  return { ok: true, doc: saved };
}
