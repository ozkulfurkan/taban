// Yeni kayıt formları (hammadde, ürün, fasoncu…) aynı yoldan kaydeder: kayıt reddedilirse nedeni ekranda gösterilir.
export type RecordResult = { ok: true; id: string; data: any } | { ok: false; error: string };

const KNOWN: Record<string, string> = {
  Unauthorized: 'Oturumunuz sona ermiş. Yeniden giriş yapıp tekrar deneyin.',
  Forbidden: 'Bu işlem için yetkiniz yok.',
  'No permission': 'Bu işlem için yetkiniz yok.',
};
export const SAVE_FAILED = 'Kaydedilemedi. Lütfen tekrar deneyin.';
export const CONNECTION_FAILED = 'Kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.';

/** Sunucunun mesajı; mesaj yoksa ya da teknikse kullanıcıya anlaşılır karşılığı */
export function recordError(status: number, error: unknown): string {
  if (typeof error === 'string' && error) return KNOWN[error] ?? error;
  return status === 401 ? KNOWN.Unauthorized : status === 403 ? KNOWN.Forbidden : SAVE_FAILED;
}

export async function saveRecord(url: string, body: unknown, method: 'POST' | 'PUT' = 'POST'): Promise<RecordResult> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) return { ok: false, error: recordError(res.status, data?.error) };
    return { ok: true, id: data.id, data };
  } catch {
    return { ok: false, error: CONNECTION_FAILED };
  }
}
