export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { incomingErrorResponse, incomingUser } from '@/lib/einvoice/incoming-route';
import { applyMatch, matchView } from '@/lib/einvoice/match';
import { logAction, getIp } from '@/lib/audit-logger';
import { hasFullAccess } from '@/lib/access';

// Gelen e-faturadan kaydedilen alışın fatura kalemleri ve hammadde / ürün eşleştirmesi.
// GET: kalemler (gerekirse XML'den okunur), mevcut eşleşme ya da öneri, seçilebilecek hammadde ve ürünler.
// POST: { lines: [{ i, action: material|product|new|skip, materialId?, productId?, factor?, newName?, newUnit? }], updatePrices? }
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const r = await incomingUser();
  if ('res' in r) return r.res;
  try {
    return NextResponse.json({ ...(await matchView(r.user.companyId, params.id, r.settings)), canManage: hasFullAccess(r.user) });
  } catch (e) {
    return incomingErrorResponse(e, 'Fatura kalemleri alınamadı');
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await incomingUser({ manage: true });
  if ('res' in r) return r.res;
  const body = await req.json().catch(() => ({}));
  try {
    const out = await applyMatch(r.user.companyId, params.id, { lines: Array.isArray(body?.lines) ? body.lines : [], updatePrices: body?.updatePrices === true, warehouseId: body?.warehouseId }, r.settings);
    await logAction({
      companyId: r.user.companyId, userId: r.user.id, userName: r.user.name,
      action: 'UPDATE', entity: 'Purchase', entityId: params.id,
      detail: `Gelen e-fatura kalemleri eşleştirildi: ${out.stockLines} kalem stoğa, ${out.skipped} kalem stok dışı${out.createdMaterials.length ? `; yeni hammadde: ${out.createdMaterials.join(', ')}` : ''}${out.createdProducts.length ? `; yeni ürün: ${out.createdProducts.join(', ')}` : ''}`,
      meta: out, ip: getIp(req),
    });
    return NextResponse.json(out);
  } catch (e) {
    return incomingErrorResponse(e, 'Eşleştirme kaydedilemedi');
  }
}
