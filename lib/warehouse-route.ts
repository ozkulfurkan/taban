import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { readWarehouseId, WarehouseError } from '@/lib/warehouses';

/** Depo hatasını yanıta çevirir; başka hata yukarı gider */
export function warehouseErrorResponse(e: unknown) {
  if (e instanceof WarehouseError) return NextResponse.json({ error: e.message }, { status: e.status });
  throw e;
}

/** Route'larda depo okuma: { id } ya da { res } (hatalı depo). undefined: alan gönderilmedi */
export async function bodyWarehouse(companyId: string, value: unknown, keep?: string | null): Promise<{ id: string | null | undefined } | { res: NextResponse }> {
  try { return { id: await readWarehouseId(prisma, companyId, value, keep) }; } catch (e) { return { res: warehouseErrorResponse(e) }; }
}
