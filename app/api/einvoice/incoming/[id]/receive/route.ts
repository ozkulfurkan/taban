export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, loadIncoming } from '@/lib/einvoice/incoming-route';
import { despatchView, receiveDespatch, undoReceive } from '@/lib/einvoice/despatch-receive';
import { hasFullAccess } from '@/lib/access';
import { logAction, getIp } from '@/lib/audit-logger';

// Gelen e-irsaliyenin mal kabulü.
// GET: irsaliye detayı, kalemler (saklı eşleşme ya da öneri), hammadde ve ürünler.
// POST: { lines: [{ i, action: material|product|new|skip, materialId?, productId?, factor?, newName?, newUnit? }], createSupplier? }
// DELETE: mal kabulü geri alır (faturaya bağlı değilse).
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id);
  if ('res' in r) return r.res;
  try {
    return NextResponse.json({ ...(await despatchView(r.user.companyId, r.doc.id, r.settings)), canManage: hasFullAccess(r.user) });
  } catch (e) {
    return incomingErrorResponse(e, 'İrsaliye alınamadı');
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  try {
    const out = await receiveDespatch(r.user.companyId, r.doc.id, {
      lines: Array.isArray(body?.lines) ? body.lines : [],
      createSupplier: body?.createSupplier === true,
      warehouseId: body?.warehouseId,
    }, r.settings);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-İrsaliye ${r.doc.documentNo} stoğa alındı: ${out.stockLines} kalem${out.skipped ? `, ${out.skipped} kalem stok dışı` : ''}${out.createdMaterials.length ? `; yeni hammadde: ${out.createdMaterials.join(', ')}` : ''}${out.createdProducts.length ? `; yeni ürün: ${out.createdProducts.join(', ')}` : ''}${out.supplierCreated ? ' (tedarikçi oluşturuldu)' : ''}`,
      meta: out, ip: getIp(req),
    });
    return NextResponse.json(out);
  } catch (e) {
    return incomingErrorResponse(e, 'İrsaliye kaydedilemedi');
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await loadIncoming(params.id, { manage: true });
  if ('res' in r) return r.res;
  try {
    const out = await undoReceive(r.user.companyId, r.doc.id);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'IncomingDocument', entityId: r.doc.id,
      detail: `Gelen e-İrsaliye ${r.doc.documentNo} mal kabulü geri alındı (${out.reversed} kalemin stoğu düşüldü)`,
      meta: out, ip: getIp(req),
    });
    return NextResponse.json(out);
  } catch (e) {
    return incomingErrorResponse(e, 'Kayıt geri alınamadı');
  }
}
