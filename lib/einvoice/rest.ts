// REST entegratörlerinin ortak istemcisi (Nilvera, NES): Bearer API anahtarı, JSON ve dosya yükleme, hata metni.
import { EInvoiceError } from './provider';
import { request } from './soap';

type Query = Record<string, string | number | boolean | undefined>;

/** Hata gövdesi: Nilvera {Message, Errors:[{Code,Description,Detail}]}; NES {message, errors:[…], invalidFields:[{field,description}]} */
export function restErrorText(body: string): string {
  let j: any;
  try { j = JSON.parse(body); } catch { return ''; }
  const get = (o: any, k: string) => { const key = o && typeof o === 'object' ? Object.keys(o).find((x) => x.toLowerCase() === k) : undefined; return key ? o[key] : undefined; };
  const rows = [get(j, 'errors'), get(j, 'invalidfields')].flatMap((v) => (Array.isArray(v) ? v : []));
  const parts = rows.map((e: any) => (typeof e === 'string' ? e : [get(e, 'description'), get(e, 'detail')].filter((x) => typeof x === 'string' && x.trim()).join(': '))).filter(Boolean);
  const msg = get(j, 'message');
  return (parts.length ? parts.join('; ') : typeof msg === 'string' ? msg : '').slice(0, 500);
}

export class RestClient {
  constructor(private base: string, private apiKey: string) {}

  private async raw(method: string, path: string, opt: { query?: Query; json?: unknown; form?: FormData; accept?: string }): Promise<Response> {
    const url = new URL(this.base.replace(/\/+$/, '') + path);
    for (const [k, v] of Object.entries(opt.query ?? {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}`, Accept: opt.accept ?? 'application/json' };
    if (opt.json !== undefined) headers['Content-Type'] = 'application/json';
    const res = await request(url.toString(), { method, headers, body: opt.form ?? (opt.json !== undefined ? JSON.stringify(opt.json) : undefined) });
    if (res.ok) return res;
    const text = restErrorText(await res.text().catch(() => ''));
    if (res.status === 401) throw new EInvoiceError('Giriş başarısız: API anahtarı hatalı ya da süresi dolmuş', 'AUTH');
    if (res.status === 403) throw new EInvoiceError(`API anahtarının bu işlem için yetkisi yok${text ? `: ${text}` : ''}`, 'AUTH');
    if (res.status === 404) throw new EInvoiceError(text || 'Kayıt entegratörde bulunamadı', 'NOT_FOUND');
    throw new EInvoiceError(`Entegratör hatası: ${text || `HTTP ${res.status}`}`, `HTTP_${res.status}`);
  }

  async json<T = any>(method: string, path: string, opt: { query?: Query; json?: unknown; form?: FormData } = {}): Promise<T | null> {
    const body = await (await this.raw(method, path, opt)).text();
    if (!body.trim()) return null;
    try { return JSON.parse(body) as T; } catch { throw new EInvoiceError('Entegratör yanıtı okunamadı', 'BAD_RESPONSE'); }
  }

  /** PDF / XML indirir. Dosya doğrudan ya da base64 metin (JSON dizgesi) olarak dönebilir. */
  async file(path: string, what: 'PDF' | 'XML'): Promise<Buffer> {
    const res = await this.raw('GET', path, { accept: '*/*' });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new EInvoiceError(`Entegratör ${what} döndürmedi`, `NO_${what}`);
    const isWhat = (b: Buffer) => (what === 'PDF' ? b.subarray(0, 5).toString('latin1') === '%PDF-' : /^\uFEFF?\s*</.test(b.subarray(0, 64).toString('utf8')));
    if (isWhat(buf)) return buf;
    const s = buf.toString('utf8').trim().replace(/^"|"$/g, '');
    const text = s.startsWith('<') || s.startsWith('\\u003C') ? Buffer.from(JSON.parse(`"${s}"`), 'utf8') : Buffer.from(s, 'base64');
    if (isWhat(text)) return text;
    throw new EInvoiceError(`Entegratörden gelen ${what} açılamadı`, `NO_${what}`);
  }

  /** 404'ü null sayar */
  async orNull<T>(p: Promise<T>): Promise<T | null> {
    try { return await p; } catch (e) { if (e instanceof EInvoiceError && e.code === 'NOT_FOUND') return null; throw e; }
  }
}

export const xmlFile = (xml: string) => new Blob([xml], { type: 'application/xml' });
