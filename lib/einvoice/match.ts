// Gelen e-faturadan kaydedilen alışın kalemlerini hammaddeye / ürüne eşleştirme.
//  - Kalemler faturanın XML'inden okunur ve gelen faturada saklanır (alışa kaydederken; eski kayıtlarda ilk açılışta).
//  - Eşleştirme alışa hammadde/ürün kalemi ekler ve stoğu değiştirir; alış toplamı (fatura tutarı) değişmez.
//  - Tekrar eşleştirmede önceki kalemlerin stok etkisi geri alınır. Seçimler tedarikçi bazında hatırlanır.
import { readWarehouseId } from '@/lib/warehouses';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { applyPurchaseLines, reversePurchaseLines, type PurchaseLine } from '@/lib/purchase-lines';
import { convertCurrency } from '@/lib/currency-convert';
import { isMaterialUnit } from '@/lib/material-units';
import { getProvider } from './provider';
import { IncomingError } from './incoming';
import { parseInvoiceLines, type IncomingLine } from './ubl-lines';
import { itemKey, suggest, unitFactor, unitFromCode, type MatchAction, type Suggestion } from './item-match';
import { buysProducts } from '@/lib/company-profile';
import { cleanUnit } from '@/lib/units';

type Tx = Prisma.TransactionClient;
export type LineMatch = { action: MatchAction; materialId?: string | null; productId?: string | null; factor: number };
export type StoredLine = IncomingLine & { match?: LineMatch };

const asLines = (v: unknown): StoredLine[] | null => (Array.isArray(v) ? (v as StoredLine[]) : null);

/** Kalemler saklı değilse entegratörden XML alınıp okunur ve saklanır */
export async function ensureLines(doc: { id: string; uuid: string; lines: unknown }, settings: any): Promise<StoredLine[]> {
  const have = asLines(doc.lines);
  if (have) return have;
  const xml = (await getProvider(settings).incomingXml(doc.uuid)).toString('utf8');
  const lines = parseInvoiceLines(xml);
  await prisma.incomingDocument.update({ where: { id: doc.id }, data: { lines: lines as any } });
  return lines;
}

async function loadPurchase(companyId: string, purchaseId: string) {
  const p = await prisma.purchase.findFirst({
    where: { id: purchaseId, companyId },
    select: { id: true, currency: true, total: true, isReturn: true, supplierId: true, stockViaDespatch: true, warehouseId: true, warehouse: { select: { id: true, name: true } }, incomingDocument: true },
  });
  if (!p) throw new IncomingError('Alış bulunamadı', 404);
  if (!p.incomingDocument) throw new IncomingError('Bu alış gelen e-faturadan kaydedilmedi', 400);
  return p as typeof p & { incomingDocument: NonNullable<typeof p.incomingDocument> };
}

/** Kalemler faturanın dövizinde; alış TL'ye çevrilerek kaydedildiyse çarpan (alış toplamı / fatura tutarı) */
export function lineFx(p: { currency: string; total: number; incomingDocument: { currency: string; payable: number } }): number {
  const d = p.incomingDocument;
  return p.currency !== d.currency && d.payable > 0 && p.total > 0 ? p.total / d.payable : 1;
}

/** Eşleştirme ekranı: kalemler, mevcut eşleşme ya da öneri, seçilebilecek hammadde ve ürünler */
export async function matchView(companyId: string, purchaseId: string, settings: any) {
  const p = await loadPurchase(companyId, purchaseId);
  const lines = await ensureLines(p.incomingDocument, settings);
  const trade = buysProducts((await prisma.company.findUnique({ where: { id: companyId }, select: { companyType: true } }))?.companyType);
  const [materials, products, memory] = await Promise.all([
    prisma.material.findMany({ where: { companyId }, select: { id: true, name: true, unit: true, currency: true, pricePerKg: true, stock: true }, orderBy: { name: 'asc' } }),
    prisma.product.findMany({ where: { companyId }, select: { id: true, name: true, code: true, unit: true }, orderBy: { name: 'asc' } }),
    prisma.supplierItemMap.findMany({ where: { companyId, supplierId: p.supplierId } }),
  ]);
  // Alış silinip yeniden kaydedildiyse (matchedAt boş) saklı eşleşme geçersizdir; öneri hafızadan gelir
  const matched = !!p.incomingDocument.matchedAt;
  return {
    documentNo: p.incomingDocument.documentNo,
    currency: p.currency,
    /** Kalem tutarlarının dövizi (faturanınki); alıştan farklıysa fiyatlar kayıtta TL'ye çevrilir */
    docCurrency: p.incomingDocument.currency,
    isReturn: p.isReturn,
    matchedAt: p.incomingDocument.matchedAt,
    /** Stok bağlı irsaliyelerin mal kabulüyle girdi: eşleştirme stoğu değiştirmez */
    stockViaDespatch: p.stockViaDespatch,
    warehouse: p.warehouse,
    lines: lines.map(l => ({
      ...l,
      unit: unitFromCode(l.unitCode),
      suggestion: (matched && l.match ? { ...l.match, source: 'saved' } : suggest(l, memory, materials, products, trade ? 'newProduct' : 'new')) as Suggestion | (LineMatch & { source: 'saved' }),
    })),
    materials,
    products,
    /** Al-sat firması: yeni kalem hammadde değil ürün olarak açılır */
    trade,
  };
}

export type MatchInput = {
  lines: Array<{ i: number; action: MatchAction; materialId?: string | null; productId?: string | null; factor?: unknown; newName?: string; newUnit?: string }>;
  updatePrices?: boolean;
  /** Malın girdiği depo; gönderilmezse alıştaki depo kalır */
  warehouseId?: unknown;
};

const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Eşleştirmeyi kaydeder: stok ve alış kalemleri, isteğe bağlı fiyat güncelleme, hafıza */
export async function applyMatch(companyId: string, purchaseId: string, input: MatchInput, settings: any) {
  const p = await loadPurchase(companyId, purchaseId);
  const lines = await ensureLines(p.incomingDocument, settings);
  if (!lines.length) throw new IncomingError('Faturada kalem bulunamadı', 422);
  const byI = new Map((input?.lines ?? []).map(x => [Number(x.i), x]));
  const dir: 1 | -1 = p.isReturn ? -1 : 1;
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { usdToTry: true, eurToTry: true } });
  const rates = { usdToTry: company?.usdToTry ?? 1, eurToTry: company?.eurToTry ?? 1 };
  const fx = lineFx(p);

  // Önce doğrulama (işlem dışında, hızlı hata)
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

  const warehouseId = await readWarehouseId(prisma, companyId, input?.warehouseId, p.warehouseId);
  return prisma.$transaction(async (tx: Tx) => {
    const ids = <T extends 'material' | 'product'>(kind: T) => Array.from(new Set(lines.map(l => byI.get(l.i)!).filter(x => x.action === kind).map(x => (kind === 'material' ? x.materialId : x.productId) as string)));
    const mats = await tx.material.findMany({ where: { companyId, id: { in: ids('material') } }, select: { id: true, unit: true, currency: true } });
    const prods = await tx.product.findMany({ where: { companyId, id: { in: ids('product') } }, select: { id: true } });
    if (mats.length !== ids('material').length || prods.length !== ids('product').length) throw new IncomingError('Seçilen hammadde / ürün bulunamadı', 404);

    await reversePurchaseLines(tx, companyId, purchaseId, dir);
    if (warehouseId !== undefined && warehouseId !== p.warehouseId) await tx.purchase.update({ where: { id: purchaseId }, data: { warehouseId } });

    const out: PurchaseLine[] = [];
    const stored: StoredLine[] = [];
    const created: string[] = [], createdProducts: string[] = [];
    for (const l of lines) {
      const x = byI.get(l.i)!;
      let match: LineMatch = { action: x.action, factor: 1 };
      if (x.action !== 'skip') {
        let materialId: string | null = null, productId: string | null = null, factor = Number(String(x.factor ?? 1).replace(',', '.'));
        if (x.action === 'new') {
          const unit = x.newUnit && isMaterialUnit(x.newUnit) ? x.newUnit : unitFromCode(l.unitCode) && isMaterialUnit(unitFromCode(l.unitCode)!) ? unitFromCode(l.unitCode)! : 'adet';
          factor = unitFactor(unitFromCode(l.unitCode), unit) ?? (factor > 0 ? factor : 1);
          const m = await tx.material.create({
            data: { companyId, name: x.newName!.trim().slice(0, 200), unit, currency: p.currency, pricePerKg: r((l.net * fx) / (l.qty * factor), 4), stock: 0 },
          });
          await tx.priceHistory.create({ data: { materialId: m.id, pricePerKg: m.pricePerKg, currency: m.currency } });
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
        const qty = r(l.qty * factor, 4);
        const unitPrice = r((l.net * fx) / qty, 6);
        out.push({ materialId, productId, subcontractorId: null, qty, unitPrice });
        match = { action: x.action === 'new' ? 'material' : x.action === 'newProduct' ? 'product' : x.action, materialId, productId, factor };
        // Fatura fiyatı hammadde kartına (hammaddenin dövizine çevrilerek); iade faturası fiyatı değiştirmez
        if (input.updatePrices && x.action === 'material' && !p.isReturn) {
          const mat = mats.find(m => m.id === materialId)!;
          const price = convertCurrency(unitPrice, p.currency, mat.currency, rates);
          if (Number.isFinite(price) && price > 0) {
            await tx.material.update({ where: { id: mat.id }, data: { pricePerKg: r(price, 4) } });
            await tx.priceHistory.create({ data: { materialId: mat.id, pricePerKg: r(price, 4), currency: mat.currency } });
          }
        }
      }
      stored.push({ ...l, match });
      // Hafıza: tedarikçinin bu kalemi bir dahaki faturada aynı seçimle gelir
      await tx.supplierItemMap.upsert({
        where: { supplierId_itemKey: { supplierId: p.supplierId, itemKey: itemKey(l) } },
        create: { companyId, supplierId: p.supplierId, itemKey: itemKey(l), materialId: match.materialId ?? null, productId: match.productId ?? null, skip: match.action === 'skip', factor: match.factor },
        update: { materialId: match.materialId ?? null, productId: match.productId ?? null, skip: match.action === 'skip', factor: match.factor },
      });
    }
    if (out.length) await applyPurchaseLines(tx, companyId, purchaseId, out, dir);
    await tx.incomingDocument.update({ where: { id: p.incomingDocument.id }, data: { lines: stored as any, matchedAt: new Date() } });
    return { stockLines: out.length, skipped: lines.length - out.length, createdMaterials: created, createdProducts };
  });
}
