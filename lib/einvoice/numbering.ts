// GİB belge numarası: 3 karakter seri + yıl + 9 hane sıra (ör. ARS2026000000001). Seri ayarlardan gelir.
// Sıradaki numara = en büyük(yerel son, entegratördeki son, ayarlarda elle girilen son) + 1. Böylece n11faturam
// portalından ya da başka programdan kesilen belgelerden sonra numara geriye gitmez (G-36).
import type { Prisma } from '@prisma/client';
import type { DocKind, EInvoiceProvider } from './provider';

export function formatDocNo(series: string, year: number, seq: number) {
  return `${series.toUpperCase()}${year}${String(seq).padStart(9, '0')}`;
}

export const docPrefix = (series: string, year: number) => `${series.toUpperCase()}${year}`;

/** Numaranın sıra kısmı; numara bu ön eke ait 16 haneli bir belge numarası değilse 0 */
export function seqOf(documentNo: string | null | undefined, prefix: string): number {
  if (!documentNo) return 0;
  const no = documentNo.trim().toUpperCase();
  if (no.length !== 16 || !no.startsWith(prefix.toUpperCase())) return 0;
  const tail = no.slice(prefix.length);
  return /^\d+$/.test(tail) ? Number(tail) : 0;
}

/** Ayarlardaki elle girilen son sıra (EInvoiceSettings.lastDocNos: { "D012026": 139 }) */
export function manualSeq(settings: { lastDocNos?: unknown } | null | undefined, prefix: string): number {
  const map = settings?.lastDocNos;
  const v = map && typeof map === 'object' ? (map as Record<string, unknown>)[prefix.toUpperCase()] : null;
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0;
}

/** Bu firmanın kendi kayıtlarındaki son sıra */
export async function localSeq(tx: Prisma.TransactionClient, companyId: string, prefix: string): Promise<number> {
  const last = await tx.eDocument.findFirst({
    where: { companyId, documentNo: { startsWith: prefix } },
    orderBy: { documentNo: 'desc' },
    select: { documentNo: true },
  });
  return seqOf(last?.documentNo, prefix);
}

/**
 * Bu seri ve yıl için sıradaki numara. `floor`: gönderimden önce entegratörden ve ayarlardan okunan son sıra.
 * Çakışmayı @@unique([companyId, documentNo]) yakalar; çağıran bir kez yeniden dener.
 */
export async function nextDocNo(tx: Prisma.TransactionClient, companyId: string, series: string, year: number, floor = 0) {
  const prefix = docPrefix(series, year);
  return formatDocNo(series, year, Math.max(await localSeq(tx, companyId, prefix), floor) + 1);
}

/** Entegratördeki son sıra; ulaşılamazsa ya da süre aşılırsa null (gönderim engellenmez) */
export async function remoteSeq(provider: EInvoiceProvider, kind: DocKind, prefix: string, timeoutMs = 15_000): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const last = await Promise.race([
      provider.lastDocNo(kind, prefix),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return last ? seqOf(last, prefix) : null;
  } catch (e) {
    console.error('einvoice lastDocNo', kind, e instanceof Error ? e.message : e);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Gönderimden önce: entegratördeki ve elle girilen son sıranın büyüğü */
export async function sequenceFloor(provider: EInvoiceProvider, settings: { lastDocNos?: unknown } | null | undefined, kind: DocKind, prefix: string) {
  return Math.max((await remoteSeq(provider, kind, prefix)) ?? 0, manualSeq(settings, prefix));
}

/** Türkiye saatine göre yıl (UTC+3) */
export function trYear(d: Date) { return new Date(d.getTime() + 3 * 3600_000).getUTCFullYear(); }

/** Belge türü → ayarlardaki seri */
export function seriesFor(kind: DocKind, settings: { seriesFatura?: string | null; seriesArsiv?: string | null; seriesIrsaliye?: string | null } | null | undefined) {
  return kind === 'EFATURA' ? settings?.seriesFatura || 'FTR' : kind === 'EARSIV' ? settings?.seriesArsiv || 'ARS' : settings?.seriesIrsaliye || 'IRS';
}
