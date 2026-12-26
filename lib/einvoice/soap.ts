// SOAP entegratörlerinin ortak yardımcıları (İzibiz, QNB eSolutions, EDM): zarf, istek, XML okuma, zip açma, oturum.
import { unzipSync, zipSync } from 'fflate';
import { EInvoiceError } from './provider';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** <Tag>…</Tag> parçaları (ad alanı öneki fark etmez; iç içe aynı ad desteklenmez) */
export function blocks(xml: string, tag: string): string[] {
  return xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</(?:[\\w-]+:)?${tag}>)`, 'g')) ?? [];
}

export const num = (v: string | null | undefined) => (v && !isNaN(Number(v)) ? Number(v) : 0);
/** Türkiye takvim günü (YYYY-MM-DD) */
export const trDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
/** Saat dilimi yazmayan tarih Türkiye saatidir. "2026-12-07+03:00" (xs:date) de okunur. */
export function trDate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const s = v.trim().replace(/^(\d{4}-\d\d-\d\d)(?=$|[zZ+-])/, '$1T00:00:00');
  const d = new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}+03:00`);
  return isNaN(d.getTime()) ? null : d;
}
export const trCurrency = (v: string | null | undefined) => (v || 'TRY').toUpperCase().replace(/^TL$/, 'TRY');

const isZip = (b: Buffer) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;

/** base64 içerik; zip ise içindeki ilk dosya */
export function decodeContent(b64: string | null, what: 'PDF' | 'XML'): Buffer {
  const raw = b64 ? Buffer.from(b64.replace(/\s/g, ''), 'base64') : Buffer.alloc(0);
  if (!raw.length) throw new EInvoiceError(`Entegratör ${what} döndürmedi`, `NO_${what}`);
  if (!isZip(raw)) return raw;
  try {
    const files = Object.entries(unzipSync(new Uint8Array(raw))).filter(([, v]) => v.length);
    const file = files.find(([k]) => k.toLowerCase().endsWith(`.${what.toLowerCase()}`)) ?? files[0];
    if (file) return Buffer.from(file[1]);
  } catch { /* aşağıda */ }
  throw new EInvoiceError(`Entegratörden gelen ${what} açılamadı`, `NO_${what}`);
}

/** Tek dosyalık zip (base64) */
export const zipBase64 = (name: string, content: string) => Buffer.from(zipSync({ [name]: new Uint8Array(Buffer.from(content, 'utf8')) })).toString('base64');

/** Yanıtı okur; ağ hatası EInvoiceError('NETWORK') olur */
export async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(45000) });
  } catch (e: any) {
    throw new EInvoiceError(`Entegratöre bağlanılamadı (${e?.name === 'TimeoutError' ? 'zaman aşımı' : 'ağ hatası'})`, 'NETWORK');
  }
}

export async function soapPost(url: string, action: string, body: string, header = ''): Promise<{ ok: boolean; status: number; xml: string }> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `"${action}"` },
    body: '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">'
      + `${header ? `<s:Header>${header}</s:Header>` : ''}<s:Body>${body}</s:Body></s:Envelope>`,
  });
  return { ok: res.ok, status: res.status, xml: stripMultipart(await res.text()) };
}

/** MTOM yanıtında (multipart) zarfın kendisi */
export function stripMultipart(raw: string): string {
  const m = raw.match(/<(?:[\w-]+:)?Envelope[\s\S]*<\/(?:[\w-]+:)?Envelope>/);
  return m ? m[0] : raw;
}

/** Oturum kimliği önbelleği: aynı adres + kullanıcı için giriş bir kez yapılır */
const sessions = new Map<string, { id: string; until: number }>();
export async function cachedSession(key: string, ttlMs: number, login: () => Promise<string>, now = Date.now()): Promise<string> {
  const hit = sessions.get(key);
  if (hit && hit.until > now) return hit.id;
  const id = await login();
  if (sessions.size > 500) sessions.clear();
  sessions.set(key, { id, until: now + ttlMs });
  return id;
}
export const dropSession = (key: string) => { sessions.delete(key); };

/** GİB zarf durum kodu hata mı (1100 kuyrukta, 1000 / 1200 / 1220 işleniyor, 1300 tamam) */
export function gibError(code: string | null | undefined): boolean {
  const c = Number(code);
  return (c >= 1103 && c <= 1195) || c === 1215 || c === 1230;
}

/**
 * İzibiz ve EDM giden belge durumu ("SEND - WAIT_GIB_RESPONSE", "ACCEPTED - SUCCEED") → bizim durumumuz.
 * Alıcı yanıtının GİB'e iletimi başarısızsa (ACCEPT - FAILED) belgenin kendisi hatalı değildir.
 */
export function mapFlowStatus(status: string | null, gib?: string | null): string | null {
  const s = (status ?? '').toUpperCase().replace(/\s/g, '');
  if (!s || s.startsWith('LOAD')) return null;
  if (/^ACCEPT(ED)?-SUCCEED/.test(s)) return 'ACCEPTED';
  if (/^REJECT(ED)?-SUCCEED/.test(s)) return 'REJECTED';
  if (/^CANCEL/.test(s)) return 'CANCELLED';
  if (/^(ACCEPT|REJECT)/.test(s)) return 'SENT';
  if (/FAIL|ERROR/.test(s) || gibError(gib)) return 'ERROR';
  return 'SENT';
}

/** Gönderen firmanın VKN'si irsaliye UBL'inden */
export function supplierTaxId(ubl: string): string {
  const party = ubl.match(/<cac:(?:DespatchSupplierParty|AccountingSupplierParty)>[\s\S]*?<\/cac:(?:DespatchSupplierParty|AccountingSupplierParty)>/)?.[0] ?? '';
  return party.match(/<cbc:ID schemeID="(?:VKN|TCKN)">(\d{10,11})</)?.[1] ?? '';
}
export const ublUuid = (ubl: string) => ubl.match(/<cbc:UUID>([^<]+)<\/cbc:UUID>/)?.[1] ?? '';
export const ublDocNo = (ubl: string) => ubl.match(/<cbc:ID>([A-Z0-9]{16})<\/cbc:ID>/)?.[1] ?? '';

/** Posta kutusu etiketi: "defaultpk" tercih edilir */
export const pickAlias = (list: string[]) => list.find((a) => /defaultpk@|irsaliyepk@/i.test(a)) ?? list.find((a) => /pk@/i.test(a)) ?? list[0] ?? null;

export const portalOnly = (who: string, what: string) => new EInvoiceError(`${what} ${who} web servisinden verilemiyor; ${who} portalından yanıtlayın.`, 'NOT_SUPPORTED');

/** e-İrsaliye mükellefi olmayan alıcı: GİB sanal posta kutusu */
export const GIB_DESPATCH_BOX = { vkn: '3900892152', alias: 'urn:mail:irsaliyepk@gib.gov.tr' };

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** Sayfalama olmayan listeler: yanıt sınıra ulaşırsa aralık ikiye bölünür (tek güne kadar). `budget`: en çok istek sayısı */
export async function splitRange(start: string, end: string, limit: number, get: (a: string, b: string) => Promise<string[]>, budget = { left: 1000 }): Promise<string[]> {
  if (budget.left-- <= 0) throw new EInvoiceError('Entegratörde bu seriyle kesilmiş belge bulunamadı; varsa son numarayı elle girin', 'TOO_MANY');
  const rows = await get(start, end);
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400_000);
  if (rows.length < limit || days < 1) return rows;
  const mid = addDays(start, Math.floor(days / 2));
  return [...await splitRange(start, mid, limit, get, budget), ...await splitRange(addDays(mid, 1), end, limit, get, budget)];
}

/** Son numara: bugünden geriye doğru genişleyen aralıklarla, ön eke uyan ilk aralığın en büyüğü */
export async function newestBackwards(prefix: string, now: Date, get: (a: string, b: string, budget: { left: number }) => Promise<string | null>): Promise<string | null> {
  const year = prefix.slice(-4), first = `${year}-01-01`;
  let end = [`${year}-12-31`, trDay(now)].sort()[0];
  const budget = { left: 16 }; // çok belgeli hesapta aranan seri hiç yoksa bütün yıl taranmaz
  for (const span of [6, 30, 366]) {
    if (end < first) return null;
    const from = [addDays(end, -span), first].sort()[1];
    const last = await get(from, end, budget);
    if (last) return last;
    end = addDays(from, -1);
  }
  return null;
}

/**
 * ETTN'de büyük / küçük harf ayıran servisler (İzibiz'de ölçüldü): giden faturanın UBL'inde ETTN büyük harftir, gelen
 * belgelerinki göndericiye göre değişir ve bizde küçük harf saklanır. Bulunamadı yanıtında (null ya da `notFound` hatası)
 * diğer yazımla bir kez daha denenir.
 */
export async function eitherCase<T>(uuid: string, notFound: (e: EInvoiceError) => boolean, fn: (uuid: string) => Promise<T | null>): Promise<T | null> {
  const ids = Array.from(new Set([uuid.toUpperCase(), uuid.toLowerCase()]));
  let last: unknown = null;
  for (const id of ids) {
    try {
      const r = await fn(id);
      if (r !== null) return r;
    } catch (e) {
      if (!(e instanceof EInvoiceError) || !notFound(e)) throw e;
      last = e;
    }
  }
  if (last) throw last;
  return null;
}

/**
 * Belge entegratörde yok (İzibiz 10008, "… kritere uygun fatura bulunamadı", "… ettn'li belge bulunamadı").
 * "Seri ön eki bulunamadı" gibi başka hatalar belge yok sayılmaz; kullanıcı asıl nedeni görür.
 */
export const isMissing = (e: EInvoiceError) => e.code === '10008' || /(kritere uygun[^.!]*|fatura|irsaliye|belge|kay[ıi]t) bulunama/i.test(e.message);
