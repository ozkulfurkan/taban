// Gelen e-irsaliye: mal kabul (stoğa giriş), geri alma ve gelen faturaya bağlama.
//  - Stok irsaliyeyle girer: kalemler hammaddeye / ürüne eşlenir, stok artar; seçim ve giren miktar
//    irsaliyenin `lines[i].match` alanında, an `stockAppliedAt`'te saklanır. Seçimler tedarikçi bazında
//    hatırlanır (fatura eşleştirmesiyle aynı hafıza).
//  - Cari faturayla oluşur: fatura alışa kaydedilirken o tedarikçinin irsaliyeleri faturaya bağlanır.
//    Bağlı irsaliyelerin hepsi stoğa alınmışsa alış kalemleri stoğu değiştirmez (stok iki kez girmez).
//  - Faturaya bağlı irsaliyenin mal kabulü yapılamaz ve geri alınamaz; önce bağ kaldırılır.
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isMaterialUnit } from '@/lib/material-units';
import { setStockViaDespatch } from '@/lib/purchase-lines';
import { getProvider } from './provider';
import { IncomingError, findSupplierByTaxId } from './incoming';
import { parseDespatchLines, parseDespatchRefs, parseInvoiceLines, type IncomingLine } from './ubl-lines';
import { itemKey, suggest, unitFactor, unitFromCode, type MatchAction, type Suggestion } from './item-match';
import { buysProducts } from '@/lib/company-profile';
import { cleanUnit } from '@/lib/units';

type Tx = Prisma.TransactionClient;
export type DespatchMatch = { action: MatchAction; materialId?: string | null; productId?: string | null; factor: number; qtyIn?: number };
export type DespatchLine = IncomingLine & { match?: DespatchMatch };

const asLines = (v: unknown): DespatchLine[] | null => (Array.isArray(v) ? (v as DespatchLine[]) : null);
const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** İrsaliye kalemleri saklı değilse entegratörden XML alınıp okunur ve saklanır */
export async function ensureDespatchLines(doc: { id: string; uuid: string; lines: unknown }, settings: any): Promise<DespatchLine[]> {
  const have = asLines(doc.lines);
  if (have) return have;
  const xml = (await getProvider(settings).incomingDespatchXml(doc.uuid)).toString('utf8');
  const lines = parseDespatchLines(xml);
  await prisma.incomingDocument.update({ where: { id: doc.id }, data: { lines: lines as any } });
  return lines;
}

async function loadDespatch(companyId: string, docId: string) {
  const doc = await prisma.incomingDocument.findFirst({
    where: { id: docId, companyId },
    include: { invoiceDoc: { select: { id: true, documentNo: true, purchaseId: true } } },
  });
  if (!doc) throw new IncomingError('Gelen irsaliye bulunamadı', 404);
  if (doc.kind !== 'EIRSALIYE') throw new IncomingError('Bu belge irsaliye değil', 400);
  return doc;
}

/** İrsaliye detayı: bilgiler, tedarikçi, kalemler (saklı eşleşme ya da öneri), seçilebilecek hammadde ve ürünler */
export async function despatchView(companyId: string, docId: string, settings: any) {
  const doc = await loadDespatch(companyId, docId);
  let lines: DespatchLine[] = [];
  let linesError: string | null = null;
  try { lines = await ensureDespatchLines(doc, settings); } catch (e: any) { linesError = e?.message || 'İrsaliye kalemleri alınamadı'; }
  const supplier = await findSupplierByTaxId(prisma, companyId, doc.senderTaxId);
  const trade = buysProducts((await prisma.company.findUnique({ where: { id: companyId }, select: { companyType: true } }))?.companyType);
  const [materials, products, memory] = await Promise.all([
    prisma.material.findMany({ where: { companyId }, select: { id: true, name: true, unit: true, stock: true }, orderBy: { name: 'asc' } }),
    prisma.product.findMany({ where: { companyId }, select: { id: true, name: true, code: true, unit: true }, orderBy: { name: 'asc' } }),
    supplier ? prisma.supplierItemMap.findMany({ where: { companyId, supplierId: supplier.id } }) : Promise.resolve([]),
  ]);
  const received = !!doc.stockAppliedAt;
  return {
    id: doc.id,
    documentNo: doc.documentNo,
    issueDate: doc.issueDate,
    senderName: doc.senderName,
    senderTaxId: doc.senderTaxId,
    profile: doc.profile,
    typeCode: doc.typeCode,
    response: doc.response,
    status: doc.status,
    stockAppliedAt: doc.stockAppliedAt,
    supplier: supplier ? { id: supplier.id, name: supplier.name } : null,
    invoice: doc.invoiceDoc,
    linesError,
    lines: lines.map(l => ({
      ...l,
      unit: unitFromCode(l.unitCode),
      suggestion: (received && l.match ? { ...l.match, source: 'saved' } : suggest(l, memory, materials, products, trade ? 'newProduct' : 'new')) as Suggestion | (DespatchMatch & { source: 'saved' }),
    })),
    materials,
    products,
    /** Al-sat firması: yeni kalem hammadde değil ürün olarak açılır */
    trade,
  };
}

export type ReceiveInput = {
  lines: Array<{ i: number; action: MatchAction; materialId?: string | null; productId?: string | null; factor?: unknown; newName?: string; newUnit?: string }>;
  createSupplier?: boolean;
};

async function changeStock(tx: Tx, companyId: string, m: DespatchMatch, delta: number) {
  if (m.productId) await tx.product.updateMany({ where: { id: m.productId, companyId, trackStock: true }, data: { stock: { increment: delta } } });
  else if (m.materialId) await tx.material.updateMany({ where: { id: m.materialId, companyId }, data: { stock: { increment: delta } } });
}

/** Mal kabul: kalemler eşlenir, stok artar, irsaliye "stoğa girdi" olur */
export async function receiveDespatch(companyId: string, docId: string, input: ReceiveInput, settings: any) {
  const doc = await loadDespatch(companyId, docId);
  if (doc.stockAppliedAt) throw new IncomingError('Bu irsaliye zaten stoğa alındı; değiştirmek için önce kaydı geri alın', 409);
  if (doc.invoiceDocId) throw new IncomingError(`İrsaliye ${doc.invoiceDoc?.documentNo ?? 'bir'} faturasına bağlı; stok faturanın kalem eşleştirmesiyle girer`, 409);
  if (doc.response === 'REJECTED') throw new IncomingError('Reddedilen irsaliye stoğa alınamaz', 409);
  if (doc.status === 'IGNORED') throw new IncomingError('Yok sayılan irsaliye stoğa alınamaz; önce geri alın', 409);
  const lines = await ensureDespatchLines(doc, settings);
  if (!lines.length) throw new IncomingError('İrsaliyede kalem bulunamadı', 422);
  const byI = new Map((input?.lines ?? []).map(x => [Number(x.i), x]));

  for (const l of lines) {
    const x = byI.get(l.i);
    if (!x) throw new IncomingError(`${l.i}. kalem (${l.name}) için seçim yapın`, 400);
    if (!['material', 'product', 'new', 'newProduct', 'skip'].includes(x.action)) throw new IncomingError(`${l.i}. kalem: geçersiz seçim`, 400);
    if (x.action === 'skip') continue;
    if (!(l.qty > 0)) throw new IncomingError(`${l.i}. kalemin miktarı yok; stoğa girmesin seçin`, 400);
    if (x.action === 'material' && !x.materialId) throw new IncomingError(`${l.i}. kalem: hammadde seçin`, 400);
    if (x.action === 'product' && !x.productId) throw new IncomingError(`${l.i}. kalem: ürün seçin`, 400);
    if (x.action === 'new' && !(x.newName || '').trim()) throw new IncomingError(`${l.i}. kalem: hammadde adı girin`, 400);
    if (x.action === 'newProduct' && !(x.newName || '').trim()) throw new IncomingError(`${l.i}. kalem: ürün adı girin`, 400);
    if (x.action === 'newProduct' && x.newUnit && !cleanUnit(x.newUnit)) throw new IncomingError(`${l.i}. kalem: geçersiz birim`, 400);
    if (x.action === 'new' && x.newUnit && !isMaterialUnit(x.newUnit)) throw new IncomingError(`${l.i}. kalem: geçersiz birim`, 400);
    const f = Number(String(x.factor ?? 1).replace(',', '.'));
    if (x.action !== 'new' && x.action !== 'newProduct' && !(f > 0 && f < 1e6)) throw new IncomingError(`${l.i}. kalem: dönüşüm miktarı geçersiz`, 400);
  }

  return prisma.$transaction(async (tx: Tx) => {
    // Aynı anda iki kabul: koşullu güncelleme yalnız birine izin verir
    // Kaydedilen irsaliye "bekleyen"den çıkar (LINKED: kaydedildi)
    const lock = await tx.incomingDocument.updateMany({ where: { id: doc.id, stockAppliedAt: null, invoiceDocId: null }, data: { stockAppliedAt: new Date(), status: 'LINKED' } });
    if (lock.count !== 1) throw new IncomingError('Bu irsaliye zaten stoğa alındı', 409);

    let supplier = await findSupplierByTaxId(tx, companyId, doc.senderTaxId);
    let supplierCreated = false;
    if (!supplier && input.createSupplier) {
      const name = (doc.senderName || '').trim() || `Tedarikçi ${doc.senderTaxId ?? ''}`.trim();
      supplier = await tx.supplier.create({ data: { companyId, name, taxId: doc.senderTaxId, currency: doc.currency || 'TRY' } });
      supplierCreated = true;
    }
    if (!supplier) {
      throw new IncomingError(`${doc.senderTaxId ? `${doc.senderTaxId} VKN/TCKN ile` : 'Bu gönderenle'} kayıtlı tedarikçi yok; "Tedarikçi oluştur" ile ekleyin`, 409, 'SUPPLIER_MISSING');
    }

    const ids = (kind: 'material' | 'product') => Array.from(new Set(lines.map(l => byI.get(l.i)!).filter(x => x.action === kind).map(x => (kind === 'material' ? x.materialId : x.productId) as string)));
    const mats = await tx.material.count({ where: { companyId, id: { in: ids('material') } } });
    const prods = await tx.product.count({ where: { companyId, id: { in: ids('product') } } });
    if (mats !== ids('material').length || prods !== ids('product').length) throw new IncomingError('Seçilen hammadde / ürün bulunamadı', 404);

    const stored: DespatchLine[] = [];
    const created: string[] = [], createdProducts: string[] = [];
    let stockLines = 0;
    for (const l of lines) {
      const x = byI.get(l.i)!;
      let match: DespatchMatch = { action: x.action, factor: 1 };
      if (x.action !== 'skip') {
        let materialId: string | null = null, productId: string | null = null;
        let factor = Number(String(x.factor ?? 1).replace(',', '.'));
        if (x.action === 'new') {
          const fromUnit = unitFromCode(l.unitCode);
          const unit = x.newUnit && isMaterialUnit(x.newUnit) ? x.newUnit : fromUnit && isMaterialUnit(fromUnit) ? fromUnit : 'adet';
          factor = unitFactor(fromUnit, unit) ?? (factor > 0 ? factor : 1);
          const m = await tx.material.create({ data: { companyId, name: x.newName!.trim().slice(0, 200), unit, currency: 'TRY', pricePerKg: 0, stock: 0 } });
          materialId = m.id;
          created.push(m.name);
        } else if (x.action === 'newProduct') {
          const unit = cleanUnit(x.newUnit) ?? unitFromCode(l.unitCode) ?? 'adet';
          factor = unitFactor(unitFromCode(l.unitCode), unit) ?? (factor > 0 ? factor : 1);
          const np = await tx.product.create({ data: { companyId, name: x.newName!.trim().slice(0, 200), code: l.code?.slice(0, 100) || null, unit, currency: 'TRY', laborCurrency: 'TRY', koliCurrency: 'TRY', stock: 0 } });
          productId = np.id;
          createdProducts.push(np.name);
        } else if (x.action === 'material') materialId = x.materialId!;
        else productId = x.productId!;
        const qtyIn = r(l.qty * factor, 4);
        match = { action: x.action === 'new' ? 'material' : x.action === 'newProduct' ? 'product' : x.action, materialId, productId, factor, qtyIn };
        await changeStock(tx, companyId, match, qtyIn);
        stockLines++;
      }
      stored.push({ ...l, match });
      await tx.supplierItemMap.upsert({
        where: { supplierId_itemKey: { supplierId: supplier.id, itemKey: itemKey(l) } },
        create: { companyId, supplierId: supplier.id, itemKey: itemKey(l), materialId: match.materialId ?? null, productId: match.productId ?? null, skip: match.action === 'skip', factor: match.factor },
        update: { materialId: match.materialId ?? null, productId: match.productId ?? null, skip: match.action === 'skip', factor: match.factor },
      });
    }
    await tx.incomingDocument.update({ where: { id: doc.id }, data: { lines: stored as any, matchedAt: new Date() } });
    return { stockLines, skipped: lines.length - stockLines, createdMaterials: created, createdProducts, supplierId: supplier.id, supplierCreated };
  });
}

/** Mal kabulü geri alır: giren stok düşülür. Faturaya bağlı irsaliyede yapılmaz. */
export async function undoReceive(companyId: string, docId: string) {
  const doc = await loadDespatch(companyId, docId);
  if (!doc.stockAppliedAt) throw new IncomingError('Bu irsaliye stoğa alınmamış', 409);
  if (doc.invoiceDocId) throw new IncomingError(`İrsaliye ${doc.invoiceDoc?.documentNo ?? 'bir'} faturasına bağlı; önce alış detayından bağı kaldırın`, 409);
  const lines = asLines(doc.lines) ?? [];
  return prisma.$transaction(async (tx: Tx) => {
    const lock = await tx.incomingDocument.updateMany({ where: { id: doc.id, stockAppliedAt: { not: null }, invoiceDocId: null }, data: { stockAppliedAt: null, matchedAt: null, status: 'NEW' } });
    if (lock.count !== 1) throw new IncomingError('İrsaliye kaydı değişti; sayfayı yenileyin', 409);
    let reversed = 0;
    for (const l of lines) {
      const m = l.match;
      if (!m || m.action === 'skip' || !(m.qtyIn! > 0)) continue;
      await changeStock(tx, companyId, m, -m.qtyIn!);
      reversed++;
    }
    return { reversed };
  });
}

// ─── Faturaya bağlama ────────────────────────────────────────────────────────

type InvoiceDoc = { id: string; companyId: string; kind: string; senderTaxId: string | null; purchaseId: string | null; documentNo: string };

/**
 * Faturaya bağlı irsaliyeleri `despatchIds` ile değiştirir (boş liste: tüm bağlar kalkar). İrsaliyeler aynı
 * firmanın, aynı gönderenin (VKN) olmalı ve başka faturaya bağlı olmamalı. Alış varsa stoğun irsaliyeden mi
 * faturadan mı girdiği yeniden belirlenir; stoğa alınmış ve alınmamış irsaliye birlikte bağlanamaz.
 */
export async function setInvoiceDespatches(tx: Tx, inv: InvoiceDoc, despatchIds: string[]) {
  if (inv.kind !== 'EFATURA') throw new IncomingError('İrsaliye yalnız faturaya bağlanır', 400);
  const ids = Array.from(new Set(despatchIds.filter(x => typeof x === 'string' && x)));
  if (ids.length > 50) throw new IncomingError('En çok 50 irsaliye bağlanabilir', 400);
  const list = ids.length
    ? await tx.incomingDocument.findMany({ where: { id: { in: ids }, companyId: inv.companyId, kind: 'EIRSALIYE' } })
    : [];
  if (list.length !== ids.length) throw new IncomingError('Seçilen irsaliye bulunamadı', 404);
  for (const d of list) {
    if (!inv.senderTaxId || d.senderTaxId !== inv.senderTaxId) throw new IncomingError(`${d.documentNo} başka bir gönderenin irsaliyesi`, 400);
    if (d.invoiceDocId && d.invoiceDocId !== inv.id) throw new IncomingError(`${d.documentNo} başka bir faturaya bağlı`, 409);
    if (d.response === 'REJECTED') throw new IncomingError(`${d.documentNo} reddedildi; bağlanamaz`, 409);
  }
  const received = list.filter(d => d.stockAppliedAt).length;
  if (received && received !== list.length) {
    const notYet = list.filter(d => !d.stockAppliedAt).map(d => d.documentNo).join(', ');
    throw new IncomingError(`Stoğa alınmış ve alınmamış irsaliye birlikte bağlanamaz. Önce şu irsaliyelerin mal kabulünü yapın: ${notYet}`, 409);
  }
  // Bağı kalkan irsaliye: stoğa alınmamışsa yeniden "bekleyen" olur; bağlanan irsaliye "kaydedildi" sayılır
  const dropped = { companyId: inv.companyId, invoiceDocId: inv.id, id: { notIn: ids } };
  await tx.incomingDocument.updateMany({ where: { ...dropped, stockAppliedAt: null }, data: { invoiceDocId: null, status: 'NEW' } });
  await tx.incomingDocument.updateMany({ where: dropped, data: { invoiceDocId: null } });
  if (ids.length) await tx.incomingDocument.updateMany({ where: { id: { in: ids } }, data: { invoiceDocId: inv.id, status: 'LINKED' } });
  // Bağlı irsaliyelerin hepsi stoğa alındıysa alış kalemleri stoğu değiştirmez
  if (inv.purchaseId) await setStockViaDespatch(tx, inv.companyId, inv.purchaseId, list.length > 0 && received === list.length);
  return list.map(d => d.documentNo);
}

/** Faturaya bağlanabilecek irsaliyeler: aynı gönderenin, bağlanmamış (ya da bu faturaya bağlı) irsaliyeleri */
export async function despatchCandidates(companyId: string, invoiceDocId: string, settings: any) {
  const inv = await prisma.incomingDocument.findFirst({ where: { id: invoiceDocId, companyId } });
  if (!inv) throw new IncomingError('Gelen fatura bulunamadı', 404);
  if (inv.kind !== 'EFATURA') throw new IncomingError('İrsaliye yalnız faturaya bağlanır', 400);
  const list = inv.senderTaxId
    ? await prisma.incomingDocument.findMany({
        where: {
          companyId, kind: 'EIRSALIYE', senderTaxId: inv.senderTaxId, status: { not: 'IGNORED' },
          AND: [{ OR: [{ invoiceDocId: null }, { invoiceDocId: inv.id }] }, { OR: [{ response: null }, { response: 'ACCEPTED' }] }],
        },
        orderBy: { issueDate: 'desc' },
        take: 50,
      })
    : [];
  // Faturanın XML'indeki irsaliye numaraları önceden seçilir; kalemler miktar karşılaştırması için
  let refs: string[] = [];
  let invoiceLines: IncomingLine[] = [];
  try {
    const xml = (await getProvider(settings).incomingXml(inv.uuid)).toString('utf8');
    refs = parseDespatchRefs(xml);
    invoiceLines = Array.isArray(inv.lines) ? (inv.lines as any) : parseInvoiceLines(xml);
  } catch (e) {
    console.error('despatch refs', e);
    if (Array.isArray(inv.lines)) invoiceLines = inv.lines as any;
  }
  const out = [];
  for (const d of list) {
    let lines: DespatchLine[] = [];
    try { lines = await ensureDespatchLines(d, settings); } catch (e) { console.error('despatch lines', e); }
    out.push({
      id: d.id,
      documentNo: d.documentNo,
      issueDate: d.issueDate,
      received: !!d.stockAppliedAt,
      linked: d.invoiceDocId === inv.id,
      suggested: d.invoiceDocId === inv.id || refs.includes(d.documentNo.toUpperCase()),
      lines: lines.map(l => ({ i: l.i, name: l.name, code: l.code, qty: l.qty, unitCode: l.unitCode })),
    });
  }
  return {
    refs,
    invoiceLines: invoiceLines.map(l => ({ i: l.i, name: l.name, code: l.code, qty: l.qty, unitCode: l.unitCode })),
    despatches: out,
  };
}
